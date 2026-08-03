import { useState, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { Auftraege, Fahrzeuge, Kunden, Mitarbeiter, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
import { ChartWidget, type ChartRow } from '@/components/widgets/ChartWidget';
import {
  RecordOverlayHost,
  RecordHeader,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconTool,
  IconAlertTriangle,
  IconCircleCheck,
  IconPlus,
  IconClock,
  IconCurrencyEuro,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnung'; id: string };

const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined): KanbanTone {
  if (status === 'abgeschlossen') return 'success';
  if (status === 'in_bearbeitung') return 'primary';
  if (status === 'warten_auf_teile') return 'warning';
  if (status === 'storniert') return 'default';
  return 'warning'; // offen
}

export default function DashboardOverview() {
  const {
    kunden, setKunden,
    fahrzeuge, setFahrzeuge,
    mitarbeiter, setMitarbeiter,
    auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | null>(null);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | null>(null);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>(undefined);
  const [editingFahrzeug, setEditingFahrzeug] = useState<Fahrzeuge | null>(null);

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);
  const [editingKunde, setEditingKunde] = useState<Kunden | null>(null);

  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );
  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );

  const today = format(clock, 'yyyy-MM-dd');

  // KPI derivations
  const offeneAuftraege = useMemo(
    () => auftraege.filter(a => lookupKey(a.fields.status) === 'offen'),
    [auftraege]
  );
  const inBearbeitungAuftraege = useMemo(
    () => auftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung'),
    [auftraege]
  );
  const ueberfaelligAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const f = a.fields.fertigstellungsdatum;
      if (!f) return false;
      const status = lookupKey(a.fields.status);
      return f < today && status !== 'abgeschlossen' && status !== 'storniert';
    }),
    [enrichedAuftraege, today]
  );
  const offeneRechnungen = useMemo(
    () => rechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen' || lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [rechnungen]
  );

  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  // Kanban cards
  const kanbanCards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege
      .filter(a => !statusFilter || lookupKey(a.fields.status) === statusFilter)
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => {
        const status = lookupKey(a.fields.status) ?? COLUMNS[0]?.key ?? '';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: a.fields.auftragsnummer ?? 'Auftrag',
          subtitle: [a.kundeName || null, a.fahrzeugName ? `· ${a.fahrzeugName}` : null].filter(Boolean).join(' ') || undefined,
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege, statusFilter]
  );

  // ChartWidget rows for Rechnungen per Monat
  const rechnungsRows = useMemo<ChartRow<Rechnungen>[]>(
    () => rechnungen.map(r => ({ id: `rechnung:${r.record_id}`, data: r })),
    [rechnungen]
  );

  // Move card = status change
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const auftrag = auftraege.find(a => a.record_id === rid);
    if (!auftrag) return;
    const colLabel = COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const prevStatus = auftrag.fields.status;
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === rid
          ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: colLabel } } }
          : a
      )
    );
    undoToast(`Status auf „${colLabel}" gesetzt`, () => {
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: prevStatus } }
            : a
        )
      );
      void LivingAppsService.updateAuftraegeEntry(rid, { status: prevStatus });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // Advance: mark as abgeschlossen
  const advanceAuftrag = useCallback(async (auftrag: Auftraege) => {
    const prevStatus = auftrag.fields.status;
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: { key: 'abgeschlossen', label: 'Abgeschlossen' } } }
          : a
      )
    );
    undoToast(`Auftrag „${auftrag.fields.auftragsnummer}" abgeschlossen`, () => {
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: prevStatus } }
            : a
        )
      );
      void LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: prevStatus });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: 'abgeschlossen' });
    } catch {
      await fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // Context line
  const ueberfaelligNamen = namen(ueberfaelligAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
  const contextLine = ueberfaelligAuftraege.length > 0
    ? `${ueberfaelligAuftraege.length} Aufträge überfällig — ${ueberfaelligNamen}.`
    : inBearbeitungAuftraege.length > 0
    ? `${inBearbeitungAuftraege.length} Aufträge in Bearbeitung, ${offeneAuftraege.length} warten.`
    : offeneAuftraege.length > 0
    ? `${offeneAuftraege.length} offene Aufträge warten auf Bearbeitung.`
    : 'Alles im grünen Bereich — keine überfälligen Aufträge.';

  const erstesUeberfaellig = ueberfaelligAuftraege[0];

  // Aside: today's & overdue workList
  const workListItems = enrichedAuftraege
    .filter(a => {
      const status = lookupKey(a.fields.status);
      return status !== 'abgeschlossen' && status !== 'storniert';
    })
    .sort((a, b) => (a.fields.fertigstellungsdatum ?? '9999').localeCompare(b.fields.fertigstellungsdatum ?? '9999'))
    .slice(0, 8)
    .map(a => {
      const status = lookupKey(a.fields.status);
      const fdt = a.fields.fertigstellungsdatum;
      const isOverdue = fdt && fdt < today;
      const statusLabel = a.fields.status?.label ?? '—';
      return {
        id: a.record_id,
        title: a.fields.auftragsnummer ?? 'Auftrag',
        secondLine: (
          <span>
            {isOverdue
              ? <span className="font-medium text-destructive">Überfällig</span>
              : <span className="text-muted-foreground">{statusLabel}</span>
            }
            {a.kundeName && <span className="text-muted-foreground"> · {a.kundeName}</span>}
            {fdt && <span className="text-muted-foreground"> · {formatDate(fdt)}</span>}
          </span>
        ),
        action: status !== 'abgeschlossen' ? {
          label: '✓ Fertig',
          onClick: () => void advanceAuftrag(a),
        } : undefined,
      };
    });

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          onClick={() => { setAuftragDefaults(undefined); setEditingAuftrag(null); setAuftragDialogOpen(true); }}
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          erstesUeberfaellig && ueberfaelligAuftraege.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Auftrag abschließen',
                onClick: () => void advanceAuftrag(erstesUeberfaellig),
              }}
            >
              <b>{namen(ueberfaelligAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''))}</b>
              {' '}— {ueberfaelligAuftraege.length === 1 ? 'Auftrag' : `${ueberfaelligAuftraege.length} Aufträge`} überfällig
              {erstesUeberfaellig.fields.fertigstellungsdatum && ` (fällig war ${formatDate(erstesUeberfaellig.fields.fertigstellungsdatum)})`}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.length}
              icon={<IconTool size={16} className="shrink-0" />}
              tone={offeneAuftraege.length > 5 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === 'offen' ? null : 'offen')}
              active={statusFilter === 'offen'}
            />
            <StatStripItem
              title="In Bearbeitung"
              value={inBearbeitungAuftraege.length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone="primary"
              onClick={() => setStatusFilter(f => f === 'in_bearbeitung' ? null : 'in_bearbeitung')}
              active={statusFilter === 'in_bearbeitung'}
            />
            <StatStripItem
              title="Überfällig"
              value={ueberfaelligAuftraege.length}
              icon={<IconAlertTriangle size={16} className="shrink-0" />}
              tone={ueberfaelligAuftraege.length > 0 ? 'destructive' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconCurrencyEuro size={16} className="shrink-0" />}
              tone={offeneRechnungen.length > 0 ? 'warning' : 'success'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditingAuftrag(null);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Fällig & in Arbeit"
              items={workListItems}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alle Aufträge erledigt — super!',
                action: {
                  label: 'Neuer Auftrag',
                  onClick: () => { setAuftragDefaults(undefined); setEditingAuftrag(null); setAuftragDialogOpen(true); },
                },
              }}
            />
            <ChartWidget
              title="Umsatz nach Monat"
              rows={rechnungsRows}
              dimension={{
                kind: 'time',
                accessor: row => row.data.fields.rechnungsdatum ?? null,
                bucket: 'month',
              }}
              measure={{
                aggregate: 'sum',
                label: 'Umsatz',
                value: row => row.data.fields.betrag_brutto ?? null,
                format: 'currency',
              }}
              timeEnd={format(clock, "yyyy-MM-dd'T'HH:mm")}
              locale="de"
            />
          </>
        }
      />

      {/* Record Overlay Host */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (!rec) return null;
            const nextStatusKey = (() => {
              const s = lookupKey(rec.fields.status);
              if (s === 'offen') return 'in_bearbeitung';
              if (s === 'in_bearbeitung') return 'abgeschlossen';
              return null;
            })();
            const nextStatusLabel = COLUMNS.find(c => c.key === nextStatusKey)?.label;
            return (
              <>
                <RecordHeader
                  title={rec.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={rec.fields.status?.label}
                  actions={
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                      onClick={() => { setEditingAuftrag(rec); setAuftragDefaults(undefined); setAuftragDialogOpen(true); overlay.close(); }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <AuftraegeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: rec.record_id });
                    setEditingRechnung(null);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const rec = fahrzeuge.find(f => f.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[rec.fields.marke, rec.fields.modell].filter(Boolean).join(' ') || undefined}
                  actions={
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                      onClick={() => { setEditingFahrzeug(rec); setFahrzeugDefaults(undefined); setFahrzeugDialogOpen(true); overlay.close(); }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <FahrzeugeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: rec.record_id });
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const rec = kunden.find(k => k.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={[rec.fields.vorname, rec.fields.nachname].filter(Boolean).join(' ') || 'Kunde'}
                  subtitle={rec.fields.telefon ?? rec.fields.email}
                  actions={
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                      onClick={() => { setEditingKunde(rec); setKundeDialogOpen(true); overlay.close(); }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <KundenDetails
                  record={rec}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: rec.record_id });
                    setEditingFahrzeug(null);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: rec.record_id });
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const rec = mitarbeiter.find(m => m.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={[rec.fields.vorname, rec.fields.nachname].filter(Boolean).join(' ') || 'Mitarbeiter'}
                  subtitle={rec.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ mitarbeiter: [rec.record_id] });
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rec = rechnungen.find(r => r.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={rec.fields.zahlungsstatus?.label}
                  actions={
                    <button
                      className="text-xs text-muted-foreground hover:text-foreground underline transition-colors"
                      onClick={() => { setEditingRechnung(rec); setRechnungDefaults(undefined); setRechnungDialogOpen(true); overlay.close(); }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <RechnungenDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (!rec) return undefined;
            const s = lookupKey(rec.fields.status);
            if (s === 'offen') return { label: 'In Bearbeitung setzen', onClick: () => void advanceAuftrag({ ...rec, fields: { ...rec.fields, status: { key: 'offen', label: 'Offen' } } }) };
            if (s === 'in_bearbeitung') return { label: '✓ Abschließen', onClick: () => void advanceAuftrag(rec) };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (rec) { setEditingAuftrag(rec); setAuftragDefaults(undefined); setAuftragDialogOpen(true); overlay.close(); }
          }
        }}
      />

      {/* Auftraege Dialog */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => setAuftragDialogOpen(false)}
        onSubmit={async fields => {
          if (editingAuftrag) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftrag.record_id, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingAuftrag ? editingAuftrag.fields : auftragDefaults}
        recordId={editingAuftrag?.record_id}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      {/* Rechnungen Dialog */}
      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => setRechnungDialogOpen(false)}
        onSubmit={async fields => {
          if (editingRechnung) {
            await LivingAppsService.updateRechnungenEntry(editingRechnung.record_id, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingRechnung ? editingRechnung.fields : rechnungDefaults}
        recordId={editingRechnung?.record_id}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      {/* Fahrzeuge Dialog */}
      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async fields => {
          if (editingFahrzeug) {
            await LivingAppsService.updateFahrzeugeEntry(editingFahrzeug.record_id, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingFahrzeug ? editingFahrzeug.fields : fahrzeugDefaults}
        recordId={editingFahrzeug?.record_id}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />

      {/* Kunden Dialog */}
      <KundenDialog
        open={kundeDialogOpen}
        onClose={() => setKundeDialogOpen(false)}
        onSubmit={async fields => {
          if (editingKunde) {
            await LivingAppsService.updateKundenEntry(editingKunde.record_id, fields);
          } else {
            await LivingAppsService.createKundenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingKunde?.fields}
        recordId={editingKunde?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />
    </>
  );
}
