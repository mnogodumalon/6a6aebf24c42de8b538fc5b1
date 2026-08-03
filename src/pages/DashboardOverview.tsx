import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isToday, isPast, isBefore, addDays } from 'date-fns';
import { de } from 'date-fns/locale';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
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
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertTriangle,
  IconPlus,
  IconCheck,
} from '@tabler/icons-react';

// ─── Overlay-Union ────────────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string };

// ─── Kanban columns from schema ───────────────────────────────────────────────
const STATUS_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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

// ─── Status-Workflow ──────────────────────────────────────────────────────────
const STATUS_FLOW: Record<string, string> = {
  offen: 'in_bearbeitung',
  in_bearbeitung: 'abgeschlossen',
  warten_auf_teile: 'in_bearbeitung',
};

function nextStatus(current: string | undefined): string | null {
  return current ? (STATUS_FLOW[current] ?? null) : null;
}

function nextStatusLabel(current: string | undefined): string | null {
  const next = nextStatus(current);
  if (!next) return null;
  return STATUS_COLUMNS.find(c => c.key === next)?.label ?? null;
}

export default function DashboardOverview() {
  const clock = useClock();

  const {
    kunden, setKunden,
    fahrzeuge, setFahrzeuge,
    mitarbeiter, setMitarbeiter,
    auftraege, setAuftraege,
    rechnungen, setRechnungen,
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

  // Context record for creating satellites from overlays
  const [contextAuftragId, setContextAuftragId] = useState<string | undefined>();

  const today = format(clock, 'yyyy-MM-dd');

  // ─── Derivations ─────────────────────────────────────────────────────────
  const activeAuftraege = useMemo(() =>
    enrichedAuftraege.filter(a => lookupKey(a.fields.status) !== 'storniert'),
    [enrichedAuftraege]
  );

  const offeneAuftraege = useMemo(() =>
    activeAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      return s === 'offen' || s === 'in_bearbeitung' || s === 'warten_auf_teile';
    }),
    [activeAuftraege]
  );

  const faelligeAuftraege = useMemo(() =>
    activeAuftraege.filter(a => {
      const d = a.fields.fertigstellungsdatum;
      if (!d) return false;
      const s = lookupKey(a.fields.status);
      if (s === 'abgeschlossen' || s === 'storniert') return false;
      try { return isBefore(parseISO(d), addDays(parseISO(today), 2)); } catch { return false; }
    }).sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? '')),
    [activeAuftraege, today]
  );

  const ueberfaelligeRechnungen = useMemo(() =>
    enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const offeneRechnungen = useMemo(() =>
    enrichedRechnungen.filter(r => {
      const s = lookupKey(r.fields.zahlungsstatus);
      return s === 'offen' || s === 'teilweise_bezahlt';
    }).sort((a, b) => (a.fields.faelligkeitsdatum ?? '').localeCompare(b.fields.faelligkeitsdatum ?? '')),
    [enrichedRechnungen]
  );

  // ─── Kanban cards ─────────────────────────────────────────────────────────
  const kanbanCards = useMemo<KanbanCard[]>(() =>
    enrichedAuftraege
      .filter(a => lookupKey(a.fields.status) !== 'storniert')
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => {
        const status = lookupKey(a.fields.status) ?? 'offen';
        const kundeLabel = a.kundeName || a.fields.auftragsnummer || 'Unbekannt';
        const fahrzeug = a.fahrzeugName || '';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: kundeLabel,
          subtitle: fahrzeug ? `${fahrzeug}${a.fields.fertigstellungsdatum ? ' · bis ' + formatDate(a.fields.fertigstellungsdatum) : ''}` : (a.fields.fertigstellungsdatum ? 'bis ' + formatDate(a.fields.fertigstellungsdatum) : a.fields.auftragsnummer),
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege]
  );

  // ─── Advance helper (shared by hero, worklist, overlay footer) ────────────
  const advanceAuftrag = useCallback(async (a: EnrichedAuftraege) => {
    const currentStatus = lookupKey(a.fields.status) ?? 'offen';
    const next = nextStatus(currentStatus);
    if (!next) return;
    const nextLabel = nextStatusLabel(currentStatus) ?? next;
    const prev = { ...a.fields };
    // Optimistic update
    setAuftraege(prev => prev.map(x =>
      x.record_id === a.record_id
        ? { ...x, fields: { ...x.fields, status: { key: next, label: nextLabel } } }
        : x
    ));
    try {
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: next });
      undoToast(`Auftrag ${a.fields.auftragsnummer ?? ''} → ${nextLabel}`, async () => {
        setAuftraege(px => px.map(x =>
          x.record_id === a.record_id
            ? { ...x, fields: { ...x.fields, status: prev.status } }
            : x
        ));
        await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: currentStatus });
      });
    } catch {
      await fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  // ─── Kanban move ──────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = STATUS_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    setAuftraege(prev => prev.map(a =>
      a.record_id === rid
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
      undoToast(`Status → ${newLabel}`, async () => {
        const orig = auftraege.find(a => a.record_id === rid);
        if (!orig) return;
        const origKey = lookupKey(orig.fields.status) ?? 'offen';
        setAuftraege(prev => prev.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: { key: origKey, label: STATUS_COLUMNS.find(c => c.key === origKey)?.label ?? origKey } } }
            : a
        ));
        await LivingAppsService.updateAuftraegeEntry(rid, { status: origKey });
      });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Hooks above early returns — ALL hooks must be before if(loading) ─────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Context line ─────────────────────────────────────────────────────────
  const offeneNamen = namen(offeneAuftraege.slice(0, 3).map(a => a.kundeName || a.fields.auftragsnummer || ''));
  const contextLine = offeneAuftraege.length === 0
    ? 'Alle Aufträge sind abgeschlossen — alles erledigt!'
    : `${offeneAuftraege.length} offene Aufträge${offeneNamen ? ' — ' + offeneNamen : ''}.`;

  // ─── Hero: überfällige Rechnungen ─────────────────────────────────────────
  const heroAuftrag = ueberfaelligeRechnungen.length > 0 ? ueberfaelligeRechnungen[0] : null;

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          onClick={() => { setAuftraegeDefaults(undefined); setAuftraegeDialogOpen(true); }}
          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <IconPlus size={16} className="shrink-0" />
          <span>Neuer Auftrag</span>
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          heroAuftrag ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: `Rechnung ${heroAuftrag.fields.rechnungsnummer ?? ''} als bezahlt markieren`,
                onClick: async () => {
                  const prev = heroAuftrag.fields.zahlungsstatus;
                  setRechnungen(r => r.map(x =>
                    x.record_id === heroAuftrag.record_id
                      ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
                      : x
                  ));
                  try {
                    await LivingAppsService.updateRechnungenEntry(heroAuftrag.record_id, { zahlungsstatus: 'bezahlt' });
                    undoToast('Rechnung als bezahlt markiert', async () => {
                      setRechnungen(r => r.map(x =>
                        x.record_id === heroAuftrag.record_id
                          ? { ...x, fields: { ...x.fields, zahlungsstatus: prev } }
                          : x
                      ));
                      await LivingAppsService.updateRechnungenEntry(heroAuftrag.record_id, { zahlungsstatus: lookupKey(prev) ?? 'ueberfaellig' });
                    });
                  } catch {
                    await fetchAll();
                  }
                },
              }}
            >
              <b>{ueberfaelligeRechnungen.length === 1
                ? `Rechnung ${heroAuftrag.fields.rechnungsnummer ?? ''}`
                : `${ueberfaelligeRechnungen.length} Rechnungen`
              }</b>{' '}überfällig
              {heroAuftrag.fields.faelligkeitsdatum
                ? ` — fällig war ${formatDate(heroAuftrag.fields.faelligkeitsdatum)}`
                : ''
              }
              {heroAuftrag.fields.betrag_brutto != null
                ? ` (${formatCurrency(heroAuftrag.fields.betrag_brutto)})`
                : ''
              }.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={auftraege.filter(a => lookupKey(a.fields.status) === 'offen').length}
              tone={auftraege.filter(a => lookupKey(a.fields.status) === 'offen').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="In Bearbeitung"
              value={auftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung').length}
              tone="primary"
            />
            <StatStripItem
              title="Warten auf Teile"
              value={auftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length}
              tone={auftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Rechnungen offen"
              value={offeneRechnungen.length}
              tone={offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Abgeschlossen"
              value={auftraege.filter(a => lookupKey(a.fields.status) === 'abgeschlossen').length}
              tone="success"
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={STATUS_COLUMNS}
            defaultCollapsed={['storniert', 'abgeschlossen']}
            onCardClick={card => {
              const id = card.id.split(':')[1] ?? '';
              overlay.replace({ type: 'auftrag', id });
            }}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftraegeDefaults({ status: column });
              setAuftraegeDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Bald fällig"
              items={faelligeAuftraege.slice(0, 8).map(a => {
                const d = a.fields.fertigstellungsdatum;
                const isOverdue = d ? isPast(parseISO(d)) && lookupKey(a.fields.status) !== 'abgeschlossen' : false;
                const isNow = d ? isToday(parseISO(d)) : false;
                const next = nextStatus(lookupKey(a.fields.status) ?? '');
                const nextLabel = nextStatusLabel(lookupKey(a.fields.status) ?? '');
                return {
                  id: a.record_id,
                  title: a.kundeName || a.fields.auftragsnummer || 'Unbekannt',
                  secondLine: (
                    <>
                      <span className={`font-medium ${isOverdue ? 'text-destructive' : isNow ? 'text-warning' : 'text-muted-foreground'}`}>
                        {isOverdue ? 'Überfällig' : isNow ? 'Heute fällig' : 'Demnächst'}
                      </span>
                      {d && <span className="text-muted-foreground"> · {formatDate(d)}</span>}
                      {a.fahrzeugName && <span className="text-muted-foreground"> · {a.fahrzeugName}</span>}
                    </>
                  ),
                  action: next && nextLabel ? {
                    label: <span className="flex items-center gap-1"><IconCheck size={14} />{nextLabel}</span>,
                    onClick: () => void advanceAuftrag(a),
                  } : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Keine Aufträge demnächst fällig.',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftraegeDefaults(undefined); setAuftraegeDialogOpen(true); } },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 6).map(r => {
                const d = r.fields.faelligkeitsdatum;
                const isOverdue = d ? isPast(parseISO(d)) : false;
                return {
                  id: r.record_id,
                  title: r.auftragName || r.fields.rechnungsnummer || 'Rechnung',
                  secondLine: (
                    <>
                      <span className="font-medium text-muted-foreground">
                        {r.fields.betrag_brutto != null ? formatCurrency(r.fields.betrag_brutto) : r.fields.betrag_netto != null ? formatCurrency(r.fields.betrag_netto) : '—'}
                      </span>
                      {d && (
                        <span className={`${isOverdue ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {' '}· fällig {formatDate(d)}
                        </span>
                      )}
                    </>
                  ),
                  action: {
                    label: <span className="flex items-center gap-1"><IconCheck size={14} />Bezahlt</span>,
                    onClick: async () => {
                      const prev = r.fields.zahlungsstatus;
                      setRechnungen(prev => prev.map(x =>
                        x.record_id === r.record_id
                          ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
                          : x
                      ));
                      try {
                        await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                        undoToast(`Rechnung ${r.fields.rechnungsnummer ?? ''} bezahlt`, async () => {
                          setRechnungen(px => px.map(x =>
                            x.record_id === r.record_id
                              ? { ...x, fields: { ...x.fields, zahlungsstatus: prev } }
                              : x
                          ));
                          await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: lookupKey(prev) ?? 'offen' });
                        });
                      } catch {
                        await fetchAll();
                      }
                    },
                  },
                };
              })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: `Alle Rechnungen bezahlt${offeneRechnungen.length === 0 ? ' — gut gemacht!' : ''}`,
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungenDefaults(undefined); setRechnungenDialogOpen(true); } },
              }}
            />
          </>
        }
      />

      {/* ─── Overlay stack ──────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = enrichedAuftraege.find(x => x.record_id === top.id);
            if (!a) return null;
            const next = nextStatus(lookupKey(a.fields.status) ?? '');
            const nextLabel = nextStatusLabel(lookupKey(a.fields.status) ?? '');
            return (
              <>
                <RecordHeader
                  title={a.kundeName || (a.fields.auftragsnummer ?? 'Auftrag')}
                  subtitle={a.fields.status?.label}
                  badges={
                    a.fields.fertigstellungsdatum
                      ? <span className="text-xs text-muted-foreground">bis {formatDate(a.fields.fertigstellungsdatum)}</span>
                      : undefined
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
                    setContextAuftragId(a.record_id);
                    setRechnungenDefaults({ auftrag: a.record_id });
                    setRechnungenDialogOpen(true);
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
                />
                <RechnungenDetails
                  record={r}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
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
                  title={[f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' ')}
                  subtitle={f.fields.kraftstoffart?.label}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ fahrzeug: f.record_id });
                    setAuftraegeDialogOpen(true);
                  }}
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
                  title={[k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={[k.fields.telefon, k.fields.email].filter(Boolean).join(' · ')}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugeDefaults({ kunde: k.record_id });
                    setFahrzeugeDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ kunde: k.record_id });
                    setAuftraegeDialogOpen(true);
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
                  title={[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={m.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={m}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = enrichedAuftraege.find(x => x.record_id === top.id);
            if (!a) return undefined;
            const next = nextStatus(lookupKey(a.fields.status) ?? '');
            const nextLabel = nextStatusLabel(lookupKey(a.fields.status) ?? '');
            if (!next || !nextLabel) return undefined;
            return {
              label: `→ ${nextLabel}`,
              onClick: () => void advanceAuftrag(a),
            };
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(x => x.record_id === top.id);
            if (!r) return undefined;
            const s = lookupKey(r.fields.zahlungsstatus);
            if (s === 'bezahlt' || s === 'storniert') return undefined;
            return {
              label: 'Als bezahlt markieren',
              onClick: async () => {
                const prev = r.fields.zahlungsstatus;
                setRechnungen(px => px.map(x =>
                  x.record_id === r.record_id
                    ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
                    : x
                ));
                try {
                  await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                  undoToast(`Rechnung ${r.fields.rechnungsnummer ?? ''} bezahlt`, async () => {
                    setRechnungen(px2 => px2.map(x =>
                      x.record_id === r.record_id
                        ? { ...x, fields: { ...x.fields, zahlungsstatus: prev } }
                        : x
                    ));
                    await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: lookupKey(prev) ?? 'offen' });
                  });
                } catch {
                  await fetchAll();
                }
              },
            };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return;
            setAuftraegeDefaults(a.fields as AuftraegeDialogDefaults);
            setAuftraegeDialogOpen(true);
          }
        }}
      />

      {/* ─── Dialogs ─────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => { setAuftraegeDialogOpen(false); setAuftraegeDefaults(undefined); }}
        onSubmit={async (fields) => {
          await LivingAppsService.createAuftraegeEntry(fields);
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
        onClose={() => { setRechnungenDialogOpen(false); setRechnungenDefaults(undefined); setContextAuftragId(undefined); }}
        onSubmit={async (fields) => {
          await LivingAppsService.createRechnungenEntry(fields);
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
        onSubmit={async (fields) => {
          await LivingAppsService.createFahrzeugeEntry(fields);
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
