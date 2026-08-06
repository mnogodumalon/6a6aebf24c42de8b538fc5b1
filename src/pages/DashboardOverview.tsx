import { useState, useMemo, useCallback } from 'react';
import { format } from 'date-fns';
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
import { KanbanWidget, type KanbanCard, type KanbanColumn, type KanbanTone } from '@/components/widgets/KanbanWidget';
// ChartWidget not used in this dashboard — status breakdown is in the kanban columns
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
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { KundenDialog, type KundenDialogDefaults } from '@/components/dialogs/KundenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertCircle,
  IconPlus,
  IconCircleCheck,
  IconCoin,
} from '@tabler/icons-react';

// ─── Overlay type union ───────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnung'; id: string };

// ─── Kanban columns from schema ───────────────────────────────────────────
const KANBAN_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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
    kunden, setKunden, fahrzeuge, setFahrzeuge, mitarbeiter, auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  // ─── Dialog state ─────────────────────────────────────────────────────
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | undefined>(undefined);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | undefined>(undefined);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>(undefined);
  const [editingFahrzeug, setEditingFahrzeug] = useState<Fahrzeuge | undefined>(undefined);

  const [kundeDialogOpen, setKundeDialogOpen] = useState(false);
  const [kundeDefaults, setKundeDefaults] = useState<KundenDialogDefaults | undefined>(undefined);
  const [editingKunde, setEditingKunde] = useState<Kunden | undefined>(undefined);

  // ─── Enriched data ────────────────────────────────────────────────────
  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );
  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );
  const enrichedFahrzeuge = useMemo(
    () => enrichFahrzeuge(fahrzeuge, { kundenMap }),
    [fahrzeuge, kundenMap]
  );

  // ─── Advance helper: status weiterschalten ────────────────────────────
  const advanceStatus = useCallback((auftrag: Auftraege | EnrichedAuftraege) => {
    const current = lookupKey(auftrag.fields.status) ?? 'offen';
    const steps = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
    const idx = steps.indexOf(current);
    const next = steps[idx + 1];
    if (!next) return;
    const label = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next;
    const prev = auftrag.fields.status;
    setAuftraege(prev2 =>
      prev2.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: { key: next, label } } }
          : a
      )
    );
    void LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: next }).catch(() => fetchAll());
    undoToast(`Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${label}`, () => {
      setAuftraege(prev2 =>
        prev2.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: prev } }
            : a
        )
      );
      void LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: lookupKey(prev) ?? current }).catch(() => fetchAll());
    });
  }, [setAuftraege, fetchAll]);

  const markRechnungBezahlt = useCallback((rechnung: Rechnungen | EnrichedRechnungen) => {
    const prev = rechnung.fields.zahlungsstatus;
    setRechnungen(prev2 =>
      prev2.map(r =>
        r.record_id === rechnung.record_id
          ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
          : r
      )
    );
    void LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' }).catch(() => fetchAll());
    undoToast(`Rechnung ${rechnung.fields.rechnungsnummer ?? ''} als bezahlt markiert`, () => {
      setRechnungen(prev2 =>
        prev2.map(r =>
          r.record_id === rechnung.record_id
            ? { ...r, fields: { ...r.fields, zahlungsstatus: prev } }
            : r
        )
      );
      void LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: lookupKey(prev) ?? 'offen' }).catch(() => fetchAll());
    });
  }, [setRechnungen, fetchAll]);

  // KanbanCards — must be above early returns (useMemo)
  const kanbanCards = useMemo(() => enrichedAuftraege.map((a): KanbanCard => {
    const status = lookupKey(a.fields.status) ?? 'offen';
    return {
      id: `auftrag:${a.record_id}`,
      column: status,
      title: a.fields.auftragsnummer ?? 'Ohne Nummer',
      subtitle: `${a.kundeName}${a.fahrzeugName ? ' · ' + a.fahrzeugName : ''}`,
      tone: toneForStatus(status),
    };
  }), [enrichedAuftraege]);

  // ─── All hooks ABOVE early returns ────────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Plain derivations (no hooks below) ───────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const offeneAuftraege = enrichedAuftraege.filter(a => {
    const s = lookupKey(a.fields.status);
    return s === 'offen' || s === 'in_bearbeitung' || s === 'warten_auf_teile';
  });

  const ueberfaelligeRechnungen = enrichedRechnungen.filter(r => {
    const s = lookupKey(r.fields.zahlungsstatus);
    if (s === 'bezahlt' || s === 'storniert') return false;
    if (!r.fields.faelligkeitsdatum) return false;
    return r.fields.faelligkeitsdatum < today;
  });

  const offeneRechnungen = enrichedRechnungen.filter(r => {
    const s = lookupKey(r.fields.zahlungsstatus);
    return s === 'offen' || s === 'teilweise_bezahlt' || s === 'ueberfaellig';
  });

  const heuteFaelligeAuftraege = enrichedAuftraege.filter(a => {
    const s = lookupKey(a.fields.status);
    if (s === 'abgeschlossen' || s === 'storniert') return false;
    return a.fields.fertigstellungsdatum === today;
  });

  // Umsatz offener Rechnungen
  const offenerUmsatz = offeneRechnungen.reduce((sum, r) => sum + (r.fields.betrag_brutto ?? r.fields.betrag_netto ?? 0), 0);

  // Context line
  const heutigeNamen = heuteFaelligeAuftraege.length > 0
    ? namen(heuteFaelligeAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''))
    : null;
  const contextLine = heutigeNamen
    ? `Heute fällig: ${heutigeNamen}.`
    : offeneAuftraege.length > 0
      ? `${offeneAuftraege.length} offene Aufträge in der Werkstatt.`
      : 'Keine offenen Aufträge – alles erledigt!';

  // Helper: find record by id from any entity map
  const findAuftrag = (id: string) => auftraege.find(a => a.record_id === id);
  const findKunde = (id: string) => kunden.find(k => k.record_id === id);
  const findFahrzeug = (id: string) => fahrzeuge.find(f => f.record_id === id);
  const findMitarbeiter = (id: string) => mitarbeiter.find(m => m.record_id === id);
  const findRechnung = (id: string) => rechnungen.find(r => r.record_id === id);

  return (
    <>
      <div className="mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold text-foreground">{gruss(clock)} Werkstatt</h1>
            <p className="text-muted-foreground mt-1">{contextLine}</p>
          </div>
          <button
            onClick={() => { setAuftragDefaults(undefined); setEditingAuftrag(undefined); setAuftragDialogOpen(true); }}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
          >
            <IconPlus size={16} className="shrink-0" />
            Neuer Auftrag
          </button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={ueberfaelligeRechnungen.length > 0 && (
          <HeroBanner
            icon={<IconAlertCircle size={18} />}
            action={{
              label: 'Als bezahlt markieren',
              onClick: () => markRechnungBezahlt(ueberfaelligeRechnungen[0]),
            }}
          >
            <b>{namen(ueberfaelligeRechnungen.map(r => r.fields.rechnungsnummer ?? ''))}</b>
            {' '}{ueberfaelligeRechnungen.length === 1 ? 'ist überfällig' : 'sind überfällig'}
            {' '}— fällig war {formatDate(ueberfaelligeRechnungen[0].fields.faelligkeitsdatum)}.
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={offeneAuftraege.filter(a => lookupKey(a.fields.status) === 'offen').length}
              icon={<IconPlus size={16} className="shrink-0" />}
            />
            <StatStripItem
              title="In Bearbeitung"
              value={offeneAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung').length}
              tone="primary"
            />
            <StatStripItem
              title="Warten auf Teile"
              value={offeneAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length}
              tone={offeneAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={formatCurrency(offenerUmsatz)}
              icon={<IconCoin size={16} className="shrink-0" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={KANBAN_COLUMNS}
            defaultCollapsed={['abgeschlossen', 'storniert']}
            onCardClick={card => {
              const id = card.id.split(':')[1] ?? '';
              overlay.replace({ type: 'auftrag', id });
            }}
            onCardMove={async (cardId, newColumn) => {
              const id = cardId.split(':')[1];
              if (!id) return;
              const label = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
              const prevAuftrag = auftraege.find(a => a.record_id === id);
              const prevStatus = prevAuftrag?.fields.status;
              setAuftraege(prev =>
                prev.map(a =>
                  a.record_id === id
                    ? { ...a, fields: { ...a.fields, status: { key: newColumn, label } } }
                    : a
                )
              );
              try {
                await LivingAppsService.updateAuftraegeEntry(id, { status: newColumn });
                undoToast(`Status → ${label}`, () => {
                  setAuftraege(prev =>
                    prev.map(a =>
                      a.record_id === id
                        ? { ...a, fields: { ...a.fields, status: prevStatus } }
                        : a
                    )
                  );
                  void LivingAppsService.updateAuftraegeEntry(id, { status: lookupKey(prevStatus) ?? 'offen' }).catch(() => fetchAll());
                });
              } catch {
                fetchAll();
              }
            }}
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
              title="Heute fällig & überfällig"
              items={[
                ...heuteFaelligeAuftraege,
                ...enrichedAuftraege.filter(a => {
                  const s = lookupKey(a.fields.status);
                  if (s === 'abgeschlossen' || s === 'storniert') return false;
                  return a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today;
                }),
              ]
                .filter((a, i, arr) => arr.findIndex(x => x.record_id === a.record_id) === i)
                .slice(0, 8)
                .map(a => ({
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? 'Ohne Nummer',
                  secondLine: (
                    <>
                      <span className={
                        a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today
                          ? 'font-medium text-destructive'
                          : 'font-medium text-warning'
                      }>
                        {a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today ? 'Überfällig' : 'Heute fällig'}
                      </span>
                      <span className="text-muted-foreground"> · {a.kundeName || '—'}</span>
                    </>
                  ),
                  action: {
                    label: '→ Weiterschalten',
                    onClick: () => advanceStatus(a),
                  },
                }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Keine Aufträge fällig — alles im Zeitplan.',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftragDefaults(undefined); setEditingAuftrag(undefined); setAuftragDialogOpen(true); } },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 6).map(r => ({
                id: r.record_id,
                title: r.fields.rechnungsnummer ?? 'Ohne Nummer',
                secondLine: (
                  <>
                    <span className={
                      lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'
                        ? 'font-medium text-destructive'
                        : 'font-medium text-warning'
                    }>
                      {r.fields.zahlungsstatus?.label ?? '—'}
                    </span>
                    <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto ?? r.fields.betrag_netto)}</span>
                  </>
                ),
                action: {
                  label: <span className="flex items-center gap-1"><IconCircleCheck size={14} className="shrink-0" />Bezahlt</span>,
                  onClick: () => markRechnungBezahlt(r),
                },
              }))}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Alle Rechnungen bezahlt — super!',
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungDefaults(undefined); setEditingRechnung(undefined); setRechnungDialogOpen(true); } },
              }}
            />
          </>
        }
      />

      {/* ─── Dialogs ─────────────────────────────────────────────────────── */}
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
        defaultValues={editingKunde ? editingKunde.fields : kundeDefaults}
        recordId={editingKunde?.record_id}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />

      {/* ─── Overlay host ─────────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const rec = findAuftrag(top.id);
            if (!rec) return null;
            const enriched = enrichedAuftraege.find(a => a.record_id === top.id) ?? rec;
            return (
              <>
                <RecordHeader
                  title={rec.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={`${(enriched as EnrichedAuftraege).kundeName ?? ''} · ${(enriched as EnrichedAuftraege).fahrzeugName ?? ''}`}
                  badges={<span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">{rec.fields.status?.label ?? '—'}</span>}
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
                    setEditingRechnung(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const rec = findKunde(top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={rec.fields.telefon ?? rec.fields.email}
                />
                <KundenDetails
                  record={rec}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: rec.record_id });
                    setEditingFahrzeug(undefined);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: rec.record_id });
                    setEditingAuftrag(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const rec = findFahrzeug(top.id);
            if (!rec) return null;
            const enriched = enrichedFahrzeuge.find(f => f.record_id === top.id) ?? rec;
            return (
              <>
                <RecordHeader
                  title={rec.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={`${rec.fields.marke ?? ''} ${rec.fields.modell ?? ''}`.trim() || (enriched as typeof enrichedFahrzeuge[0]).kundeName}
                />
                <FahrzeugeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: rec.record_id });
                    setEditingAuftrag(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const rec = findMitarbeiter(top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Mitarbeiter'}
                  subtitle={rec.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ mitarbeiter: [rec.record_id] });
                    setEditingAuftrag(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rec = findRechnung(top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={formatCurrency(rec.fields.betrag_brutto ?? rec.fields.betrag_netto)}
                  badges={<span className="text-xs font-medium px-2 py-0.5 rounded-full bg-secondary text-secondary-foreground">{rec.fields.zahlungsstatus?.label ?? '—'}</span>}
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
            const rec = findAuftrag(top.id);
            if (!rec) return null;
            const status = lookupKey(rec.fields.status) ?? 'offen';
            const steps = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const idx = steps.indexOf(status);
            const next = steps[idx + 1];
            if (!next) return null;
            const label = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next;
            return { label: `→ ${label}`, onClick: () => advanceStatus(rec) };
          }
          if (top.type === 'rechnung') {
            const rec = findRechnung(top.id);
            if (!rec) return null;
            const s = lookupKey(rec.fields.zahlungsstatus);
            if (s === 'bezahlt' || s === 'storniert') return null;
            return { label: 'Als bezahlt markieren', onClick: () => markRechnungBezahlt(rec) };
          }
          return null;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const rec = findAuftrag(top.id);
            if (!rec) return;
            setEditingAuftrag(rec);
            setAuftragDefaults(undefined);
            setAuftragDialogOpen(true);
          } else if (top.type === 'kunde') {
            const rec = findKunde(top.id);
            if (!rec) return;
            setEditingKunde(rec);
            setKundeDefaults(undefined);
            setKundeDialogOpen(true);
          } else if (top.type === 'fahrzeug') {
            const rec = findFahrzeug(top.id);
            if (!rec) return;
            setEditingFahrzeug(rec);
            setFahrzeugDefaults(undefined);
            setFahrzeugDialogOpen(true);
          } else if (top.type === 'rechnung') {
            const rec = findRechnung(top.id);
            if (!rec) return;
            setEditingRechnung(rec);
            setRechnungDefaults(undefined);
            setRechnungDialogOpen(true);
          }
        }}
      />
    </>
  );
}
