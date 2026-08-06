import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isAfter, isBefore, addDays } from 'date-fns';
import { de } from 'date-fns/locale';
import {
  IconPlus,
  IconAlertTriangle,
  IconCar,
  IconUsers,
  IconReceipt,
  IconClipboardList,
  IconCircleCheck,
  IconClock,
} from '@tabler/icons-react';

import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';

import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';

import { KanbanWidget, type KanbanCard, type KanbanColumn } from '@/components/widgets/KanbanWidget';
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

import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';

import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';

import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';

// ─── Overlay item type ───────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag';    id: string }
  | { type: 'kunde';      id: string }
  | { type: 'fahrzeug';   id: string }
  | { type: 'mitarbeiter';id: string }
  | { type: 'rechnung';   id: string };

// ─── Kanban columns from schema ──────────────────────────────────────────────
const KANBAN_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined) {
  if (status === 'offen')           return 'warning'     as const;
  if (status === 'in_bearbeitung')  return 'primary'     as const;
  if (status === 'warten_auf_teile')return 'destructive' as const;
  if (status === 'abgeschlossen')   return 'success'     as const;
  return 'default' as const;
}

// ─── Context line ─────────────────────────────────────────────────────────────
function buildContextLine(
  auftraege: EnrichedAuftraege[],
  rechnungen: EnrichedRechnungen[],
  today: string,
): string {
  const offen    = auftraege.filter(a => lookupKey(a.fields.status) === 'offen');
  const inArbeit = auftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung');
  const ueberfaelligeRechnungen = rechnungen.filter(r =>
    lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ||
    (lookupKey(r.fields.zahlungsstatus) === 'offen' &&
      r.fields.faelligkeitsdatum && r.fields.faelligkeitsdatum < today)
  );

  const parts: string[] = [];
  if (inArbeit.length > 0) {
    const names = inArbeit.slice(0, 3).map(a => a.kundeName || a.fields.auftragsnummer || 'Auftrag').filter(Boolean);
    parts.push(`${inArbeit.length} Auftrag${inArbeit.length !== 1 ? 'räge' : ''} in Bearbeitung (${namen(names)})`);
  }
  if (offen.length > 0) {
    parts.push(`${offen.length} offen`);
  }
  if (ueberfaelligeRechnungen.length > 0) {
    parts.push(`${ueberfaelligeRechnungen.length} Rechnung${ueberfaelligeRechnungen.length !== 1 ? 'en' : ''} überfällig`);
  }
  if (parts.length === 0) {
    return 'Alles im grünen Bereich — keine offenen Aufträge.';
  }
  return parts.join(' · ') + '.';
}

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  // ─── Enriched ────────────────────────────────────────────────────────────
  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  // ─── Overlay stack ────────────────────────────────────────────────────────
  const overlay = useRecordOverlayStack<OverlayItem>();

  // ─── Dialog state ──────────────────────────────────────────────────────────
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editAuftragId, setEditAuftragId] = useState<string | undefined>(undefined);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editRechnungId, setEditRechnungId] = useState<string | undefined>(undefined);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugKundeId, setFahrzeugKundeId] = useState<string | undefined>(undefined);
  const [editFahrzeugId, setEditFahrzeugId] = useState<string | undefined>(undefined);

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);

  // ─── Helpers ──────────────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const openCreateAuftrag = useCallback((defaults?: AuftraegeDialogDefaults) => {
    setEditAuftragId(undefined);
    setAuftragDefaults(defaults);
    setAuftragDialogOpen(true);
  }, []);

  const openEditAuftrag = useCallback((a: Auftraege) => {
    setEditAuftragId(a.record_id);
    setAuftragDefaults(a.fields as AuftraegeDialogDefaults);
    setAuftragDialogOpen(true);
  }, []);

  // Advance status helper
  const advanceStatus = useCallback(async (auftrag: Auftraege) => {
    const statusOrder = ['offen', 'in_bearbeitung', 'abgeschlossen'];
    const cur = lookupKey(auftrag.fields.status) ?? 'offen';
    const idx = statusOrder.indexOf(cur);
    if (idx === -1 || idx >= statusOrder.length - 1) return;
    const nextKey = statusOrder[idx + 1];
    const nextLabel = KANBAN_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
    const snapshot = auftrag.fields.status;
    // Optimistic
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextLabel } } }
          : a
      )
    );
    undoToast(`Auftrag auf „${nextLabel}" gesetzt`, async () => {
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: snapshot } }
            : a
        )
      );
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: cur }).catch(() => fetchAll());
    });
    LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey }).catch(() => fetchAll());
  }, [setAuftraege, fetchAll]);

  // Mark invoice paid
  const markRechnungBezahlt = useCallback(async (rechnung: Rechnungen) => {
    const snapshot = rechnung.fields.zahlungsstatus;
    setRechnungen(prev =>
      prev.map(r =>
        r.record_id === rechnung.record_id
          ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
          : r
      )
    );
    undoToast(`Rechnung ${rechnung.fields.rechnungsnummer ?? ''} als bezahlt markiert`, async () => {
      setRechnungen(prev =>
        prev.map(r =>
          r.record_id === rechnung.record_id
            ? { ...r, fields: { ...r.fields, zahlungsstatus: snapshot } }
            : r
        )
      );
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'offen' }).catch(() => fetchAll());
    });
    LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' }).catch(() => fetchAll());
  }, [setRechnungen, fetchAll]);

  // ─── Derived data ─────────────────────────────────────────────────────────
  const auftraegeAktiv = useMemo(
    () => enrichedAuftraege.filter(a => !['abgeschlossen', 'storniert'].includes(lookupKey(a.fields.status) ?? '')),
    [enrichedAuftraege]
  );
  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r =>
      lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ||
      (lookupKey(r.fields.zahlungsstatus) === 'offen' &&
        r.fields.faelligkeitsdatum != null && r.fields.faelligkeitsdatum < today)
    ),
    [enrichedRechnungen, today]
  );
  const wartenAufTeile = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile'),
    [enrichedAuftraege]
  );
  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen'),
    [enrichedRechnungen]
  );

  // ─── Kanban cards ─────────────────────────────────────────────────────────
  const kanbanCards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege
      .slice()
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => {
        const status = lookupKey(a.fields.status) ?? KANBAN_COLUMNS[0]?.key ?? '';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: a.kundeName
            ? `${a.kundeName} · ${a.fahrzeugName || a.fields.auftragsnummer || ''}`
            : (a.fields.auftragsnummer ?? 'Auftrag'),
          subtitle: a.fields.fertigstellungsdatum
            ? `Fertig bis: ${formatDate(a.fields.fertigstellungsdatum)}`
            : (a.fields.eingangsdatum ? `Eingang: ${formatDate(a.fields.eingangsdatum)}` : undefined),
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege]
  );

  // ─── Kanban move ──────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = KANBAN_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const snapshot = auftraege.find(a => a.record_id === rid)?.fields.status;
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === rid
          ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
          : a
      )
    );
    undoToast(`Status auf „${newLabel}" geändert`, async () => {
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: snapshot } }
            : a
        )
      );
      const oldKey = lookupKey(snapshot) ?? 'offen';
      await LivingAppsService.updateAuftraegeEntry(rid, { status: oldKey }).catch(() => fetchAll());
    });
    LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn }).catch(() => fetchAll());
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Every hook above this line ──────────────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below: plain derivations only ───────────────────────────────────────

  const contextLine = buildContextLine(enrichedAuftraege, enrichedRechnungen, today);
  const greetingStr = gruss(clock);

  // Resolve records for overlay
  const topItem = overlay.top;
  const overlayAuftrag   = topItem?.type === 'auftrag'    ? auftraege.find(a => a.record_id === topItem.id)    : undefined;
  const overlayKunde     = topItem?.type === 'kunde'      ? kunden.find(k => k.record_id === topItem.id)       : undefined;
  const overlayFahrzeug  = topItem?.type === 'fahrzeug'   ? fahrzeuge.find(f => f.record_id === topItem.id)    : undefined;
  const overlayMitarb    = topItem?.type === 'mitarbeiter'? mitarbeiter.find(m => m.record_id === topItem.id)  : undefined;
  const overlayRechnung  = topItem?.type === 'rechnung'   ? rechnungen.find(r => r.record_id === topItem.id)   : undefined;

  return (
    <>
      {/* ─── Page header ────────────────────────────────────────────────── */}
      <div className="mb-6 flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">{greetingStr}</h1>
          <p className="mt-0.5 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          onClick={() => openCreateAuftrag()}
          className="mt-2 sm:mt-0 inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors shrink-0"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      {/* ─── Dashboard grid ─────────────────────────────────────────────── */}
      <DashboardGrid
        variant="wide"

        hero={
          ueberfaelligeRechnungen.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Als bezahlt markieren',
                onClick: () => markRechnungBezahlt(rechnungen.find(r => r.record_id === ueberfaelligeRechnungen[0].record_id)!),
              }}
            >
              <b>{namen(ueberfaelligeRechnungen.map(r => r.auftragName || r.fields.rechnungsnummer || 'Rechnung'))}</b>
              {ueberfaelligeRechnungen.length === 1 ? ' — Zahlung überfällig' : ` — ${ueberfaelligeRechnungen.length} Rechnungen überfällig`}.
            </HeroBanner>
          ) : wartenAufTeile.length > 0 ? (
            <HeroBanner
              icon={<IconClock size={18} />}
              action={{
                label: 'In Bearbeitung setzen',
                onClick: () => advanceStatus(auftraege.find(a => a.record_id === wartenAufTeile[0].record_id)!),
              }}
            >
              <b>{namen(wartenAufTeile.map(a => a.kundeName || a.fields.auftragsnummer || 'Auftrag'))}</b>
              {wartenAufTeile.length === 1 ? ' wartet auf Ersatzteile' : ` — ${wartenAufTeile.length} Aufträge warten auf Teile`}.
            </HeroBanner>
          ) : undefined
        }

        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktive Aufträge"
              value={auftraegeAktiv.length}
              icon={<IconClipboardList size={16} className="shrink-0" />}
              tone={auftraegeAktiv.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartenAufTeile.length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={wartenAufTeile.length > 0 ? 'destructive' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} className="shrink-0" />}
              tone={offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Kunden"
              value={kunden.length}
              icon={<IconUsers size={16} className="shrink-0" />}
            />
            <StatStripItem
              title="Fahrzeuge"
              value={fahrzeuge.length}
              icon={<IconCar size={16} className="shrink-0" />}
            />
          </StatStrip>
        }

        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={KANBAN_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => openCreateAuftrag({ status: column })}
          />
        }

        aside={
          <>
            <WorkList
              title="Dringende Aufträge"
              items={auftraegeAktiv
                .filter(a => ['offen', 'warten_auf_teile'].includes(lookupKey(a.fields.status) ?? ''))
                .slice(0, 8)
                .map(a => ({
                  id: a.record_id,
                  title: a.kundeName
                    ? `${a.kundeName}${a.fahrzeugName ? ` · ${a.fahrzeugName}` : ''}`
                    : (a.fields.auftragsnummer ?? 'Auftrag'),
                  secondLine: (
                    <>
                      <span className={
                        lookupKey(a.fields.status) === 'warten_auf_teile'
                          ? 'font-medium text-destructive'
                          : 'font-medium text-warning'
                      }>
                        {a.fields.status?.label ?? 'Offen'}
                      </span>
                      {a.fields.fertigstellungsdatum && (
                        <span className="text-muted-foreground">
                          {' · bis '}
                          {formatDate(a.fields.fertigstellungsdatum)}
                        </span>
                      )}
                    </>
                  ),
                  action: lookupKey(a.fields.status) !== 'abgeschlossen'
                    ? { label: '→ Weiter', onClick: () => advanceStatus(auftraege.find(x => x.record_id === a.record_id)!) }
                    : undefined,
                }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Keine dringenden Aufträge — alles läuft.',
                action: { label: 'Auftrag anlegen', onClick: () => openCreateAuftrag() },
              }}
            />

            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 8).map(r => {
                const auftrag = auftraegeMap.get(extractRecordId(r.fields.auftrag) ?? '');
                return {
                  id: r.record_id,
                  title: r.fields.rechnungsnummer
                    ? `Rechnung ${r.fields.rechnungsnummer}`
                    : (r.auftragName || 'Rechnung'),
                  secondLine: (
                    <>
                      <span className="font-medium text-warning">Offen</span>
                      {r.fields.betrag_brutto != null && (
                        <span className="text-muted-foreground">
                          {' · '}{formatCurrency(r.fields.betrag_brutto)}
                        </span>
                      )}
                      {r.fields.faelligkeitsdatum && (
                        <span className="text-muted-foreground">
                          {' · fällig '}{formatDate(r.fields.faelligkeitsdatum)}
                        </span>
                      )}
                    </>
                  ),
                  action: {
                    label: '✓ Bezahlt',
                    onClick: () => markRechnungBezahlt(rechnungen.find(x => x.record_id === r.record_id)!),
                  },
                };
              })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Alle Rechnungen beglichen — super!',
                action: {
                  label: 'Rechnung erstellen',
                  onClick: () => { setEditRechnungId(undefined); setRechnungDefaults(undefined); setRechnungDialogOpen(true); },
                },
              }}
            />
          </>
        }
      />

      {/* ─── Record Overlay Host ────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag' && overlayAuftrag) {
            return (
              <>
                <RecordHeader
                  title={overlayAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={overlayAuftrag.fields.status?.label}
                  badges={
                    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium
                      ${lookupKey(overlayAuftrag.fields.status) === 'abgeschlossen'
                        ? 'bg-success/10 text-success'
                        : lookupKey(overlayAuftrag.fields.status) === 'warten_auf_teile'
                          ? 'bg-destructive/10 text-destructive'
                          : 'bg-primary/10 text-primary'
                      }`}
                    >
                      {overlayAuftrag.fields.status?.label ?? 'Unbekannt'}
                    </span>
                  }
                />
                <AuftraegeDetails
                  record={overlayAuftrag}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setEditRechnungId(undefined);
                    setRechnungDefaults({ auftrag: overlayAuftrag.record_id });
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde' && overlayKunde) {
            return (
              <>
                <RecordHeader
                  title={`${overlayKunde.fields.vorname ?? ''} ${overlayKunde.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={overlayKunde.fields.ort}
                />
                <KundenDetails
                  record={overlayKunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setEditFahrzeugId(undefined);
                    setFahrzeugKundeId(overlayKunde.record_id);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openCreateAuftrag({ kunde: overlayKunde.record_id })}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug' && overlayFahrzeug) {
            const enr = enrichedFahrzeuge.find(f => f.record_id === overlayFahrzeug.record_id);
            return (
              <>
                <RecordHeader
                  title={overlayFahrzeug.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[overlayFahrzeug.fields.marke, overlayFahrzeug.fields.modell].filter(Boolean).join(' ')}
                />
                <FahrzeugeDetails
                  record={overlayFahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openCreateAuftrag({ fahrzeug: overlayFahrzeug.record_id })}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter' && overlayMitarb) {
            return (
              <>
                <RecordHeader
                  title={`${overlayMitarb.fields.vorname ?? ''} ${overlayMitarb.fields.nachname ?? ''}`.trim() || 'Mitarbeiter'}
                  subtitle={overlayMitarb.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={overlayMitarb}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openCreateAuftrag()}
                />
              </>
            );
          }
          if (top.type === 'rechnung' && overlayRechnung) {
            return (
              <>
                <RecordHeader
                  title={overlayRechnung.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={overlayRechnung.fields.zahlungsstatus?.label}
                />
                <RechnungenDetails
                  record={overlayRechnung}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag' && overlayAuftrag) {
            const cur = lookupKey(overlayAuftrag.fields.status);
            if (cur && !['abgeschlossen', 'storniert'].includes(cur)) {
              const nextIdx = ['offen', 'in_bearbeitung', 'abgeschlossen'].indexOf(cur);
              const nextKey = nextIdx >= 0 ? ['offen', 'in_bearbeitung', 'abgeschlossen'][nextIdx + 1] : undefined;
              const nextLabel = nextKey ? KANBAN_COLUMNS.find(c => c.key === nextKey)?.label : undefined;
              if (nextLabel) {
                return {
                  label: `→ ${nextLabel}`,
                  onClick: () => advanceStatus(overlayAuftrag),
                };
              }
            }
          }
          if (top.type === 'rechnung' && overlayRechnung) {
            const zs = lookupKey(overlayRechnung.fields.zahlungsstatus);
            if (zs !== 'bezahlt' && zs !== 'storniert') {
              return {
                label: '✓ Als bezahlt markieren',
                onClick: () => markRechnungBezahlt(overlayRechnung),
              };
            }
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag' && overlayAuftrag) openEditAuftrag(overlayAuftrag);
        }}
      />

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => setAuftragDialogOpen(false)}
        onSubmit={async fields => {
          if (editAuftragId) {
            await LivingAppsService.updateAuftraegeEntry(editAuftragId, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={auftragDefaults}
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
            await LivingAppsService.updateRechnungenEntry(editRechnungId, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={rechnungDefaults}
        recordId={editRechnungId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async fields => {
          if (editFahrzeugId) {
            await LivingAppsService.updateFahrzeugeEntry(editFahrzeugId, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugKundeId ? { kunde: fahrzeugKundeId } : undefined}
        recordId={editFahrzeugId}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />

      <KundenDialog
        open={kundeDialogOpen}
        onClose={() => setKundeDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createKundenEntry(fields);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />
    </>
  );
}
