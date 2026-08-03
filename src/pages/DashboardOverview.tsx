import { useMemo, useState, useCallback } from 'react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedFahrzeuge, EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import {
  KanbanWidget,
  type KanbanCard,
  type KanbanColumn,
  type KanbanTone,
} from '@/components/widgets/KanbanWidget';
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
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertCircle,
  IconPlus,
  IconCar,
  IconClipboardList,
  IconUsers,
  IconReceipt,
  IconCheck,
} from '@tabler/icons-react';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import type { FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';

// ─── Overlay item type ───────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnung'; id: string };

// ─── Kanban columns from schema ──────────────────────────────────────────────
const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
}));

function toneForStatus(status: string | undefined): KanbanTone {
  if (status === 'abgeschlossen') return 'success';
  if (status === 'in_bearbeitung') return 'primary';
  if (status === 'storniert') return 'default';
  if (status === 'warten_auf_teile') return 'warning';
  return 'warning'; // offen
}

export default function DashboardOverview() {
  const {
    kunden, setKunden,
    fahrzeuge, setFahrzeuge,
    mitarbeiter,
    auftraege, setAuftraege,
    rechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  const overlay = useRecordOverlayStack<OverlayItem>();

  // ─── Dialog state ────────────────────────────────────────────────────────
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [auftragEditId, setAuftragEditId] = useState<string | undefined>();

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>();
  const [fahrzeugEditId, setFahrzeugEditId] = useState<string | undefined>();

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [rechnungEditId, setRechnungEditId] = useState<string | undefined>();

  // ─── Kanban cards ────────────────────────────────────────────────────────
  const cards = useMemo<KanbanCard[]>(
    () =>
      enrichedAuftraege
        .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
        .map(a => {
          const status = lookupKey(a.fields.status) ?? COLUMNS[0]?.key ?? '';
          return {
            id: `auftrag:${a.record_id}`,
            column: status,
            title: a.fields.auftragsnummer ?? 'Ohne Nummer',
            subtitle: [a.kundeName, a.fahrzeugName].filter(Boolean).join(' · ') || undefined,
            tone: toneForStatus(status),
          };
        }),
    [enrichedAuftraege],
  );

  // ─── Status advance helper ───────────────────────────────────────────────
  const STATUS_ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
  const nextStatus = useCallback((a: Auftraege): string | null => {
    const cur = lookupKey(a.fields.status) ?? 'offen';
    const idx = STATUS_ORDER.indexOf(cur);
    return idx >= 0 && idx < STATUS_ORDER.length - 1 ? STATUS_ORDER[idx + 1] : null;
  }, []);

  const advanceStatus = useCallback(async (a: Auftraege) => {
    const next = nextStatus(a);
    if (!next) return;
    const prev = a.fields.status;
    const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next;
    const snapshot = auftraege.map(r =>
      r.record_id === a.record_id ? { ...r, fields: { ...r.fields, status: prev } } : r
    );
    setAuftraege(prev2 =>
      prev2.map(r =>
        r.record_id === a.record_id
          ? { ...r, fields: { ...r.fields, status: { key: next, label: nextLabel } } }
          : r
      )
    );
    undoToast(`Status auf „${nextLabel}" gesetzt`, () => {
      setAuftraege(snapshot);
      void LivingAppsService.updateAuftraegeEntry(a.record_id, { status: prev ? (typeof prev === 'object' ? prev.key : prev) : 'offen' }).catch(() => fetchAll());
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: next });
    } catch {
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll, nextStatus]);

  // ─── Kanban move ─────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
    const snapshot = auftraege.slice();
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === rid
          ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
          : a
      )
    );
    undoToast(`Auftrag nach „${newLabel}" verschoben`);
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      setAuftraege(snapshot);
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Derived values ──────────────────────────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  const today = format(clock, 'yyyy-MM-dd');

  const offeneAuftraege = auftraege.filter(a => lookupKey(a.fields.status) === 'offen');
  const inArbeit = auftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung');
  const wartenAufTeile = auftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile');
  const ueberfaelligeRechnungen = rechnungen.filter(
    r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' || (
      lookupKey(r.fields.zahlungsstatus) === 'offen' &&
      r.fields.faelligkeitsdatum &&
      r.fields.faelligkeitsdatum < today
    )
  );

  // context line
  const ersteOffeneKunden = offeneAuftraege
    .slice(0, 3)
    .map(a => enrichedAuftraege.find(e => e.record_id === a.record_id)?.kundeName ?? '')
    .filter(Boolean);

  const contextLine = offeneAuftraege.length > 0
    ? `${inArbeit.length > 0 ? `${inArbeit.length} ${inArbeit.length === 1 ? 'Auftrag' : 'Aufträge'} in Bearbeitung` : 'Keine Aufträge in Bearbeitung'} — ${offeneAuftraege.length} offen${ersteOffeneKunden.length > 0 ? ` (${namen(ersteOffeneKunden)})` : ''}.`
    : auftraege.length === 0
    ? 'Noch keine Aufträge — leg den ersten an.'
    : 'Alle Aufträge erledigt — gut gemacht!';

  // Hero: überfällige Rechnungen
  const firstUeberfaellig = ueberfaelligeRechnungen[0];

  // WorkList: Aufträge die heute fällig oder überfällig sind
  const dringendeAuftraege = enrichedAuftraege
    .filter(a => {
      const status = lookupKey(a.fields.status);
      if (status === 'abgeschlossen' || status === 'storniert') return false;
      const fd = a.fields.fertigstellungsdatum;
      return fd && fd <= today;
    })
    .sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? ''));

  // WorkList: Aufträge "Warten auf Teile"
  const warteAuftraege = enrichedAuftraege.filter(
    a => lookupKey(a.fields.status) === 'warten_auf_teile'
  );

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">
            {gruss(clock)}
          </h1>
          <p className="mt-1 text-muted-foreground text-sm">{contextLine}</p>
        </div>
        <button
          onClick={() => { setAuftragDefaults(undefined); setAuftragEditId(undefined); setAuftragDialogOpen(true); }}
          className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow hover:bg-primary/90 transition-colors shrink-0"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaelligeRechnungen.length > 0 && firstUeberfaellig ? (
            <HeroBanner
              icon={<IconAlertCircle size={18} />}
              action={{
                label: 'Rechnung öffnen',
                onClick: () => overlay.replace({ type: 'rechnung', id: firstUeberfaellig.record_id }),
              }}
            >
              <b>{ueberfaelligeRechnungen.length === 1 ? '1 Rechnung' : `${ueberfaelligeRechnungen.length} Rechnungen`} überfällig</b>
              {' — '}
              {firstUeberfaellig.fields.rechnungsnummer} über{' '}
              {formatCurrency(firstUeberfaellig.fields.betrag_brutto ?? firstUeberfaellig.fields.betrag_netto)}
              {firstUeberfaellig.fields.faelligkeitsdatum ? `, fällig seit ${formatDate(firstUeberfaellig.fields.faelligkeitsdatum)}` : ''}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.length}
              icon={<IconClipboardList size={16} />}
              tone={offeneAuftraege.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="In Bearbeitung"
              value={inArbeit.length}
              icon={<IconCheck size={16} />}
              tone={inArbeit.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartenAufTeile.length}
              icon={<IconCar size={16} />}
              tone={wartenAufTeile.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Kunden"
              value={kunden.length}
              icon={<IconUsers size={16} />}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={rechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen').length}
              icon={<IconReceipt size={16} />}
              tone={rechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen').length > 0 ? 'warning' : 'default'}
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
              setAuftragEditId(undefined);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig & überfällig"
              items={dringendeAuftraege.map(a => {
                const next = nextStatus(a);
                const nextLabel = next ? LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next : null;
                const istUeberfaellig = a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today;
                return {
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? 'Ohne Nummer',
                  secondLine: (
                    <>
                      <span className={`font-medium ${istUeberfaellig ? 'text-destructive' : 'text-warning-foreground'}`}>
                        {istUeberfaellig ? 'Überfällig' : 'Heute fällig'}
                      </span>
                      {a.kundeName ? <span className="text-muted-foreground"> · {a.kundeName}</span> : null}
                      {a.fahrzeugName ? <span className="text-muted-foreground"> · {a.fahrzeugName}</span> : null}
                    </>
                  ),
                  action: next && nextLabel ? {
                    label: `→ ${nextLabel}`,
                    onClick: () => advanceStatus(a),
                  } : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Nichts überfällig — alle Termine im Plan',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftragDefaults(undefined); setAuftragEditId(undefined); setAuftragDialogOpen(true); } },
              }}
            />
            <WorkList
              title="Warten auf Teile"
              items={warteAuftraege.map(a => ({
                id: a.record_id,
                title: a.fields.auftragsnummer ?? 'Ohne Nummer',
                secondLine: (
                  <>
                    <span className="font-medium text-warning-foreground">Wartet auf Teile</span>
                    {a.kundeName ? <span className="text-muted-foreground"> · {a.kundeName}</span> : null}
                    {a.fields.fertigstellungsdatum
                      ? <span className="text-muted-foreground"> · bis {formatDate(a.fields.fertigstellungsdatum)}</span>
                      : null}
                  </>
                ),
                action: {
                  label: '→ In Bearbeitung',
                  onClick: () => advanceStatus(a),
                },
              }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Kein Auftrag wartet auf Teile',
              }}
            />
          </>
        }
      />

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => setAuftragDialogOpen(false)}
        onSubmit={async fields => {
          if (auftragEditId) {
            await LivingAppsService.updateAuftraegeEntry(auftragEditId, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={auftragDefaults}
        recordId={auftragEditId}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => setFahrzeugDialogOpen(false)}
        onSubmit={async fields => {
          if (fahrzeugEditId) {
            await LivingAppsService.updateFahrzeugeEntry(fahrzeugEditId, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugDefaults}
        recordId={fahrzeugEditId}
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

      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => setRechnungDialogOpen(false)}
        onSubmit={async fields => {
          if (rechnungEditId) {
            await LivingAppsService.updateRechnungenEntry(rechnungEditId, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={rechnungDefaults}
        recordId={rechnungEditId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      {/* ─── Overlay host ────────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(r => r.record_id === top.id);
            if (!a) return null;
            const next = nextStatus(a);
            const nextLabel = next ? LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next : null;
            return (
              <>
                <RecordHeader
                  title={a.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={a.fields.status?.label}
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
                    setRechnungEditId(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = fahrzeuge.find(r => r.record_id === top.id);
            if (!f) return null;
            return (
              <>
                <RecordHeader
                  title={[f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · ')}
                  subtitle={f.fields.baujahr ? `Bj. ${f.fields.baujahr}` : undefined}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: f.record_id });
                    setAuftragEditId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const k = kunden.find(r => r.record_id === top.id);
            if (!k) return null;
            return (
              <>
                <RecordHeader
                  title={[k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={[k.fields.telefon, k.fields.email].filter(Boolean).join(' · ') || undefined}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: k.record_id });
                    setFahrzeugEditId(undefined);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: k.record_id });
                    setAuftragEditId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const m = mitarbeiter.find(r => r.record_id === top.id);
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
                    setAuftragDefaults({ mitarbeiter: [m.record_id] });
                    setAuftragEditId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(rec => rec.record_id === top.id);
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
          return null;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(r => r.record_id === top.id);
            if (a) {
              setAuftragDefaults(a.fields as AuftraegeDialogDefaults);
              setAuftragEditId(a.record_id);
              setAuftragDialogOpen(true);
            }
          } else if (top.type === 'fahrzeug') {
            const f = fahrzeuge.find(r => r.record_id === top.id);
            if (f) {
              setFahrzeugDefaults(f.fields as FahrzeugeDialogDefaults);
              setFahrzeugEditId(f.record_id);
              setFahrzeugDialogOpen(true);
            }
          } else if (top.type === 'rechnung') {
            const r = rechnungen.find(rec => rec.record_id === top.id);
            if (r) {
              setRechnungDefaults(r.fields as RechnungenDialogDefaults);
              setRechnungEditId(r.record_id);
              setRechnungDialogOpen(true);
            }
          }
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(r => r.record_id === top.id);
            if (!a) return undefined;
            const next = nextStatus(a);
            if (!next) return undefined;
            const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next;
            return {
              label: `→ ${nextLabel}`,
              onClick: () => advanceStatus(a),
            };
          }
          return undefined;
        }}
      />
    </>
  );
}
