import { useState, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
import {
  RecordOverlayHost,
  RecordHeader,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { IconAlertCircle, IconClipboardList, IconPlus, IconCash } from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'rechnung'; id: string };

const STATUS_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(key: string | undefined): KanbanTone {
  if (key === 'abgeschlossen') return 'success';
  if (key === 'in_bearbeitung') return 'primary';
  if (key === 'warten_auf_teile') return 'warning';
  if (key === 'storniert') return 'default';
  return 'warning'; // offen
}

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  const [auftraegeDialogOpen, setAuftraegeDialogOpen] = useState(false);
  const [auftraegeDefaults, setAuftraegeDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | undefined>();

  const [rechnungenDialogOpen, setRechnungenDialogOpen] = useState(false);
  const [rechnungenDefaults, setRechnungenDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | undefined>();

  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );

  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k === 'offen' || k === 'in_bearbeitung' || k === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen'),
    [enrichedRechnungen]
  );

  const cards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege.map(a => {
      const status = lookupKey(a.fields.status) ?? STATUS_COLUMNS[0]?.key ?? '';
      return {
        id: `auftrag:${a.record_id}`,
        column: status,
        title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
        subtitle: [a.fahrzeugName, a.fields.fertigstellungsdatum ? `Fertig: ${formatDate(a.fields.fertigstellungsdatum)}` : null].filter(Boolean).join(' · ') || undefined,
        tone: toneForStatus(status),
      };
    }),
    [enrichedAuftraege]
  );

  const filteredCards = useMemo(
    () => statusFilter ? cards.filter(c => c.column === statusFilter) : cards,
    [cards, statusFilter]
  );

  const advanceStatus = useCallback(async (auftrag: EnrichedAuftraege, newStatus: string) => {
    const prev = auftraege.find(a => a.record_id === auftrag.record_id);
    if (!prev) return;
    const prevStatus = prev.fields.status;
    setAuftraege(current =>
      current.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: { key: newStatus, label: newStatus } } }
          : a
      )
    );
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: newStatus });
      undoToast(`Status geändert`, async () => {
        setAuftraege(c =>
          c.map(a =>
            a.record_id === auftrag.record_id
              ? { ...a, fields: { ...a.fields, status: prevStatus } }
              : a
          )
        );
        await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: prevStatus ? (prevStatus as { key: string }).key : undefined });
      });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const auftrag = enrichedAuftraege.find(a => a.record_id === rid);
    if (!auftrag) return;
    await advanceStatus(auftrag, newColumn);
  }, [enrichedAuftraege, advanceStatus]);

  const markierenAlsBezahlt = useCallback(async (rechnung: EnrichedRechnungen) => {
    const prevStatus = rechnung.fields.zahlungsstatus;
    setAuftraege(c => c); // no-op so we can use fetchAll below
    try {
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' });
      undoToast(`Rechnung ${rechnung.fields.rechnungsnummer} als bezahlt markiert`, async () => {
        await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: prevStatus ? (prevStatus as { key: string }).key : undefined });
        fetchAll();
      });
      fetchAll();
    } catch {
      await fetchAll();
    }
  }, [fetchAll, setAuftraege]);

  const today = format(clock, 'yyyy-MM-dd');

  const contextLine = useMemo(() => {
    const aktiv = aktiveAuftraege.length;
    if (aktiv === 0) return 'Keine offenen Aufträge — alles abgeschlossen.';
    const names = aktiveAuftraege
      .slice(0, 3)
      .map(a => a.kundeName || a.fields.auftragsnummer || '')
      .filter(Boolean);
    return `${aktiv} aktive ${aktiv === 1 ? 'Auftrag' : 'Aufträge'} — ${namen(names)} in der Werkstatt.`;
  }, [aktiveAuftraege]);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const heroBanner = ueberfaelligeRechnungen.length > 0 ? (
    <HeroBanner
      icon={<IconAlertCircle size={18} />}
      action={{
        label: `Als bezahlt markieren`,
        onClick: () => markierenAlsBezahlt(ueberfaelligeRechnungen[0]),
      }}
    >
      <b>{ueberfaelligeRechnungen.length} {ueberfaelligeRechnungen.length === 1 ? 'Rechnung' : 'Rechnungen'} überfällig</b>
      {' — '}
      {namen(ueberfaelligeRechnungen.slice(0, 3).map(r => r.auftragName || r.fields.rechnungsnummer || ''))}
      {ueberfaelligeRechnungen[0].fields.faelligkeitsdatum && (
        <>, fällig seit {formatDate(ueberfaelligeRechnungen[0].fields.faelligkeitsdatum)}</>
      )}
    </HeroBanner>
  ) : undefined;

  const kpis = (
    <StatStrip>
      <StatStripItem
        title="Aktive Aufträge"
        value={aktiveAuftraege.length}
        icon={<IconClipboardList size={16} className="shrink-0" />}
        tone={aktiveAuftraege.length > 0 ? 'primary' : 'default'}
      />
      <StatStripItem
        title="Offene Rechnungen"
        value={offeneRechnungen.length}
        icon={<IconCash size={16} className="shrink-0" />}
        tone={offeneRechnungen.length > 0 ? 'warning' : 'default'}
        onClick={() => setStatusFilter(f => f === 'rechnung_offen' ? null : 'rechnung_offen')}
        active={statusFilter === 'rechnung_offen'}
      />
      <StatStripItem
        title="Überfällige Rechnungen"
        value={ueberfaelligeRechnungen.length}
        icon={<IconAlertCircle size={16} className="shrink-0" />}
        tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : 'default'}
      />
    </StatStrip>
  );

  const primaryBoard = (
    <KanbanWidget
      cards={filteredCards}
      columns={STATUS_COLUMNS}
      defaultCollapsed={['storniert', 'abgeschlossen']}
      onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
      onCardMove={moveCard}
      onAddCard={column => {
        setAuftraegeDefaults({ status: column });
        setEditingAuftrag(undefined);
        setAuftraegeDialogOpen(true);
      }}
    />
  );

  const asideContent = (
    <>
      <WorkList
        title="Aktive Aufträge"
        items={aktiveAuftraege.slice(0, 8).map(a => ({
          id: a.record_id,
          title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
          secondLine: (
            <>
              <span className={`font-medium ${lookupKey(a.fields.status) === 'warten_auf_teile' ? 'text-warning' : 'text-primary'}`}>
                {a.fields.status?.label ?? '—'}
              </span>
              {a.fahrzeugName && (
                <span className="text-muted-foreground"> · {a.fahrzeugName}</span>
              )}
              {a.fields.fertigstellungsdatum && (
                <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
              )}
            </>
          ),
          action: lookupKey(a.fields.status) !== 'abgeschlossen' ? {
            label: '✓ Abschließen',
            onClick: () => advanceStatus(a, 'abgeschlossen'),
          } : undefined,
        }))}
        onItemClick={id => overlay.replace({ type: 'auftrag', id })}
        empty={{
          text: 'Keine aktiven Aufträge — bereit für neue Arbeit!',
          action: {
            label: 'Neuer Auftrag',
            onClick: () => {
              setAuftraegeDefaults(undefined);
              setEditingAuftrag(undefined);
              setAuftraegeDialogOpen(true);
            },
          },
        }}
      />
      <WorkList
        title="Überfällige Rechnungen"
        items={ueberfaelligeRechnungen.slice(0, 5).map(r => ({
          id: r.record_id,
          title: r.auftragName || r.fields.rechnungsnummer || 'Rechnung',
          secondLine: (
            <>
              <span className="font-medium text-destructive">Überfällig</span>
              {r.fields.faelligkeitsdatum && (
                <span className="text-muted-foreground"> · seit {formatDate(r.fields.faelligkeitsdatum)}</span>
              )}
              {r.fields.betrag_brutto != null && (
                <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
              )}
            </>
          ),
          action: {
            label: '✓ Bezahlt',
            onClick: () => markierenAlsBezahlt(r),
          },
        }))}
        onItemClick={id => overlay.replace({ type: 'rechnung', id })}
        empty={{
          text: 'Keine überfälligen Rechnungen — alles beglichen.',
        }}
      />
    </>
  );

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-foreground">{gruss(clock)}</h1>
        <p className="text-muted-foreground mt-1">{contextLine}</p>
        <button
          className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          onClick={() => {
            setAuftraegeDefaults({ eingangsdatum: today });
            setEditingAuftrag(undefined);
            setAuftraegeDialogOpen(true);
          }}
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={heroBanner}
        kpis={kpis}
        primary={primaryBoard}
        aside={asideContent}
      />

      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const auftrag = auftraege.find(a => a.record_id === top.id);
            if (!auftrag) return null;
            const enriched = enrichedAuftraege.find(a => a.record_id === top.id);
            const nextStatus = (() => {
              const k = lookupKey(auftrag.fields.status);
              if (k === 'offen') return 'in_bearbeitung';
              if (k === 'in_bearbeitung') return 'abgeschlossen';
              return null;
            })();
            const nextLabel = (() => {
              if (lookupKey(auftrag.fields.status) === 'offen') return 'In Bearbeitung';
              if (lookupKey(auftrag.fields.status) === 'in_bearbeitung') return 'Abschließen';
              return null;
            })();
            return (
              <>
                <RecordHeader
                  title={enriched?.kundeName || auftrag.fields.auftragsnummer || 'Auftrag'}
                  subtitle={auftrag.fields.status?.label}
                  badges={<span className="text-xs text-muted-foreground">{auftrag.fields.auftragsnummer}</span>}
                />
                <AuftraegeDetails
                  record={auftrag}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungenDefaults({ auftrag: auftrag.record_id });
                    setEditingRechnung(undefined);
                    setRechnungenDialogOpen(true);
                    overlay.close();
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const fahrzeug = fahrzeuge.find(f => f.record_id === top.id);
            if (!fahrzeug) return null;
            const k = kunden.find(k => k.record_id === extractRecordId(fahrzeug.fields.kunde));
            return (
              <>
                <RecordHeader
                  title={[fahrzeug.fields.kennzeichen, fahrzeug.fields.marke, fahrzeug.fields.modell].filter(Boolean).join(' · ')}
                  subtitle={k ? `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() : undefined}
                />
                <FahrzeugeDetails
                  record={fahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ fahrzeug: fahrzeug.record_id, kunde: extractRecordId(fahrzeug.fields.kunde) ?? undefined });
                    setEditingAuftrag(undefined);
                    setAuftraegeDialogOpen(true);
                    overlay.close();
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const kunde = kunden.find(k => k.record_id === top.id);
            if (!kunde) return null;
            return (
              <>
                <RecordHeader
                  title={`${kunde.fields.vorname ?? ''} ${kunde.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={kunde.fields.telefon ?? kunde.fields.email}
                />
                <KundenDetails
                  record={kunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    overlay.close();
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ kunde: kunde.record_id });
                    setEditingAuftrag(undefined);
                    setAuftraegeDialogOpen(true);
                    overlay.close();
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (!rechnung) return null;
            const auftragTarget = auftraege.find(a => a.record_id === extractRecordId(rechnung.fields.auftrag));
            return (
              <>
                <RecordHeader
                  title={rechnung.fields.rechnungsnummer || 'Rechnung'}
                  subtitle={rechnung.fields.zahlungsstatus?.label}
                />
                <RechnungenDetails
                  record={rechnung}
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
            const auftrag = auftraege.find(a => a.record_id === top.id);
            if (!auftrag) return null;
            const k = lookupKey(auftrag.fields.status);
            if (k === 'offen') return { label: 'In Bearbeitung', onClick: () => { void advanceStatus(auftrag as unknown as EnrichedAuftraege, 'in_bearbeitung'); overlay.close(); } };
            if (k === 'in_bearbeitung') return { label: 'Abschließen', onClick: () => { void advanceStatus(auftrag as unknown as EnrichedAuftraege, 'abgeschlossen'); overlay.close(); } };
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (!rechnung) return null;
            const k = lookupKey(rechnung.fields.zahlungsstatus);
            if (k === 'offen' || k === 'ueberfaellig') return { label: 'Als bezahlt markieren', onClick: () => { void markierenAlsBezahlt(rechnung as unknown as EnrichedRechnungen); overlay.close(); } };
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(a => a.record_id === top.id);
            if (a) { setEditingAuftrag(a); setAuftraegeDefaults(undefined); setAuftraegeDialogOpen(true); }
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(r => r.record_id === top.id);
            if (r) { setEditingRechnung(r); setRechnungenDefaults(undefined); setRechnungenDialogOpen(true); }
          }
        }}
      />

      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => setAuftraegeDialogOpen(false)}
        onSubmit={async fields => {
          if (editingAuftrag) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftrag.record_id, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingAuftrag ? editingAuftrag.fields : auftraegeDefaults}
        recordId={editingAuftrag?.record_id}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungenDialogOpen}
        onClose={() => setRechnungenDialogOpen(false)}
        onSubmit={async fields => {
          if (editingRechnung) {
            await LivingAppsService.updateRechnungenEntry(editingRechnung.record_id, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={editingRechnung ? editingRechnung.fields : rechnungenDefaults}
        recordId={editingRechnung?.record_id}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />
    </>
  );
}
