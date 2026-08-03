import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isBefore, isToday } from 'date-fns';
import { de } from 'date-fns/locale';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import {
  KanbanWidget,
  type KanbanCard,
  type KanbanColumn,
  type KanbanTone,
} from '@/components/widgets/KanbanWidget';
import { ChartWidget, type ChartRow, ChartSkeleton } from '@/components/widgets/ChartWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
  RecordAttachments,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertCircle,
  IconPlus,
  IconReceipt,
  IconCar,
  IconCheck,
  IconClock,
} from '@tabler/icons-react';

// Overlay item union
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'mitarbeiter'; id: string };

// Kanban columns from schema
const AUFTRAG_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForAuftragStatus(status: string | undefined): KanbanTone {
  if (status === 'abgeschlossen') return 'success';
  if (status === 'in_bearbeitung') return 'primary';
  if (status === 'warten_auf_teile') return 'warning';
  if (status === 'storniert') return 'default';
  return 'warning'; // offen → needs attention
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

  const enrichedFahrzeuge = useMemo(
    () => enrichFahrzeuge(fahrzeuge, { kundenMap }),
    [fahrzeuge, kundenMap]
  );
  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );
  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );

  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [editAuftragId, setEditAuftragId] = useState<string | undefined>();

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editRechnungId, setEditRechnungId] = useState<string | undefined>();

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);
  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);

  // Kanban cards
  const kanbanCards = useMemo<KanbanCard[]>(
    () =>
      enrichedAuftraege.map(a => {
        const status = lookupKey(a.fields.status) ?? AUFTRAG_COLUMNS[0]?.key ?? '';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
          subtitle: a.fahrzeugName
            ? `${a.fahrzeugName}${a.fields.fertigstellungsdatum ? ' · Fertig: ' + formatDate(a.fields.fertigstellungsdatum) : ''}`
            : a.fields.fertigstellungsdatum
            ? `Fertig: ${formatDate(a.fields.fertigstellungsdatum)}`
            : undefined,
          tone: toneForAuftragStatus(status),
        };
      }),
    [enrichedAuftraege]
  );

  // Advance status helper
  const advanceStatus = useCallback(
    async (auftrag: Auftraege | EnrichedAuftraege) => {
      const cur = lookupKey(auftrag.fields.status);
      const steps = ['offen', 'in_bearbeitung', 'abgeschlossen'];
      const curIdx = steps.indexOf(cur ?? '');
      const nextKey = steps[curIdx + 1];
      if (!nextKey) return;
      const nextOpt = AUFTRAG_COLUMNS.find(c => c.key === nextKey);
      const prev = { ...auftrag };
      setAuftraege(all =>
        all.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextOpt?.label ?? nextKey } } }
            : a
        )
      );
      try {
        await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey });
        undoToast(`Status → ${nextOpt?.label ?? nextKey}`, async () => {
          setAuftraege(all =>
            all.map(a =>
              a.record_id === auftrag.record_id
                ? { ...a, fields: { ...a.fields, status: prev.fields.status } }
                : a
            )
          );
          await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, {
            status: cur ?? nextKey,
          });
        });
      } catch {
        fetchAll();
      }
    },
    [setAuftraege, fetchAll]
  );

  // Mark invoice paid
  const markBezahlt = useCallback(
    async (rechnung: Rechnungen | EnrichedRechnungen) => {
      const prev = rechnung.fields.zahlungsstatus;
      setRechnungen(all =>
        all.map(r =>
          r.record_id === rechnung.record_id
            ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
            : r
        )
      );
      try {
        await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' });
        undoToast('Rechnung als bezahlt markiert', async () => {
          setRechnungen(all =>
            all.map(r =>
              r.record_id === rechnung.record_id
                ? { ...r, fields: { ...r.fields, zahlungsstatus: prev } }
                : r
            )
          );
          await LivingAppsService.updateRechnungenEntry(rechnung.record_id, {
            zahlungsstatus: prev ? (typeof prev === 'object' && 'key' in prev ? (prev as { key: string }).key : String(prev)) : 'offen',
          });
        });
      } catch {
        fetchAll();
      }
    },
    [setRechnungen, fetchAll]
  );

  // Move kanban card
  const moveCard = useCallback(
    async (cardId: string, newColumn: string) => {
      const rid = cardId.split(':')[1];
      if (!rid) return;
      const nextOpt = AUFTRAG_COLUMNS.find(c => c.key === newColumn);
      setAuftraege(all =>
        all.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: nextOpt?.label ?? newColumn } } }
            : a
        )
      );
      try {
        await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
        undoToast(`Status → ${nextOpt?.label ?? newColumn}`);
      } catch {
        fetchAll();
      }
    },
    [setAuftraege, fetchAll]
  );

  // Today's key
  const today = format(clock, 'yyyy-MM-dd');

  // Overdue open invoices
  const ueberfaelligeRechnungen = useMemo(
    () =>
      enrichedRechnungen.filter(r => {
        const key = lookupKey(r.fields.zahlungsstatus);
        if (key === 'bezahlt' || key === 'storniert') return false;
        if (!r.fields.faelligkeitsdatum) return false;
        return isBefore(parseISO(r.fields.faelligkeitsdatum), parseISO(today));
      }),
    [enrichedRechnungen, today]
  );

  // Open Aufträge
  const offeneAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k === 'offen' || k === 'in_bearbeitung' || k === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  // Heute fertig
  const heuteFertig = useMemo(
    () => enrichedAuftraege.filter(a => a.fields.fertigstellungsdatum === today),
    [enrichedAuftraege, today]
  );

  // Unbezahlte Rechnungen (offen/teilweise)
  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      return k === 'offen' || k === 'teilweise_bezahlt' || k === 'ueberfaellig';
    }),
    [enrichedRechnungen]
  );

  // Context line
  const contextLine = useMemo(() => {
    const fertigHeute = heuteFertig.length;
    const offen = offeneAuftraege.length;
    if (fertigHeute > 0) {
      const names = heuteFertig.map(a => a.kundeName || a.fields.auftragsnummer || '');
      return `Heute ${fertigHeute > 1 ? fertigHeute + ' Aufträge' : '1 Auftrag'} fertig: ${namen(names)}.`;
    }
    if (offen > 0) {
      return `${offen} offene ${offen === 1 ? 'Auftrag' : 'Aufträge'} in der Werkstatt.`;
    }
    return 'Keine offenen Aufträge — alles erledigt.';
  }, [heuteFertig, offeneAuftraege]);

  // Chart rows for Rechnungen by Zahlungsstatus
  type RechnungRow = ChartRow<EnrichedRechnungen>;
  const rechnungChartRows = useMemo<RechnungRow[]>(
    () =>
      enrichedRechnungen.map(r => ({
        id: `rechnung:${r.record_id}`,
        data: r,
      })),
    [enrichedRechnungen]
  );

  // ─── Every hook goes ABOVE this line ───────────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below this line: plain derivations only (nothing a hook above reads) ──

  return (
    <>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">
          {gruss(clock)}
        </h1>
        <p className="mt-1 text-muted-foreground">{contextLine}</p>
        <div className="mt-3 flex gap-2">
          <button
            onClick={() => { setAuftragDefaults(undefined); setEditAuftragId(undefined); setAuftragDialogOpen(true); }}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            <IconPlus size={15} className="shrink-0" />
            Neuer Auftrag
          </button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaelligeRechnungen.length > 0 ? (
            <HeroBanner
              icon={<IconAlertCircle size={18} />}
              action={{
                label: 'Als bezahlt markieren',
                onClick: () => markBezahlt(ueberfaelligeRechnungen[0]),
              }}
            >
              <b>{namen(ueberfaelligeRechnungen.map(r => r.auftragName || r.fields.rechnungsnummer || ''))}</b>
              {' '}— {ueberfaelligeRechnungen.length === 1 ? '1 Rechnung überfällig' : `${ueberfaelligeRechnungen.length} Rechnungen überfällig`}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.length}
              icon={<IconClock size={14} className="shrink-0" />}
              tone={offeneAuftraege.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Heute fertig"
              value={heuteFertig.length}
              icon={<IconCheck size={14} className="shrink-0" />}
              tone={heuteFertig.length > 0 ? 'success' : 'default'}
            />
            <StatStripItem
              title="Unbezahlt"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={14} className="shrink-0" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Fahrzeuge"
              value={fahrzeuge.length}
              icon={<IconCar size={14} className="shrink-0" />}
              tone="default"
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={AUFTRAG_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditAuftragId(undefined);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Überfällige Rechnungen"
              items={ueberfaelligeRechnungen.slice(0, 8).map(r => ({
                id: r.record_id,
                title: r.auftragName || r.fields.rechnungsnummer || 'Rechnung',
                secondLine: (
                  <>
                    <span className="font-medium text-destructive">
                      {lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'Überfällig' : 'Offen'}
                    </span>
                    {r.fields.faelligkeitsdatum && (
                      <span className="text-muted-foreground"> · fällig {formatDate(r.fields.faelligkeitsdatum)}</span>
                    )}
                    {r.fields.betrag_brutto != null && (
                      <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                    )}
                  </>
                ),
                action: { label: '✓ Bezahlt', onClick: () => markBezahlt(r) },
              }))}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: offeneRechnungen.length > 0
                  ? `${offeneRechnungen.length} offene ${offeneRechnungen.length === 1 ? 'Rechnung' : 'Rechnungen'}`
                  : 'Alle Rechnungen beglichen',
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungDefaults(undefined); setEditRechnungId(undefined); setRechnungDialogOpen(true); } },
              }}
            />
            <ChartWidget
              title="Umsatz nach Zahlungsstatus"
              rows={rechnungChartRows}
              dimension={{ kind: 'category', accessor: r => r.data.fields.zahlungsstatus }}
              measure={{ aggregate: 'sum', label: 'Brutto', value: r => r.data.fields.betrag_brutto ?? null, format: 'currency' }}
            />
          </>
        }
      />

      {/* Overlay stack */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return null;
            const cur = lookupKey(a.fields.status);
            const steps = ['offen', 'in_bearbeitung', 'abgeschlossen'];
            const curIdx = steps.indexOf(cur ?? '');
            const nextKey = steps[curIdx + 1];
            const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label;
            return (
              <>
                <RecordHeader
                  title={a.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={a.fields.status?.label}
                  actions={
                    <button
                      onClick={() => { setEditAuftragId(a.record_id); setAuftragDefaults(undefined); setAuftragDialogOpen(true); }}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <AuftraegeDetails
                  record={a}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: a.record_id });
                    setEditRechnungId(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(x => x.record_id === top.id);
            if (!r) return null;
            return (
              <>
                <RecordHeader
                  title={r.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={r.fields.zahlungsstatus?.label}
                  actions={
                    <button
                      onClick={() => { setEditRechnungId(r.record_id); setRechnungDefaults(undefined); setRechnungDialogOpen(true); }}
                      className="text-xs text-muted-foreground hover:text-foreground transition-colors"
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <RechnungenDetails
                  record={r}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const k = kunden.find(x => x.record_id === top.id);
            if (!k) return null;
            return (
              <>
                <RecordHeader
                  title={`${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={k.fields.ort}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => { setFahrzeugDialogOpen(true); }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: k.record_id });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = fahrzeuge.find(x => x.record_id === top.id);
            if (!f) return null;
            return (
              <>
                <RecordHeader
                  title={f.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[f.fields.marke, f.fields.modell].filter(Boolean).join(' ')}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: f.record_id });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const m = mitarbeiter.find(x => x.record_id === top.id);
            if (!m) return null;
            return (
              <>
                <RecordHeader
                  title={`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || 'Mitarbeiter'}
                  subtitle={m.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={m}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ mitarbeiter: [m.record_id] });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return undefined;
            const cur = lookupKey(a.fields.status);
            const steps = ['offen', 'in_bearbeitung', 'abgeschlossen'];
            const curIdx = steps.indexOf(cur ?? '');
            const nextKey = steps[curIdx + 1];
            if (!nextKey) return undefined;
            const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label;
            return { label: `→ ${nextLabel ?? nextKey}`, onClick: () => advanceStatus(a) };
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(x => x.record_id === top.id);
            if (!r) return undefined;
            const k = lookupKey(r.fields.zahlungsstatus);
            if (k === 'bezahlt' || k === 'storniert') return undefined;
            return { label: '✓ Als bezahlt markieren', onClick: () => markBezahlt(r) };
          }
          return undefined;
        }}
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => setAuftragDialogOpen(false)}
        onSubmit={async fields => {
          if (editAuftragId) {
            await LivingAppsService.updateAuftraegeEntry(editAuftragId, fields as any);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={editAuftragId ? auftraege.find(a => a.record_id === editAuftragId)?.fields as any : auftragDefaults}
        recordId={editAuftragId}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => setRechnungDialogOpen(false)}
        onSubmit={async fields => {
          if (editRechnungId) {
            await LivingAppsService.updateRechnungenEntry(editRechnungId, fields as any);
          } else {
            await LivingAppsService.createRechnungenEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={editRechnungId ? rechnungen.find(r => r.record_id === editRechnungId)?.fields as any : rechnungDefaults}
        recordId={editRechnungId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <KundenDialog
        open={kundeDialogOpen}
        onClose={() => setKundeDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createKundenEntry(fields as any);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createFahrzeugeEntry(fields as any);
          fetchAll();
        }}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
