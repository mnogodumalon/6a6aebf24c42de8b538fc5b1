import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isAfter, isBefore, startOfDay } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
import {
  RecordOverlayHost,
  RecordHeader,
  useRecordOverlayStack,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { KundenDialog, type KundenDialogDefaults } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { IconAlertTriangle, IconPlus, IconCar, IconUsers, IconReceipt } from '@tabler/icons-react';

// ── Kanban columns from the schema ──────────────────────────────────────────
const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined): KanbanTone {
  if (status === 'abgeschlossen') return 'success';
  if (status === 'in_bearbeitung') return 'primary';
  if (status === 'warten_auf_teile') return 'warning';
  if (status === 'storniert') return 'default';
  return 'warning'; // offen → needs attention
}

// ── Overlay union type ───────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnung'; id: string };

export default function DashboardOverview() {
  const {
    kunden, setKunden, fahrzeuge, setFahrzeuge, mitarbeiter, auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  const overlay = useRecordOverlayStack<OverlayItem>();

  // ── Dialog state ─────────────────────────────────────────────────────────
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [editingAuftragId, setEditingAuftragId] = useState<string | undefined>();

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);
  const [kundeDefaults, setKundeDefaults] = useState<KundenDialogDefaults | undefined>();
  const [editingKundeId, setEditingKundeId] = useState<string | undefined>();

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>();
  const [editingFahrzeugId, setEditingFahrzeugId] = useState<string | undefined>();

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editingRechnungId, setEditingRechnungId] = useState<string | undefined>();

  // ── Derived data ──────────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const ueberfaelligeRechnungen = useMemo(() =>
    rechnungen.filter(r => {
      const key = lookupKey(r.fields.zahlungsstatus);
      if (key === 'bezahlt' || key === 'storniert') return false;
      if (!r.fields.faelligkeitsdatum) return false;
      return r.fields.faelligkeitsdatum < today;
    }),
    [rechnungen, today]
  );

  const offeneAuftraege = useMemo(() =>
    enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      return key !== 'abgeschlossen' && key !== 'storniert';
    }),
    [enrichedAuftraege]
  );

  const heuteAbzuschliessen = useMemo(() =>
    enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      if (key === 'abgeschlossen' || key === 'storniert') return false;
      return a.fields.fertigstellungsdatum === today;
    }),
    [enrichedAuftraege, today]
  );

  const offeneRechnungenSum = useMemo(() =>
    rechnungen
      .filter(r => {
        const key = lookupKey(r.fields.zahlungsstatus);
        return key === 'offen' || key === 'teilweise_bezahlt' || key === 'ueberfaellig';
      })
      .reduce((sum, r) => sum + (r.fields.betrag_brutto ?? r.fields.betrag_netto ?? 0), 0),
    [rechnungen]
  );

  // ── Kanban cards ──────────────────────────────────────────────────────────
  const cards = useMemo<KanbanCard[]>(() =>
    enrichedAuftraege.map(a => {
      const status = lookupKey(a.fields.status) ?? COLUMNS[0]?.key ?? '';
      const kundeLabel = a.kundeName || 'Kein Kunde';
      const fahrzeugLabel = a.fahrzeugName || '';
      return {
        id: `auftrag:${a.record_id}`,
        column: status,
        title: a.fields.auftragsnummer ?? 'Ohne Nummer',
        subtitle: [kundeLabel, fahrzeugLabel].filter(Boolean).join(' · '),
        tone: toneForStatus(status),
      };
    }),
    [enrichedAuftraege]
  );

  // ── Status advance helper ─────────────────────────────────────────────────
  const STATUS_ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];

  const advanceStatus = useCallback(async (auftrag: EnrichedAuftraege) => {
    const currentKey = lookupKey(auftrag.fields.status) ?? 'offen';
    const currentIdx = STATUS_ORDER.indexOf(currentKey);
    if (currentIdx < 0 || currentIdx >= STATUS_ORDER.length - 1) return;
    const nextKey = STATUS_ORDER[currentIdx + 1];
    const nextOption = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey);
    const nextLabel = nextOption?.label ?? nextKey;

    const prev = auftraege.map(a => a.record_id === auftrag.record_id
      ? { ...a, fields: { ...a.fields, status: auftrag.fields.status } }
      : a
    );
    setAuftraege(prev.map(a => a.record_id === auftrag.record_id
      ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextLabel } } }
      : a
    ));
    undoToast(
      `${auftrag.fields.auftragsnummer ?? 'Auftrag'} → ${nextLabel}`,
      async () => {
        setAuftraege(prev);
        await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: currentKey });
      }
    );
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ── Kanban move ───────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const auftrag = auftraege.find(a => a.record_id === rid);
    if (!auftrag) return;
    const newOption = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn);
    const newLabel = newOption?.label ?? newColumn;
    const prev = auftraege.map(a => ({ ...a }));
    setAuftraege(auftraege.map(a =>
      a.record_id === rid
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    undoToast(
      `${auftrag.fields.auftragsnummer ?? 'Auftrag'} → ${newLabel}`,
      async () => {
        setAuftraege(prev);
        const oldKey = lookupKey(auftrag.fields.status) ?? 'offen';
        await LivingAppsService.updateAuftraegeEntry(rid, { status: oldKey });
      }
    );
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ── Rechnung bezahlen ────────────────────────────────────────────────────
  const markRechnungBezahlt = useCallback(async (rechnung: Rechnungen) => {
    const prev = rechnungen.map(r => ({ ...r }));
    setRechnungen(rechnungen.map(r =>
      r.record_id === rechnung.record_id
        ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
        : r
    ));
    undoToast(
      `${rechnung.fields.rechnungsnummer ?? 'Rechnung'} als bezahlt markiert`,
      async () => {
        setRechnungen(prev);
        const oldKey = lookupKey(rechnung.fields.zahlungsstatus) ?? 'offen';
        await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: oldKey });
      }
    );
    try {
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' });
    } catch {
      await fetchAll();
    }
  }, [rechnungen, setRechnungen, fetchAll]);

  // ── Hero context ─────────────────────────────────────────────────────────
  const heroRechnung = ueberfaelligeRechnungen[0];
  const heroKundenNamen = useMemo(() => {
    const names = ueberfaelligeRechnungen.slice(0, 3).map(r => {
      const auftragId = extractRecordId(r.fields.auftrag);
      const auftrag = auftragId ? auftraegeMap.get(auftragId) : undefined;
      const kundeId = auftrag ? extractRecordId(auftrag.fields.kunde) : undefined;
      const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
      return [kunde?.fields.vorname, kunde?.fields.nachname].filter(Boolean).join(' ') || 'Unbekannt';
    });
    return namen(names);
  }, [ueberfaelligeRechnungen, auftraegeMap, kundenMap]);

  // ── Context line ──────────────────────────────────────────────────────────
  const contextLine = useMemo(() => {
    if (offeneAuftraege.length === 0 && auftraege.length === 0) {
      return 'Noch keine Aufträge — lege den ersten an.';
    }
    const inArbeit = enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung');
    const wartet = enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile');
    const parts: string[] = [];
    if (inArbeit.length > 0) {
      const inArbeitNamen = namen(inArbeit.slice(0, 2).map(a => a.kundeName || a.fields.auftragsnummer || ''));
      parts.push(`${inArbeit.length === 1 ? 'Auftrag von' : `${inArbeit.length} Aufträge, u.a. von`} ${inArbeitNamen} in Arbeit`);
    }
    if (wartet.length > 0) parts.push(`${wartet.length} warten auf Teile`);
    if (heuteAbzuschliessen.length > 0) parts.push(`${heuteAbzuschliessen.length} heute fällig`);
    return parts.length > 0 ? parts.join(' · ') + '.' : `${offeneAuftraege.length} offene Aufträge.`;
  }, [enrichedAuftraege, offeneAuftraege, heuteAbzuschliessen]);

  // ── Every hook ABOVE the early-returns ───────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ── Overlay record lookups ────────────────────────────────────────────────
  const topItem = overlay.top;
  const topAuftrag = topItem?.type === 'auftrag' ? auftraege.find(a => a.record_id === topItem.id) : undefined;
  const topKunde = topItem?.type === 'kunde' ? kunden.find(k => k.record_id === topItem.id) : undefined;
  const topFahrzeug = topItem?.type === 'fahrzeug' ? fahrzeuge.find(f => f.record_id === topItem.id) : undefined;
  const topMitarbeiter = topItem?.type === 'mitarbeiter' ? mitarbeiter.find(m => m.record_id === topItem.id) : undefined;
  const topRechnung = topItem?.type === 'rechnung' ? rechnungen.find(r => r.record_id === topItem.id) : undefined;

  // ── Overlay footer (advance action) ──────────────────────────────────────
  const overlayFooter = (() => {
    if (!topItem) return undefined;
    if (topItem.type === 'auftrag' && topAuftrag) {
      const currentKey = lookupKey(topAuftrag.fields.status) ?? 'offen';
      const currentIdx = STATUS_ORDER.indexOf(currentKey);
      if (currentIdx >= 0 && currentIdx < STATUS_ORDER.length - 1) {
        const nextKey = STATUS_ORDER[currentIdx + 1];
        const nextOption = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey);
        const nextLabel = nextOption?.label ?? nextKey;
        return { label: `→ ${nextLabel}`, onClick: () => advanceStatus(topAuftrag as unknown as EnrichedAuftraege) };
      }
    }
    if (topItem.type === 'rechnung' && topRechnung) {
      const key = lookupKey(topRechnung.fields.zahlungsstatus);
      if (key !== 'bezahlt' && key !== 'storniert') {
        return { label: '✓ Als bezahlt markieren', onClick: () => markRechnungBezahlt(topRechnung) };
      }
    }
    return undefined;
  })();

  return (
    <>
      {/* ── Page header ───────────────────────────────────────────────────── */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground truncate">{contextLine}</p>
        </div>
        <button
          onClick={() => { setAuftragDefaults(undefined); setEditingAuftragId(undefined); setAuftragDialogOpen(true); }}
          className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={ueberfaelligeRechnungen.length > 0 && (
          <HeroBanner
            icon={<IconAlertTriangle size={18} />}
            action={{
              label: '✓ Als bezahlt markieren',
              onClick: () => heroRechnung && markRechnungBezahlt(heroRechnung),
            }}
          >
            <b>{heroKundenNamen}</b>
            {' '}{ueberfaelligeRechnungen.length === 1 ? 'hat eine überfällige Rechnung' : `haben ${ueberfaelligeRechnungen.length} überfällige Rechnungen`}
            {heroRechnung?.fields.faelligkeitsdatum && ` — fällig seit ${formatDate(heroRechnung.fields.faelligkeitsdatum)}`}.
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'offen').length}
              tone={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'offen').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="In Arbeit"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung').length}
              tone="primary"
            />
            <StatStripItem
              title="Warten auf Teile"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length}
              icon={<IconReceipt size={14} className="shrink-0" />}
              tone={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Forderungen"
              value={formatCurrency(offeneRechnungenSum)}
              tone={offeneRechnungenSum > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Kunden"
              value={kunden.length}
              icon={<IconUsers size={14} className="shrink-0" />}
            />
            <StatStripItem
              title="Fahrzeuge"
              value={fahrzeuge.length}
              icon={<IconCar size={14} className="shrink-0" />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={cards}
            columns={COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditingAuftragId(undefined);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig"
              items={heuteAbzuschliessen.map(a => {
                const statusLabel = a.fields.status?.label ?? '—';
                const currentKey = lookupKey(a.fields.status) ?? 'offen';
                const currentIdx = STATUS_ORDER.indexOf(currentKey);
                const canAdvance = currentIdx >= 0 && currentIdx < STATUS_ORDER.length - 1;
                const nextKey = canAdvance ? STATUS_ORDER[currentIdx + 1] : null;
                const nextOption = nextKey ? LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === nextKey) : null;
                return {
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? 'Ohne Nummer',
                  secondLine: (
                    <>
                      <span className="font-medium text-warning-foreground">{a.kundeName || 'Kein Kunde'}</span>
                      <span className="text-muted-foreground"> · {a.fahrzeugName || '—'} · {statusLabel}</span>
                    </>
                  ),
                  action: canAdvance && nextOption
                    ? { label: `→ ${nextOption.label}`, onClick: () => advanceStatus(a) }
                    : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: offeneAuftraege.length > 0
                  ? `Nächster Termin: ${offeneAuftraege[0].fields.fertigstellungsdatum ? formatDate(offeneAuftraege[0].fields.fertigstellungsdatum) + ' — ' + (offeneAuftraege[0].kundeName || offeneAuftraege[0].fields.auftragsnummer || '') : 'keine Frist gesetzt'}`
                  : 'Alles erledigt — keine offenen Aufträge',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftragDefaults(undefined); setAuftragDialogOpen(true); } },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={ueberfaelligeRechnungen.slice(0, 5).concat(
                rechnungen
                  .filter(r => {
                    const key = lookupKey(r.fields.zahlungsstatus);
                    if (key === 'bezahlt' || key === 'storniert') return false;
                    if (!r.fields.faelligkeitsdatum) return true;
                    return r.fields.faelligkeitsdatum >= today;
                  })
                  .slice(0, 3)
              ).filter((r, i, arr) => arr.findIndex(x => x.record_id === r.record_id) === i).slice(0, 8).map(r => {
                const auftragId = extractRecordId(r.fields.auftrag);
                const auftrag = auftragId ? auftraegeMap.get(auftragId) : undefined;
                const kundeId = auftrag ? extractRecordId(auftrag.fields.kunde) : undefined;
                const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
                const kundeName = [kunde?.fields.vorname, kunde?.fields.nachname].filter(Boolean).join(' ') || '—';
                const isUeberfaellig = r.fields.faelligkeitsdatum && r.fields.faelligkeitsdatum < today;
                return {
                  id: r.record_id,
                  title: r.fields.rechnungsnummer ?? 'Ohne Nummer',
                  secondLine: (
                    <>
                      <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-foreground'}`}>
                        {isUeberfaellig ? 'Überfällig' : 'Offen'}
                      </span>
                      <span className="text-muted-foreground">
                        {' · '}{kundeName}{' · '}{formatCurrency(r.fields.betrag_brutto ?? r.fields.betrag_netto)}
                      </span>
                    </>
                  ),
                  action: { label: '✓ Bezahlt', onClick: () => markRechnungBezahlt(r) },
                };
              })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Alle Rechnungen bezahlt — top!',
                action: {
                  label: 'Neue Rechnung',
                  onClick: () => { setRechnungDefaults(undefined); setEditingRechnungId(undefined); setRechnungDialogOpen(true); },
                },
              }}
            />
          </>
        }
      />

      {/* ── RecordOverlayHost ─────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag' && topAuftrag) {
            return (
              <>
                <RecordHeader
                  title={topAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={[topAuftrag.fields.status?.label, topAuftrag.fields.eingangsdatum ? formatDate(topAuftrag.fields.eingangsdatum) : undefined].filter(Boolean).join(' · ')}
                />
                <AuftraegeDetails
                  record={topAuftrag}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: topAuftrag.record_id });
                    setEditingRechnungId(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde' && topKunde) {
            return (
              <>
                <RecordHeader
                  title={[topKunde.fields.vorname, topKunde.fields.nachname].filter(Boolean).join(' ') || 'Kunde'}
                  subtitle={topKunde.fields.ort}
                />
                <KundenDetails
                  record={topKunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: topKunde.record_id });
                    setEditingFahrzeugId(undefined);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: topKunde.record_id });
                    setEditingAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug' && topFahrzeug) {
            return (
              <>
                <RecordHeader
                  title={[topFahrzeug.fields.kennzeichen, topFahrzeug.fields.marke, topFahrzeug.fields.modell].filter(Boolean).join(' · ') || 'Fahrzeug'}
                  subtitle={topFahrzeug.fields.baujahr ? `Bj. ${topFahrzeug.fields.baujahr}` : undefined}
                />
                <FahrzeugeDetails
                  record={topFahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: topFahrzeug.record_id });
                    setEditingAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter' && topMitarbeiter) {
            return (
              <>
                <RecordHeader
                  title={[topMitarbeiter.fields.vorname, topMitarbeiter.fields.nachname].filter(Boolean).join(' ') || 'Mitarbeiter'}
                  subtitle={topMitarbeiter.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={topMitarbeiter}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults(undefined);
                    setEditingAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung' && topRechnung) {
            return (
              <>
                <RecordHeader
                  title={topRechnung.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={[topRechnung.fields.zahlungsstatus?.label, topRechnung.fields.rechnungsdatum ? formatDate(topRechnung.fields.rechnungsdatum) : undefined].filter(Boolean).join(' · ')}
                />
                <RechnungenDetails
                  record={topRechnung}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          return null;
        }}
        footer={overlayFooter ? () => overlayFooter : undefined}
        onEdit={top => {
          if (top.type === 'auftrag' && topAuftrag) {
            setAuftragDefaults(topAuftrag.fields as AuftraegeDialogDefaults);
            setEditingAuftragId(topAuftrag.record_id);
            setAuftragDialogOpen(true);
          } else if (top.type === 'kunde' && topKunde) {
            setKundeDefaults(topKunde.fields as KundenDialogDefaults);
            setEditingKundeId(topKunde.record_id);
            setKundeDialogOpen(true);
          } else if (top.type === 'fahrzeug' && topFahrzeug) {
            setFahrzeugDefaults(topFahrzeug.fields as FahrzeugeDialogDefaults);
            setEditingFahrzeugId(topFahrzeug.record_id);
            setFahrzeugDialogOpen(true);
          } else if (top.type === 'rechnung' && topRechnung) {
            setRechnungDefaults(topRechnung.fields as RechnungenDialogDefaults);
            setEditingRechnungId(topRechnung.record_id);
            setRechnungDialogOpen(true);
          }
        }}
      />

      {/* ── Dialoge ───────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => setAuftragDialogOpen(false)}
        onSubmit={async (fields) => {
          if (editingAuftragId) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftragId, fields as any);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={auftragDefaults}
        recordId={editingAuftragId}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />
      <KundenDialog
        open={kundeDialogOpen}
        onClose={() => setKundeDialogOpen(false)}
        onSubmit={async (fields) => {
          if (editingKundeId) {
            await LivingAppsService.updateKundenEntry(editingKundeId, fields as any);
          } else {
            await LivingAppsService.createKundenEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={kundeDefaults}
        recordId={editingKundeId}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />
      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async (fields) => {
          if (editingFahrzeugId) {
            await LivingAppsService.updateFahrzeugeEntry(editingFahrzeugId, fields as any);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugDefaults}
        recordId={editingFahrzeugId}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => setRechnungDialogOpen(false)}
        onSubmit={async (fields) => {
          if (editingRechnungId) {
            await LivingAppsService.updateRechnungenEntry(editingRechnungId, fields as any);
          } else {
            await LivingAppsService.createRechnungenEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={rechnungDefaults}
        recordId={editingRechnungId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />
    </>
  );
}
