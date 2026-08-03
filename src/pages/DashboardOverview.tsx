import { useState, useMemo, useCallback } from 'react';
import { format, isToday, isPast, parseISO } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency } from '@/lib/formatters';
import { lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import {
  KanbanWidget,
} from '@/components/widgets/KanbanWidget';
import type { KanbanCard, KanbanColumn } from '@/components/widgets/KanbanWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
  RecordField,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import type { FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertCircle,
  IconCircleCheck,
  IconClockHour4,
  IconFileInvoice,
  IconPlus,
  IconBuildingWarehouse,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string };

export default function DashboardOverview() {
  const clock = useClock();

  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftraegeDialogOpen, setAuftraegeDialogOpen] = useState(false);
  const [auftraegeDefaults, setAuftraegeDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [rechnungenDialogOpen, setRechnungenDialogOpen] = useState(false);
  const [rechnungenDefaults, setRechnungenDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [fahrzeugeDialogOpen, setFahrzeugeDialogOpen] = useState(false);
  const [fahrzeugeDefaults, setFahrzeugeDefaults] = useState<FahrzeugeDialogDefaults | undefined>();

  // Status filter for WorkList
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  // KPI derivations
  const today = format(clock, 'yyyy-MM-dd');
  const offeneAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k !== 'abgeschlossen' && k !== 'storniert';
    }),
    [enrichedAuftraege]
  );
  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      return k === 'ueberfaellig' || (k === 'offen' && r.fields.faelligkeitsdatum && r.fields.faelligkeitsdatum < today);
    }),
    [enrichedRechnungen, today]
  );
  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      return k === 'offen' || k === 'teilweise_bezahlt';
    }),
    [enrichedRechnungen]
  );
  const abgeschlosseneHeute = useMemo(
    () => enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k === 'abgeschlossen' && a.fields.fertigstellungsdatum === today;
    }),
    [enrichedAuftraege, today]
  );

  // Auftraege fällig heute/bald (fertigstellungsdatum <= today, not done)
  const faelligeAuftraege = useMemo(
    () => offeneAuftraege
      .filter(a => a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum <= today)
      .sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? '')),
    [offeneAuftraege, today]
  );

  // Kanban columns
  const kanbanColumns: KanbanColumn[] = useMemo(
    () => (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
      key: o.key,
      label: o.label,
      tone: o.key === 'abgeschlossen' ? 'success' as const
        : o.key === 'storniert' ? 'default' as const
        : o.key === 'warten_auf_teile' ? 'warning' as const
        : o.key === 'in_bearbeitung' ? 'primary' as const
        : 'default' as const,
    })),
    []
  );

  const kanbanCards: KanbanCard[] = useMemo(
    () => {
      const filtered = statusFilter
        ? enrichedAuftraege.filter(a => lookupKey(a.fields.status) === statusFilter)
        : enrichedAuftraege;
      return filtered.map(a => ({
        id: `auftrag:${a.record_id}`,
        column: lookupKey(a.fields.status) ?? '',
        title: a.fields.auftragsnummer ?? '—',
        subtitle: [a.kundeName, a.fahrzeugName].filter(Boolean).join(' · ') || undefined,
        tone: lookupKey(a.fields.status) === 'warten_auf_teile' ? 'warning' as const
          : lookupKey(a.fields.status) === 'abgeschlossen' ? 'success' as const
          : 'default' as const,
      }));
    },
    [enrichedAuftraege, statusFilter]
  );

  // Advance status helper (shared across hero, WorkList, overlay footer)
  const advanceStatus = useCallback(async (auftrag: Auftraege | EnrichedAuftraege) => {
    const currentKey = lookupKey(auftrag.fields.status);
    const order = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
    const idx = order.indexOf(currentKey ?? '');
    if (idx < 0 || idx >= order.length - 1) return;
    const nextKey = order[idx + 1];
    const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
    const prevFields = { status: auftrag.fields.status };
    // Optimistic update
    setAuftraege(prev => prev.map(a =>
      a.record_id === auftrag.record_id
        ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextLabel } } }
        : a
    ));
    undoToast(`Status → ${nextLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: prevFields.status } }
          : a
      ));
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: currentKey ?? '' });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey });
    } catch {
      fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  // Mark Rechnung bezahlt
  const markRechnungBezahlt = useCallback(async (rechnung: Rechnungen | EnrichedRechnungen) => {
    const prev = rechnung.fields.zahlungsstatus;
    undoToast('Rechnung als bezahlt markiert', async () => {
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: lookupKey(prev) ?? 'offen' });
      fetchAll();
    });
    try {
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' });
      fetchAll();
    } catch {
      fetchAll();
    }
  }, [fetchAll]);

  // onCardMove for Kanban
  const handleCardMove = useCallback(async (cardId: string, newColumn: string) => {
    const id = cardId.split(':')[1];
    const auftrag = auftraege.find(a => a.record_id === id);
    if (!auftrag) return;
    const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
    const prevStatus = auftrag.fields.status;
    // Optimistic
    setAuftraege(prev => prev.map(a =>
      a.record_id === id
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    undoToast(`Status → ${newLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === id
          ? { ...a, fields: { ...a.fields, status: prevStatus } }
          : a
      ));
      await LivingAppsService.updateAuftraegeEntry(id, { status: lookupKey(prevStatus) ?? '' });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(id, { status: newColumn });
    } catch {
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // Context line
  const contextLine = useMemo(() => {
    const parts: string[] = [];
    if (faelligeAuftraege.length > 0) {
      const names = faelligeAuftraege.slice(0, 3).map(a => a.kundeName || a.fields.auftragsnummer || '');
      parts.push(`${namen(names)} ${faelligeAuftraege.length === 1 ? 'wartet auf Fertigstellung' : 'warten auf Fertigstellung'}`);
    }
    if (ueberfaelligeRechnungen.length > 0) {
      parts.push(`${ueberfaelligeRechnungen.length} Rechnung${ueberfaelligeRechnungen.length > 1 ? 'en' : ''} überfällig`);
    }
    if (parts.length === 0) {
      return offeneAuftraege.length > 0
        ? `${offeneAuftraege.length} offene Aufträge in der Werkstatt.`
        : 'Keine offenen Aufträge — alles erledigt!';
    }
    return parts.join(' · ') + '.';
  }, [faelligeAuftraege, ueberfaelligeRechnungen, offeneAuftraege]);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below: plain derivations only ───

  const heroRechnung = ueberfaelligeRechnungen[0];

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          onClick={() => { setAuftraegeDefaults(undefined); setAuftraegeDialogOpen(true); }}
          className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shrink-0"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={ueberfaelligeRechnungen.length > 0 && heroRechnung && (
          <HeroBanner
            icon={<IconAlertCircle size={18} />}
            action={{
              label: 'Als bezahlt markieren',
              onClick: () => markRechnungBezahlt(heroRechnung),
            }}
          >
            <b>{namen(ueberfaelligeRechnungen.map(r => r.auftragName || r.fields.rechnungsnummer || ''))}</b>
            {' '}— {ueberfaelligeRechnungen.length === 1 ? 'Rechnung überfällig' : `${ueberfaelligeRechnungen.length} Rechnungen überfällig`}.
            {heroRechnung.fields.faelligkeitsdatum && ` Fällig seit ${formatDate(heroRechnung.fields.faelligkeitsdatum)}.`}
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.length}
              icon={<IconClockHour4 size={14} className="shrink-0" />}
              tone="default"
            />
            <StatStripItem
              title="Fällig"
              value={faelligeAuftraege.length}
              icon={<IconAlertCircle size={14} className="shrink-0" />}
              tone={faelligeAuftraege.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(statusFilter === '_faellig' ? null : '_faellig')}
              active={statusFilter === '_faellig'}
            />
            <StatStripItem
              title="Heute fertig"
              value={abgeschlosseneHeute.length}
              icon={<IconCircleCheck size={14} className="shrink-0" />}
              tone={abgeschlosseneHeute.length > 0 ? 'success' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconFileInvoice size={14} className="shrink-0" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            columns={kanbanColumns}
            cards={kanbanCards}
            defaultCollapsed={['storniert']}
            onCardClick={card => {
              const id = card.id.split(':')[1];
              overlay.replace({ type: 'auftrag', id });
            }}
            onCardMove={handleCardMove}
            onAddCard={column => {
              setAuftraegeDefaults({ status: column, eingangsdatum: today });
              setAuftraegeDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Fällig & ausstehend"
              items={faelligeAuftraege.slice(0, 8).map(a => {
                const currentKey = lookupKey(a.fields.status);
                const nextLabel = (() => {
                  const order = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
                  const idx = order.indexOf(currentKey ?? '');
                  if (idx < 0 || idx >= order.length - 1) return null;
                  return LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === order[idx + 1])?.label ?? null;
                })();
                return {
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? '—',
                  secondLine: (
                    <>
                      <span className={`font-medium ${a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today ? 'text-destructive' : 'text-warning'}`}>
                        {a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today ? 'Überfällig' : 'Heute fällig'}
                      </span>
                      {a.kundeName && <span className="text-muted-foreground"> · {a.kundeName}</span>}
                      {a.fields.fertigstellungsdatum && (
                        <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
                      )}
                    </>
                  ),
                  action: nextLabel ? {
                    label: `→ ${nextLabel}`,
                    onClick: () => advanceStatus(a),
                  } : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alle Aufträge im Zeitplan',
                action: { label: 'Neuer Auftrag', onClick: () => setAuftraegeDialogOpen(true) },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 6).map(r => ({
                id: r.record_id,
                title: r.fields.rechnungsnummer ?? '—',
                secondLine: (
                  <>
                    <span className={`font-medium ${lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'text-destructive' : 'text-muted-foreground'}`}>
                      {r.fields.zahlungsstatus?.label ?? 'Offen'}
                    </span>
                    {r.fields.betrag_brutto != null && (
                      <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                    )}
                    {r.fields.faelligkeitsdatum && (
                      <span className="text-muted-foreground"> · {formatDate(r.fields.faelligkeitsdatum)}</span>
                    )}
                  </>
                ),
                action: {
                  label: '✓ Bezahlt',
                  onClick: () => markRechnungBezahlt(r),
                },
              }))}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Alle Rechnungen bezahlt',
                action: { label: 'Neue Rechnung', onClick: () => setRechnungenDialogOpen(true) },
              }}
            />
          </>
        }
      />

      {/* ─── Overlay host (single shell for all entity types) ─── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const auftrag = auftraege.find(a => a.record_id === top.id);
            if (!auftrag) return null;
            const currentKey = lookupKey(auftrag.fields.status);
            const nextInfo = (() => {
              const order = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
              const idx = order.indexOf(currentKey ?? '');
              if (idx < 0 || idx >= order.length - 1) return null;
              const nextKey = order[idx + 1];
              const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
              return { label: `→ ${nextLabel}` };
            })();
            return (
              <>
                <RecordHeader
                  title={auftrag.fields.auftragsnummer ?? '—'}
                  subtitle={[
                    auftrag.fields.status?.label,
                    auftraegeMap.get(auftrag.record_id) ? undefined : undefined,
                  ].filter(Boolean).join(' · ')}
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
                    setRechnungenDialogOpen(true);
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
                  title={[fahrzeug.fields.kennzeichen, fahrzeug.fields.marke, fahrzeug.fields.modell].filter(Boolean).join(' · ')}
                  subtitle={fahrzeug.fields.baujahr ? `Bj. ${fahrzeug.fields.baujahr}` : undefined}
                />
                <FahrzeugeDetails
                  record={fahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ fahrzeug: fahrzeug.record_id, eingangsdatum: today });
                    setAuftraegeDialogOpen(true);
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
                  title={[kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={[kunde.fields.telefon, kunde.fields.email].filter(Boolean).join(' · ')}
                />
                <KundenDetails
                  record={kunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugeDefaults({ kunde: kunde.record_id });
                    setFahrzeugeDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ kunde: kunde.record_id, eingangsdatum: today });
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const ma = mitarbeiter.find(m => m.record_id === top.id);
            if (!ma) return null;
            return (
              <>
                <RecordHeader
                  title={[ma.fields.vorname, ma.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={ma.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={ma}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ eingangsdatum: today });
                    setAuftraegeDialogOpen(true);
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
                  title={rechnung.fields.rechnungsnummer ?? '—'}
                  subtitle={rechnung.fields.betrag_brutto != null ? formatCurrency(rechnung.fields.betrag_brutto) : undefined}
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
            const currentKey = lookupKey(auftrag.fields.status);
            const order = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const idx = order.indexOf(currentKey ?? '');
            if (idx < 0 || idx >= order.length - 1) return undefined;
            const nextKey = order[idx + 1];
            const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey)?.label ?? nextKey;
            return { label: `→ ${nextLabel}`, onClick: () => advanceStatus(auftrag) };
          }
          if (top.type === 'rechnung') {
            const rechnung = rechnungen.find(r => r.record_id === top.id);
            if (!rechnung) return undefined;
            const k = lookupKey(rechnung.fields.zahlungsstatus);
            if (k === 'bezahlt' || k === 'storniert') return undefined;
            return { label: 'Als bezahlt markieren', onClick: () => markRechnungBezahlt(rechnung) };
          }
          return undefined;
        }}
      />

      {/* ─── Dialogs ─── */}
      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => { setAuftraegeDialogOpen(false); setAuftraegeDefaults(undefined); }}
        onSubmit={async fields => {
          await LivingAppsService.createAuftraegeEntry(fields as any);
          fetchAll();
        }}
        defaultValues={auftraegeDefaults}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />
      <RechnungenDialog
        open={rechnungenDialogOpen}
        onClose={() => { setRechnungenDialogOpen(false); setRechnungenDefaults(undefined); }}
        onSubmit={async fields => {
          await LivingAppsService.createRechnungenEntry(fields as any);
          fetchAll();
        }}
        defaultValues={rechnungenDefaults}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />
      <FahrzeugeDialog
        open={fahrzeugeDialogOpen}
        onClose={() => { setFahrzeugeDialogOpen(false); setFahrzeugeDefaults(undefined); }}
        onSubmit={async fields => {
          await LivingAppsService.createFahrzeugeEntry(fields as any);
          fetchAll();
        }}
        defaultValues={fahrzeugeDefaults}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
