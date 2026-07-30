import { useState, useMemo, useCallback } from 'react';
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
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
  RecordAttachments,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { format, parseISO, isBefore, isToday } from 'date-fns';
import {
  IconAlertTriangle,
  IconClock,
  IconTools,
  IconCircleCheck,
  IconReceipt,
  IconPlus,
} from '@tabler/icons-react';

// ─── Overlay item types ────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string };

// ─── Kanban columns from schema ────────────────────────────────────────────
const COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  // ─── Dialog state ────────────────────────────────────────────────────────
  const [auftragDialog, setAuftragDialog] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | undefined>();

  const [rechnungDialog, setRechnungDialog] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | undefined>();

  // ─── Overlay stack ────────────────────────────────────────────────────────
  const overlay = useRecordOverlayStack<OverlayItem>();

  // ─── Derived data ─────────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      return s !== 'abgeschlossen' && s !== 'storniert';
    }),
    [enrichedAuftraege],
  );

  const ueberfaelligeAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      const fertig = a.fields.fertigstellungsdatum;
      if (!fertig || s === 'abgeschlossen' || s === 'storniert') return false;
      return fertig < today;
    }),
    [enrichedAuftraege, today],
  );

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const zs = lookupKey(r.fields.zahlungsstatus);
      const faellig = r.fields.faelligkeitsdatum;
      if (!faellig || zs === 'bezahlt' || zs === 'storniert') return false;
      return faellig < today;
    }),
    [enrichedRechnungen, today],
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const zs = lookupKey(r.fields.zahlungsstatus);
      return zs === 'offen' || zs === 'teilweise_bezahlt' || zs === 'ueberfaellig';
    }),
    [enrichedRechnungen],
  );

  // ─── Status-Advance helper (shared across board + overlay footer + worklist) ─
  const advanceStatus = useCallback(async (auftrag: EnrichedAuftraege) => {
    const statusMap: Record<string, string> = {
      offen: 'in_bearbeitung',
      in_bearbeitung: 'abgeschlossen',
      warten_auf_teile: 'in_bearbeitung',
    };
    const currentKey = lookupKey(auftrag.fields.status) ?? 'offen';
    const nextKey = statusMap[currentKey];
    if (!nextKey) return;

    const snapBefore = { ...auftrag.fields };
    setAuftraege(prev =>
      prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextKey } } }
          : a,
      ),
    );
    const labelMap: Record<string, string> = {
      in_bearbeitung: 'In Bearbeitung',
      abgeschlossen: 'Abgeschlossen',
    };
    undoToast(`Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${labelMap[nextKey] ?? nextKey}`, async () => {
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, ...snapBefore } }
            : a,
        ),
      );
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: currentKey }).catch(fetchAll);
    });
    await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey }).catch(fetchAll);
  }, [setAuftraege, fetchAll]);

  // ─── Kanban cards ─────────────────────────────────────────────────────────
  const kanbanCards = useMemo<KanbanCard[]>(
    () =>
      enrichedAuftraege.map(a => {
        const status = lookupKey(a.fields.status) ?? COLUMNS[0]?.key ?? '';
        const kunde = a.kundeName || a.fields.auftragsnummer || 'Ohne Kunde';
        const fzg = a.fahrzeugName;
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: kunde,
          subtitle: fzg ? `${fzg} · ${a.fields.auftragsnummer ?? ''}` : (a.fields.auftragsnummer ?? ''),
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege],
  );

  // ─── Kanban move ──────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const a = auftraege.find(x => x.record_id === rid);
    if (!a) return;

    const oldKey = lookupKey(a.fields.status) ?? '';
    setAuftraege(prev =>
      prev.map(x =>
        x.record_id === rid
          ? { ...x, fields: { ...x.fields, status: { key: newColumn, label: newColumn } } }
          : x,
      ),
    );
    const col = COLUMNS.find(c => c.key === newColumn);
    undoToast(`${a.fields.auftragsnummer ?? 'Auftrag'} → ${col?.label ?? newColumn}`, async () => {
      setAuftraege(prev =>
        prev.map(x =>
          x.record_id === rid
            ? { ...x, fields: { ...x.fields, status: { key: oldKey, label: oldKey } } }
            : x,
        ),
      );
      await LivingAppsService.updateAuftraegeEntry(rid, { status: oldKey }).catch(fetchAll);
    });
    await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn }).catch(fetchAll);
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Context greeting line ────────────────────────────────────────────────
  const contextLine = useMemo(() => {
    const parts: string[] = [];
    if (ueberfaelligeAuftraege.length > 0) {
      parts.push(`${ueberfaelligeAuftraege.length} Auftrag${ueberfaelligeAuftraege.length > 1 ? 'räge' : ''} überfällig`);
    }
    if (aktiveAuftraege.length > 0) {
      parts.push(`${aktiveAuftraege.length} aktiv${aktiveAuftraege.length > 1 ? 'e' : 'er'} Auftrag${aktiveAuftraege.length > 1 ? 'räge' : ''}`);
    }
    if (ueberfaelligeRechnungen.length > 0) {
      parts.push(`${ueberfaelligeRechnungen.length} Rechnung${ueberfaelligeRechnungen.length > 1 ? 'en' : ''} überfällig`);
    }
    if (parts.length === 0) return 'Alles im Griff — keine offenen Aufgaben.';
    return parts.join(' · ');
  }, [ueberfaelligeAuftraege, aktiveAuftraege, ueberfaelligeRechnungen]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Hero (urgent invoices) ───────────────────────────────────────────────
  const firstUeberfaelligRechnung = ueberfaelligeRechnungen[0];
  const heroRechnung = firstUeberfaelligRechnung;

  // Find auftrag for first overdue Auftraege (hero)
  const firstUeberfaelligAuftrag = ueberfaelligeAuftraege[0];

  return (
    <>
      {/* ─── Page Header ──────────────────────────────────────────────────── */}
      <div className="mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-foreground tracking-tight">
              {gruss(clock)} Werkstatt
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">{contextLine}</p>
          </div>
          <button
            onClick={() => { setAuftragDefaults(undefined); setEditingAuftrag(undefined); setAuftragDialog(true); }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
          >
            <IconPlus size={16} className="shrink-0" />
            Neuer Auftrag
          </button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          firstUeberfaelligAuftrag ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Als fertig markieren',
                onClick: () => advanceStatus(firstUeberfaelligAuftrag),
              }}
            >
              <b>{namen(ueberfaelligeAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''))}</b>
              {ueberfaelligeAuftraege.length === 1
                ? ` — Fertigstellung war ${formatDate(firstUeberfaelligAuftrag.fields.fertigstellungsdatum)}.`
                : ` — ${ueberfaelligeAuftraege.length} Aufträge überfällig.`}
            </HeroBanner>
          ) : heroRechnung ? (
            <HeroBanner
              icon={<IconReceipt size={18} />}
              action={{
                label: 'Rechnung öffnen',
                onClick: () => overlay.replace({ type: 'rechnung', id: heroRechnung.record_id }),
              }}
            >
              <b>{namen(ueberfaelligeRechnungen.map(r => r.fields.rechnungsnummer || ''))}</b>
              {ueberfaelligeRechnungen.length === 1
                ? ` fällig seit ${formatDate(heroRechnung.fields.faelligkeitsdatum)} — noch offen.`
                : ` — ${ueberfaelligeRechnungen.length} Rechnungen überfällig.`}
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktive Aufträge"
              value={aktiveAuftraege.length}
              icon={<IconTools size={16} className="shrink-0" />}
              tone="default"
            />
            <StatStripItem
              title="Überfällig"
              value={ueberfaelligeAuftraege.length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={ueberfaelligeAuftraege.length > 0 ? 'destructive' : 'default'}
            />
            <StatStripItem
              title="Abgeschlossen"
              value={auftraege.filter(a => lookupKey(a.fields.status) === 'abgeschlossen').length}
              icon={<IconCircleCheck size={16} className="shrink-0" />}
              tone="success"
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} className="shrink-0" />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'warning' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            columns={COLUMNS}
            cards={kanbanCards}
            defaultCollapsed={['storniert', 'abgeschlossen']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditingAuftrag(undefined);
              setAuftragDialog(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Fällig & überfällig"
              items={ueberfaelligeAuftraege.slice(0, 8).map(a => {
                const statusKey = lookupKey(a.fields.status) ?? '';
                const canAdvance = statusKey === 'offen' || statusKey === 'in_bearbeitung' || statusKey === 'warten_auf_teile';
                return {
                  id: a.record_id,
                  title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
                  secondLine: (
                    <>
                      <span className="font-medium text-destructive">{a.fields.fertigstellungsdatum ? `Fällig: ${formatDate(a.fields.fertigstellungsdatum)}` : 'Kein Datum'}</span>
                      {a.fahrzeugName ? <span className="text-muted-foreground"> · {a.fahrzeugName}</span> : null}
                    </>
                  ),
                  action: canAdvance
                    ? { label: '→ Weiter', onClick: () => advanceStatus(a) }
                    : undefined,
                };
              })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alle Aufträge im Zeitplan',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftragDefaults(undefined); setAuftragDialog(true); } },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 8).map(r => {
                const isUeberfaellig = lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig';
                return {
                  id: r.record_id,
                  title: r.fields.rechnungsnummer ?? 'Rechnung',
                  secondLine: (
                    <>
                      <span className={isUeberfaellig ? 'font-medium text-destructive' : 'text-muted-foreground'}>
                        {r.fields.zahlungsstatus?.label ?? '—'}
                      </span>
                      {r.fields.betrag_brutto != null
                        ? <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                        : null}
                    </>
                  ),
                  action: {
                    label: 'Anzeigen',
                    onClick: () => overlay.replace({ type: 'rechnung', id: r.record_id }),
                  },
                };
              })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Keine offenen Rechnungen',
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungDefaults(undefined); setRechnungDialog(true); } },
              }}
            />
          </>
        }
      />

      {/* ─── Overlay stack ─────────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return null;
            const statusKey = lookupKey(a.fields.status) ?? '';
            const canAdvance = statusKey === 'offen' || statusKey === 'in_bearbeitung' || statusKey === 'warten_auf_teile';
            const enrichedA = enrichedAuftraege.find(x => x.record_id === top.id) ?? { ...a, kundeName: '', fahrzeugName: '', mitarbeiterName: '' };
            return (
              <>
                <RecordHeader
                  title={enrichedA.kundeName || a.fields.auftragsnummer || 'Auftrag'}
                  subtitle={`${a.fields.status?.label ?? ''} · ${a.fields.auftragsnummer ?? ''}`}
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
                    setRechnungDialog(true);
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
                  title={`${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim() || f.fields.kennzeichen || 'Fahrzeug'}
                  subtitle={f.fields.kennzeichen}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: f.record_id });
                    setAuftragDialog(true);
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
                  title={`${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={k.fields.telefon}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setAuftragDefaults({ kunde: k.record_id });
                    setAuftragDialog(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: k.record_id });
                    setAuftragDialog(true);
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
                    setAuftragDefaults(undefined);
                    setAuftragDialog(true);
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
            const statusKey = lookupKey(a.fields.status) ?? '';
            const nextMap: Record<string, string> = {
              offen: 'In Bearbeitung starten',
              in_bearbeitung: 'Als fertig markieren',
              warten_auf_teile: 'Weiter bearbeiten',
            };
            const label = nextMap[statusKey];
            if (!label) return undefined;
            const enrichedA = enrichedAuftraege.find(x => x.record_id === top.id) ?? { ...a, kundeName: '', fahrzeugName: '', mitarbeiterName: '' };
            return { label, onClick: () => advanceStatus(enrichedA) };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (a) { setEditingAuftrag(a); setAuftragDefaults(a.fields as AuftraegeDialogDefaults); setAuftragDialog(true); }
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(x => x.record_id === top.id);
            if (r) { setEditingRechnung(r); setRechnungDefaults(r.fields as RechnungenDialogDefaults); setRechnungDialog(true); }
          }
        }}
      />

      {/* ─── Dialogs ───────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialog}
        onClose={() => { setAuftragDialog(false); setEditingAuftrag(undefined); setAuftragDefaults(undefined); }}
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
        open={rechnungDialog}
        onClose={() => { setRechnungDialog(false); setEditingRechnung(undefined); setRechnungDefaults(undefined); }}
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
    </>
  );
}
