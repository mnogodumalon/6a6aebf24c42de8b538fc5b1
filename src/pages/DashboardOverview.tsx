import { useState, useMemo, useCallback } from 'react';
import { format, isAfter, isBefore, parseISO, startOfDay } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Auftraege, Rechnungen } from '@/types/app';
import { LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS } from '@/types/app';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { KanbanWidget } from '@/components/widgets/KanbanWidget';
import type { KanbanCard } from '@/components/widgets/KanbanWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import type { FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN } from '@/config/ai-features';
import { AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertCircle,
  IconCircleCheck,
  IconClock,
  IconReceipt,
  IconPlus,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'rechnung'; id: string };

export default function DashboardOverview() {
  const clock = useClock();

  const {
    kunden, setKunden,
    fahrzeuge, setFahrzeuge,
    mitarbeiter,
    auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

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
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | null>(null);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | null>(null);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>();

  // Status-advance helper — shared across board, work-list, and overlay footer
  const advanceStatus = useCallback(async (auftrag: Auftraege) => {
    const current = lookupKey(auftrag.fields.status);
    const statusOrder = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
    const idx = statusOrder.indexOf(current ?? '');
    if (idx < 0 || idx >= statusOrder.length - 1) return;
    const nextKey = statusOrder[idx + 1];
    const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
    const prevStatus = auftrag.fields.status;
    // Optimistic update
    setAuftraege(prev => prev.map(a =>
      a.record_id === auftrag.record_id
        ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextLabel } } }
        : a
    ));
    undoToast(
      `Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${nextLabel}`,
      async () => {
        setAuftraege(prev => prev.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: prevStatus } }
            : a
        ));
        await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: lookupKey(prevStatus) }).catch(() => fetchAll());
      }
    );
    await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey }).catch(() => fetchAll());
  }, [setAuftraege, fetchAll]);

  // Mark invoice as paid
  const markRechnungBezahlt = useCallback(async (rechnung: Rechnungen) => {
    const prevStatus = rechnung.fields.zahlungsstatus;
    setRechnungen(prev => prev.map(r =>
      r.record_id === rechnung.record_id
        ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
        : r
    ));
    undoToast(
      `Rechnung ${rechnung.fields.rechnungsnummer ?? ''} als bezahlt markiert`,
      async () => {
        setRechnungen(prev => prev.map(r =>
          r.record_id === rechnung.record_id
            ? { ...r, fields: { ...r.fields, zahlungsstatus: prevStatus } }
            : r
        ));
        await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: lookupKey(prevStatus) }).catch(() => fetchAll());
      }
    );
    await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' }).catch(() => fetchAll());
  }, [setRechnungen, fetchAll]);

  // Derived data
  const today = format(clock, 'yyyy-MM-dd');
  const todayStart = startOfDay(clock);

  const activeAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k !== 'abgeschlossen' && k !== 'storniert';
    }),
    [enrichedAuftraege]
  );

  const ueberfaelligeAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      if (k === 'abgeschlossen' || k === 'storniert') return false;
      if (!a.fields.fertigstellungsdatum) return false;
      return isBefore(parseISO(a.fields.fertigstellungsdatum), todayStart);
    }),
    [enrichedAuftraege, todayStart]
  );

  const heuteAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      if (k === 'abgeschlossen' || k === 'storniert') return false;
      return a.fields.fertigstellungsdatum === today;
    }),
    [enrichedAuftraege, today]
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      return k === 'offen' || k === 'ueberfaellig' || k === 'teilweise_bezahlt';
    }),
    [enrichedRechnungen]
  );

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      if (k === 'bezahlt' || k === 'storniert') return false;
      if (!r.fields.faelligkeitsdatum) return false;
      return isBefore(parseISO(r.fields.faelligkeitsdatum), todayStart);
    }),
    [enrichedRechnungen, todayStart]
  );

  const offenCount = useMemo(
    () => auftraege.filter(a => lookupKey(a.fields.status) === 'offen').length,
    [auftraege]
  );
  const inBearbeitungCount = useMemo(
    () => auftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung').length,
    [auftraege]
  );
  const wartenCount = useMemo(
    () => auftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length,
    [auftraege]
  );

  // Kanban columns
  const kanbanColumns = useMemo(
    () => (LOOKUP_OPTIONS['auftraege']?.['status'] ?? [])
      .filter(o => o.key !== 'storniert')
      .map(o => ({
        key: o.key,
        label: o.label,
        tone: o.key === 'abgeschlossen' ? ('success' as const)
          : o.key === 'warten_auf_teile' ? ('warning' as const)
          : undefined,
      })),
    []
  );

  const kanbanCards: KanbanCard[] = useMemo(
    () => enrichedAuftraege
      .filter(a => lookupKey(a.fields.status) !== 'storniert')
      .sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? ''))
      .map(a => ({
        id: a.record_id,
        column: lookupKey(a.fields.status) ?? 'offen',
        title: a.fields.auftragsnummer ?? 'Ohne Nr.',
        subtitle: (
          <span className="text-xs text-muted-foreground">
            {a.kundeName || '—'}
            {a.fahrzeugName ? ` · ${a.fahrzeugName}` : ''}
            {a.fields.fertigstellungsdatum ? ` · bis ${formatDate(a.fields.fertigstellungsdatum)}` : ''}
          </span>
        ),
        tone: (() => {
          const k = lookupKey(a.fields.status);
          if (k === 'abgeschlossen') return 'success' as const;
          if (k === 'warten_auf_teile') return 'warning' as const;
          if (a.fields.fertigstellungsdatum && isBefore(parseISO(a.fields.fertigstellungsdatum), todayStart)) return 'destructive' as const;
          return undefined;
        })(),
      })),
    [enrichedAuftraege, todayStart]
  );

  // Context line
  const contextLine = useMemo(() => {
    const uNames = namen(ueberfaelligeAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
    if (ueberfaelligeAuftraege.length > 0) {
      return `${uNames} – ${ueberfaelligeAuftraege.length === 1 ? 'Auftrag überfällig' : 'Aufträge überfällig'}.`;
    }
    if (heuteAuftraege.length > 0) {
      const hNames = namen(heuteAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
      return `Heute fällig: ${hNames}.`;
    }
    if (activeAuftraege.length > 0) {
      return `${activeAuftraege.length} aktive ${activeAuftraege.length === 1 ? 'Auftrag' : 'Aufträge'} in der Werkstatt.`;
    }
    return 'Keine offenen Aufträge — alles erledigt!';
  }, [ueberfaelligeAuftraege, heuteAuftraege, activeAuftraege]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  return (
    <>
      {/* Page header */}
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{contextLine}</p>
        </div>
        <button
          onClick={() => { setEditingAuftrag(null); setAuftragDefaults(undefined); setAuftragDialogOpen(true); }}
          className="shrink-0 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90 transition-colors"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={ueberfaelligeAuftraege.length > 0 && (
          <HeroBanner
            icon={<IconAlertCircle size={18} />}
            action={{
              label: 'Weiterschalten',
              onClick: () => advanceStatus(ueberfaelligeAuftraege[0]),
            }}
          >
            <b>{namen(ueberfaelligeAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''))}</b>
            {' '}
            {ueberfaelligeAuftraege.length === 1 ? 'hat einen überfälligen Auftrag' : `haben überfällige Aufträge`}
            {' '}— fällig war {formatDate(ueberfaelligeAuftraege[0].fields.fertigstellungsdatum)}.
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offenCount}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={offenCount > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="In Bearbeitung"
              value={inBearbeitungCount}
              icon={<IconCircleCheck size={16} className="shrink-0" />}
              tone={inBearbeitungCount > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartenCount}
              icon={<IconAlertCircle size={16} className="shrink-0" />}
              tone={wartenCount > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} className="shrink-0" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            columns={kanbanColumns}
            cards={kanbanCards}
            defaultCollapsed={['abgeschlossen']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id })}
            onCardMove={async (cardId, newColumn) => {
              const auftrag = auftraege.find(a => a.record_id === cardId);
              if (!auftrag) return;
              const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
              const prevStatus = auftrag.fields.status;
              setAuftraege(prev => prev.map(a =>
                a.record_id === cardId
                  ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
                  : a
              ));
              undoToast(
                `Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${newLabel}`,
                async () => {
                  setAuftraege(prev => prev.map(a =>
                    a.record_id === cardId
                      ? { ...a, fields: { ...a.fields, status: prevStatus } }
                      : a
                  ));
                  await LivingAppsService.updateAuftraegeEntry(cardId, { status: lookupKey(prevStatus) }).catch(() => fetchAll());
                }
              );
              await LivingAppsService.updateAuftraegeEntry(cardId, { status: newColumn }).catch(() => fetchAll());
            }}
            onAddCard={column => {
              setEditingAuftrag(null);
              setAuftragDefaults({ status: column });
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig & überfällig"
              items={[...ueberfaelligeAuftraege, ...heuteAuftraege.filter(a => !ueberfaelligeAuftraege.find(u => u.record_id === a.record_id))]
                .map(a => ({
                  id: a.record_id,
                  title: `${a.fields.auftragsnummer ?? '—'} · ${a.kundeName || '—'}`,
                  secondLine: (
                    <>
                      <span className={`font-medium ${isBefore(parseISO(a.fields.fertigstellungsdatum ?? today), todayStart) ? 'text-destructive' : 'text-warning'}`}>
                        {isBefore(parseISO(a.fields.fertigstellungsdatum ?? today), todayStart) ? 'Überfällig' : 'Heute fällig'}
                      </span>
                      <span className="text-muted-foreground"> · {a.fahrzeugName || '—'}</span>
                    </>
                  ),
                  action: lookupKey(a.fields.status) !== 'abgeschlossen'
                    ? { label: '→ Weiter', onClick: () => advanceStatus(a) }
                    : undefined,
                }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              max={6}
              empty={{
                text: 'Keine fälligen Aufträge — alles im Zeitplan!',
                action: { label: 'Neuer Auftrag', onClick: () => { setEditingAuftrag(null); setAuftragDefaults(undefined); setAuftragDialogOpen(true); } },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen
                .sort((a, b) => (a.fields.faelligkeitsdatum ?? '').localeCompare(b.fields.faelligkeitsdatum ?? ''))
                .map(r => ({
                  id: r.record_id,
                  title: `${r.fields.rechnungsnummer ?? '—'} · ${formatCurrency(r.fields.betrag_brutto)}`,
                  secondLine: (
                    <>
                      <span className={`font-medium ${lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'text-destructive' : 'text-muted-foreground'}`}>
                        {r.fields.zahlungsstatus?.label ?? '—'}
                      </span>
                      {r.fields.faelligkeitsdatum && (
                        <span className="text-muted-foreground"> · fällig {formatDate(r.fields.faelligkeitsdatum)}</span>
                      )}
                    </>
                  ),
                  action: lookupKey(r.fields.zahlungsstatus) !== 'bezahlt'
                    ? { label: '✓ Bezahlt', onClick: () => markRechnungBezahlt(r) }
                    : undefined,
                }))}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              max={6}
              empty={{
                text: 'Alle Rechnungen bezahlt!',
                action: { label: 'Neue Rechnung', onClick: () => { setEditingRechnung(null); setRechnungDefaults(undefined); setRechnungDialogOpen(true); } },
              }}
            />
          </>
        }
      />

      {/* Record Overlay Host */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const auftrag = auftraege.find(a => a.record_id === top.id);
            if (!auftrag) return null;
            const statusKey = lookupKey(auftrag.fields.status);
            const statusOrder = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const canAdvance = statusOrder.indexOf(statusKey ?? '') < statusOrder.length - 1 && statusKey !== 'storniert';
            return (
              <>
                <RecordHeader
                  title={auftrag.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={`${auftrag.fields.status?.label ?? ''} · ${formatDate(auftrag.fields.fertigstellungsdatum)}`}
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
                    setEditingRechnung(null);
                    setRechnungDefaults({ auftrag: auftrag.record_id });
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const fahrzeug = fahrzeuge.find(f => f.record_id === top.id);
            if (!fahrzeug) return null;
            return (
              <>
                <RecordHeader
                  title={fahrzeug.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[fahrzeug.fields.marke, fahrzeug.fields.modell, fahrzeug.fields.baujahr?.toString()].filter(Boolean).join(' · ')}
                />
                <FahrzeugeDetails
                  record={fahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setEditingAuftrag(null);
                    setAuftragDefaults({ fahrzeug: fahrzeug.record_id });
                    setAuftragDialogOpen(true);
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
                  title={[kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ') || 'Kunde'}
                  subtitle={[kunde.fields.telefon, kunde.fields.email].filter(Boolean).join(' · ')}
                />
                <KundenDetails
                  record={kunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: kunde.record_id });
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setEditingAuftrag(null);
                    setAuftragDefaults({ kunde: kunde.record_id });
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (!rechnung) return null;
            return (
              <>
                <RecordHeader
                  title={rechnung.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={`${rechnung.fields.zahlungsstatus?.label ?? ''} · ${formatCurrency(rechnung.fields.betrag_brutto)}`}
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
            if (!auftrag) return undefined;
            const statusKey = lookupKey(auftrag.fields.status);
            const statusOrder = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const idx = statusOrder.indexOf(statusKey ?? '');
            if (idx < 0 || idx >= statusOrder.length - 1 || statusKey === 'storniert') return undefined;
            const nextKey = statusOrder[idx + 1];
            const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
            return { label: `→ ${nextLabel}`, onClick: () => advanceStatus(auftrag) };
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (!rechnung) return undefined;
            const k = lookupKey(rechnung.fields.zahlungsstatus);
            if (k === 'bezahlt' || k === 'storniert') return undefined;
            return { label: '✓ Als bezahlt markieren', onClick: () => markRechnungBezahlt(rechnung) };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const auftrag = auftraege.find(a => a.record_id === top.id);
            if (auftrag) { setEditingAuftrag(auftrag); setAuftragDefaults(auftrag.fields as AuftraegeDialogDefaults); setAuftragDialogOpen(true); }
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (rechnung) { setEditingRechnung(rechnung); setRechnungDefaults(rechnung.fields as RechnungenDialogDefaults); setRechnungDialogOpen(true); }
          }
        }}
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => { setAuftragDialogOpen(false); setEditingAuftrag(null); }}
        onSubmit={async fields => {
          if (editingAuftrag) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftrag.record_id, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={auftragDefaults}
        recordId={editingAuftrag?.record_id}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => { setRechnungDialogOpen(false); setEditingRechnung(null); }}
        onSubmit={async fields => {
          if (editingRechnung) {
            await LivingAppsService.updateRechnungenEntry(editingRechnung.record_id, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={rechnungDefaults}
        recordId={editingRechnung?.record_id}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createFahrzeugeEntry(fields);
          fetchAll();
        }}
        defaultValues={fahrzeugDefaults}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
