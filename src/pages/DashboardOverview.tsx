import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isBefore, isAfter, startOfDay } from 'date-fns';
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
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { IconAlertTriangle, IconCircleCheck, IconPlus, IconReceipt, IconClock } from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string };

const STATUS_COLS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(key: string | undefined): KanbanTone {
  if (key === 'abgeschlossen') return 'success';
  if (key === 'in_bearbeitung') return 'primary';
  if (key === 'warten_auf_teile') return 'warning';
  if (key === 'storniert') return 'default';
  return 'warning';
}

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<{ status?: string; kunde?: string; fahrzeug?: string } | undefined>();
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | undefined>();

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<{ auftrag?: string } | undefined>();
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | undefined>();

  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );
  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );

  const today = format(clock, 'yyyy-MM-dd');

  // Überfällige Rechnungen (Fälligkeitsdatum vor heute, nicht bezahlt/storniert)
  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const status = lookupKey(r.fields.zahlungsstatus);
      if (status === 'bezahlt' || status === 'storniert') return false;
      if (!r.fields.faelligkeitsdatum) return false;
      return r.fields.faelligkeitsdatum < today;
    }),
    [enrichedRechnungen, today]
  );

  // Offene Aufträge (nicht abgeschlossen, nicht storniert)
  const offeneAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      return s !== 'abgeschlossen' && s !== 'storniert';
    }),
    [enrichedAuftraege]
  );

  // Aufträge heute fällig oder überfällig
  const faelligeAuftraege = useMemo(
    () => enrichedAuftraege
      .filter(a => {
        const s = lookupKey(a.fields.status);
        if (s === 'abgeschlossen' || s === 'storniert') return false;
        return a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum <= today;
      })
      .sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? '')),
    [enrichedAuftraege, today]
  );

  // Rechnungen offen/ausstehend (nicht bezahlt, nicht storniert)
  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const s = lookupKey(r.fields.zahlungsstatus);
      return s !== 'bezahlt' && s !== 'storniert';
    }),
    [enrichedRechnungen]
  );

  // Advance: Auftrag zur nächsten Status-Stufe bringen
  const advanceAuftrag = useCallback(async (a: EnrichedAuftraege) => {
    const currentKey = lookupKey(a.fields.status);
    const statusFlow: Record<string, string> = {
      'offen': 'in_bearbeitung',
      'in_bearbeitung': 'abgeschlossen',
      'warten_auf_teile': 'in_bearbeitung',
    };
    const nextKey = statusFlow[currentKey ?? ''];
    if (!nextKey) return;
    const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
    const prevKey = currentKey ?? '';
    const prevLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === prevKey)?.label ?? prevKey;
    setAuftraege(prev => prev.map(x =>
      x.record_id === a.record_id
        ? { ...x, fields: { ...x.fields, status: { key: nextKey, label: nextLabel } } }
        : x
    ));
    try {
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: nextKey });
      undoToast(`Auftrag ${a.fields.auftragsnummer} → ${nextLabel}`, async () => {
        setAuftraege(prev => prev.map(x =>
          x.record_id === a.record_id
            ? { ...x, fields: { ...x.fields, status: { key: prevKey, label: prevLabel } } }
            : x
        ));
        await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: prevKey });
      });
    } catch {
      await fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  // Rechnung als bezahlt markieren
  const markRechnungBezahlt = useCallback(async (r: EnrichedRechnungen) => {
    const prevKey = lookupKey(r.fields.zahlungsstatus) ?? '';
    const prevLabel = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus']?.find(o => o.key === prevKey)?.label ?? prevKey;
    setRechnungen(prev => prev.map(x =>
      x.record_id === r.record_id
        ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
        : x
    ));
    try {
      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
      undoToast(`Rechnung ${r.fields.rechnungsnummer} als bezahlt markiert`, async () => {
        setRechnungen(prev => prev.map(x =>
          x.record_id === r.record_id
            ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: prevKey, label: prevLabel } } }
            : x
        ));
        await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: prevKey });
      });
    } catch {
      await fetchAll();
    }
  }, [setRechnungen, fetchAll]);

  // Kanban: Status ändern
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
    const current = auftraege.find(a => a.record_id === rid);
    const prevKey = lookupKey(current?.fields.status) ?? '';
    const prevLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === prevKey)?.label ?? prevKey;
    setAuftraege(prev => prev.map(a =>
      a.record_id === rid
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
      undoToast(`Status → ${newLabel}`, async () => {
        setAuftraege(prev => prev.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: { key: prevKey, label: prevLabel } } }
            : a
        ));
        await LivingAppsService.updateAuftraegeEntry(rid, { status: prevKey });
      });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // Kanban cards
  const kanbanCards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => {
        const statusKey = lookupKey(a.fields.status);
        return {
          id: `auftrag:${a.record_id}`,
          column: statusKey ?? STATUS_COLS[0]?.key ?? '',
          title: `${a.kundeName || 'Kein Kunde'} — ${a.fahrzeugName || 'Kein Fzg.'}`,
          subtitle: a.fields.fertigstellungsdatum
            ? `Fällig: ${formatDate(a.fields.fertigstellungsdatum)}`
            : a.fields.eingangsdatum
              ? `Eingang: ${formatDate(a.fields.eingangsdatum)}`
              : undefined,
          tone: toneForStatus(statusKey),
        };
      }),
    [enrichedAuftraege]
  );

  // Chart rows: Rechnungen nach Zahlungsstatus
  const rechnungChartRows = useMemo<ChartRow<EnrichedRechnungen>[]>(
    () => enrichedRechnungen.map(r => ({ id: `rechnung:${r.record_id}`, data: r })),
    [enrichedRechnungen]
  );

  // Kontext-Satz
  const contextLine = useMemo(() => {
    const names = namen(faelligeAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
    if (faelligeAuftraege.length > 0) {
      return `${offeneAuftraege.length} offene Aufträge — heute fällig: ${names}.`;
    }
    if (offeneAuftraege.length > 0) {
      return `${offeneAuftraege.length} offene Aufträge, keine heute fällig.`;
    }
    return 'Keine offenen Aufträge. Schöner Tag!';
  }, [faelligeAuftraege, offeneAuftraege]);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // Helpers for overlay
  const getAuftrag = (id: string) => auftraege.find(a => a.record_id === id);
  const getRechnung = (id: string) => rechnungen.find(r => r.record_id === id);
  const getKunde = (id: string) => kunden.find(k => k.record_id === id);
  const getFahrzeug = (id: string) => fahrzeuge.find(f => f.record_id === id);

  const ueberfaelligNames = namen(ueberfaelligeRechnungen.map(r => r.auftragName || r.fields.rechnungsnummer || ''));

  return (
    <>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">{gruss(clock)} Werkstatt</h1>
        <p className="text-muted-foreground mt-1">{contextLine}</p>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaelligeRechnungen.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: '✓ Als bezahlt markieren',
                onClick: () => markRechnungBezahlt(ueberfaelligeRechnungen[0]),
              }}
            >
              <b>{ueberfaelligNames}</b> — {ueberfaelligeRechnungen.length === 1 ? '1 Rechnung' : `${ueberfaelligeRechnungen.length} Rechnungen`} überfällig.
              Fällig seit {formatDate(ueberfaelligeRechnungen[0].fields.faelligkeitsdatum)}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.length}
              icon={<IconClock size={16} />}
              tone={offeneAuftraege.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Heute fällig"
              value={faelligeAuftraege.length}
              icon={<IconAlertTriangle size={16} />}
              tone={faelligeAuftraege.length > 0 ? 'destructive' : 'default'}
            />
            <StatStripItem
              title="Rechnungen offen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Kunden"
              value={kunden.length}
              icon={<IconCircleCheck size={16} />}
              tone="default"
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={STATUS_COLS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditingAuftrag(undefined);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Fällig & überfällig"
              items={faelligeAuftraege.map(a => ({
                id: a.record_id,
                title: `${a.kundeName || '–'} · ${a.fahrzeugName || '–'}`,
                secondLine: (
                  <>
                    <span className={
                      a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today
                        ? 'font-medium text-destructive'
                        : 'font-medium text-warning'
                    }>
                      {a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today ? 'Überfällig' : 'Heute fällig'}
                    </span>
                    <span className="text-muted-foreground"> · {a.fields.auftragsnummer}</span>
                  </>
                ),
                action: {
                  label: '→ Weiter',
                  onClick: () => advanceAuftrag(a),
                },
              }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alles im Zeitplan — prima!',
                action: {
                  label: 'Neuer Auftrag',
                  onClick: () => { setAuftragDefaults(undefined); setEditingAuftrag(undefined); setAuftragDialogOpen(true); },
                },
              }}
            />

            <ChartWidget
              title="Umsatz nach Monat"
              rows={rechnungChartRows}
              dimension={{ kind: 'time', accessor: r => r.data.fields.rechnungsdatum ?? null }}
              measure={{
                aggregate: 'sum',
                label: 'Umsatz (netto)',
                value: r => r.data.fields.betrag_netto ?? null,
                format: 'currency',
              }}
            />
          </>
        }
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => { setAuftragDialogOpen(false); setEditingAuftrag(undefined); setAuftragDefaults(undefined); }}
        onSubmit={async (fields) => {
          if (editingAuftrag) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftrag.record_id, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          await fetchAll();
        }}
        defaultValues={editingAuftrag ? editingAuftrag.fields : auftragDefaults}
        recordId={editingAuftrag?.record_id}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => { setRechnungDialogOpen(false); setEditingRechnung(undefined); setRechnungDefaults(undefined); }}
        onSubmit={async (fields) => {
          if (editingRechnung) {
            await LivingAppsService.updateRechnungenEntry(editingRechnung.record_id, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          await fetchAll();
        }}
        defaultValues={editingRechnung ? editingRechnung.fields : rechnungDefaults}
        recordId={editingRechnung?.record_id}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      {/* Overlay-Stack: one shell for all entity types */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = getAuftrag(top.id);
            if (!a) return null;
            const statusKey = lookupKey(a.fields.status);
            const statusFlow: Record<string, string> = { 'offen': 'in_bearbeitung', 'in_bearbeitung': 'abgeschlossen', 'warten_auf_teile': 'in_bearbeitung' };
            const nextKey = statusFlow[statusKey ?? ''];
            const nextLabel = nextKey ? (LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey) : null;
            return (
              <>
                <RecordHeader
                  title={`${(enrichedAuftraege.find(e => e.record_id === a.record_id))?.kundeName || 'Auftrag'} — ${(enrichedAuftraege.find(e => e.record_id === a.record_id))?.fahrzeugName || ''}`}
                  subtitle={a.fields.status?.label}
                  actions={
                    <button
                      className="text-xs text-primary underline shrink-0"
                      onClick={() => { setEditingAuftrag(a); setAuftragDefaults(undefined); setAuftragDialogOpen(true); }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <AuftraegeDetails
                  record={a}
                  kundenList={kunden}
                  fahrzeugeList={fahrzeuge}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: a.record_id });
                    setEditingRechnung(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const r = getRechnung(top.id);
            if (!r) return null;
            return (
              <>
                <RecordHeader
                  title={r.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={r.fields.zahlungsstatus?.label}
                  actions={
                    <button
                      className="text-xs text-primary underline shrink-0"
                      onClick={() => { setEditingRechnung(r); setRechnungDefaults(undefined); setRechnungDialogOpen(true); }}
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
            const k = getKunde(top.id);
            if (!k) return null;
            return (
              <>
                <RecordHeader
                  title={`${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || 'Kunde'}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  auftraegeList={auftraege}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => { overlay.close(); }}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => { setAuftragDefaults({ kunde: k.record_id }); setEditingAuftrag(undefined); setAuftragDialogOpen(true); }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = getFahrzeug(top.id);
            if (!f) return null;
            return (
              <>
                <RecordHeader
                  title={`${f.fields.marke ?? ''} ${f.fields.modell ?? ''} — ${f.fields.kennzeichen ?? ''}`.trim() || 'Fahrzeug'}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  auftraegeList={auftraege}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => { setAuftragDefaults({ fahrzeug: f.record_id }); setEditingAuftrag(undefined); setAuftragDialogOpen(true); }}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = getAuftrag(top.id);
            const statusKey = lookupKey(a?.fields.status);
            const statusFlow: Record<string, string> = { 'offen': 'in_bearbeitung', 'in_bearbeitung': 'abgeschlossen', 'warten_auf_teile': 'in_bearbeitung' };
            const nextKey = statusFlow[statusKey ?? ''];
            const nextLabel = nextKey ? (LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey) : null;
            if (!a || !nextLabel) return undefined;
            const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id);
            if (!enriched) return undefined;
            return { label: `→ ${nextLabel}`, onClick: () => advanceAuftrag(enriched) };
          }
          if (top.type === 'rechnung') {
            const r = getRechnung(top.id);
            const statusKey = lookupKey(r?.fields.zahlungsstatus);
            if (!r || statusKey === 'bezahlt' || statusKey === 'storniert') return undefined;
            const enriched = enrichedRechnungen.find(e => e.record_id === r.record_id);
            if (!enriched) return undefined;
            return { label: '✓ Als bezahlt markieren', onClick: () => markRechnungBezahlt(enriched) };
          }
          return undefined;
        }}
      />

      {/* Floating create button */}
      <button
        className="fixed bottom-6 right-6 z-[var(--z-overlay)] flex items-center gap-2 rounded-full bg-primary text-primary-foreground shadow-lg px-4 py-3 text-sm font-medium hover:bg-primary/90 transition-colors"
        onClick={() => { setAuftragDefaults(undefined); setEditingAuftrag(undefined); setAuftragDialogOpen(true); }}
      >
        <IconPlus size={18} className="shrink-0" />
        <span>Neuer Auftrag</span>
      </button>
    </>
  );
}
