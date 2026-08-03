import { useState, useMemo, useCallback } from 'react';
import { format, isAfter, isBefore, startOfDay } from 'date-fns';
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
import {
  KanbanWidget,
  type KanbanCard,
  type KanbanColumn,
  type KanbanTone,
} from '@/components/widgets/KanbanWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { IconAlertCircle, IconClipboardList, IconReceipt, IconPlus, IconUsers } from '@tabler/icons-react';

// ─── Column config from schema ──────────────────────────────────────────────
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

// ─── Overlay item union ──────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'mitarbeiter'; id: string };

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

  // Dialog state
  const [auftraegeDialogOpen, setAuftraegeDialogOpen] = useState(false);
  const [auftraegeDefaults, setAuftraegeDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editingAuftragId, setEditingAuftragId] = useState<string | undefined>(undefined);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editingRechnungId, setEditingRechnungId] = useState<string | undefined>(undefined);

  const [kundenDialogOpen, setKundenDialogOpen] = useState(false);
  const [fahrzeugeDialogOpen, setFahrzeugeDialogOpen] = useState(false);
  const [fahrzeugePresetKundeId, setFahrzeugePresetKundeId] = useState<string | undefined>(undefined);

  // ─── Derived data ────────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      return s !== 'abgeschlossen' && s !== 'storniert';
    }),
    [enrichedAuftraege],
  );

  const wartendAufteile = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile'),
    [enrichedAuftraege],
  );

  // Überfällige = offen/in_bearbeitung mit fertigstellungsdatum < heute
  const ueberfaellig = useMemo(
    () => enrichedAuftraege.filter(a => {
      const s = lookupKey(a.fields.status);
      if (s === 'abgeschlossen' || s === 'storniert') return false;
      if (!a.fields.fertigstellungsdatum) return false;
      return isBefore(new Date(a.fields.fertigstellungsdatum), startOfDay(clock));
    }),
    [enrichedAuftraege, clock],
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const s = lookupKey(r.fields.zahlungsstatus);
      return s === 'offen' || s === 'ueberfaellig' || s === 'teilweise_bezahlt';
    }),
    [enrichedRechnungen],
  );

  const cards = useMemo<KanbanCard[]>(
    () =>
      enrichedAuftraege.map(a => {
        const status = lookupKey(a.fields.status) ?? COLUMNS[0]?.key ?? '';
        const kundeName = a.kundeName || a.fahrzeugName || a.fields.auftragsnummer || 'Ohne Angabe';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: kundeName,
          subtitle: a.fields.fertigstellungsdatum
            ? `Fällig: ${formatDate(a.fields.fertigstellungsdatum)}`
            : a.fahrzeugName || undefined,
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege],
  );

  // ─── Advance status helper ───────────────────────────────────────────────
  const advanceStatus = useCallback(
    async (auftrag: EnrichedAuftraege) => {
      const statusMap: Record<string, string> = {
        offen: 'in_bearbeitung',
        in_bearbeitung: 'abgeschlossen',
        warten_auf_teile: 'in_bearbeitung',
      };
      const cur = lookupKey(auftrag.fields.status) ?? '';
      const next = statusMap[cur];
      if (!next) return;
      const nextLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === next)?.label ?? next;
      const snapshot = auftraege;
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === auftrag.record_id
            ? { ...a, fields: { ...a.fields, status: { key: next, label: nextLabel } } }
            : a,
        ),
      );
      undoToast(`Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${nextLabel}`, async () => {
        setAuftraege(snapshot);
        try { await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: cur }); }
        catch { fetchAll(); }
      });
      try {
        await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: next });
      } catch {
        fetchAll();
      }
    },
    [auftraege, setAuftraege, fetchAll],
  );

  // ─── Card move ───────────────────────────────────────────────────────────
  const moveCard = useCallback(
    async (cardId: string, newColumn: string) => {
      const rid = cardId.split(':')[1];
      if (!rid) return;
      const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
      const snapshot = auftraege;
      setAuftraege(prev =>
        prev.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
            : a,
        ),
      );
      undoToast(`Status → ${newLabel}`, async () => {
        setAuftraege(snapshot);
        const auftrag = snapshot.find(a => a.record_id === rid);
        if (auftrag) {
          const oldStatus = lookupKey(auftrag.fields.status) ?? '';
          try { await LivingAppsService.updateAuftraegeEntry(rid, { status: oldStatus }); }
          catch { fetchAll(); }
        }
      });
      try {
        await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
      } catch {
        fetchAll();
      }
    },
    [auftraege, setAuftraege, fetchAll],
  );

  // Context line
  const naechsterFaellig = ueberfaellig.length > 0
    ? ueberfaellig[0].kundeName || ueberfaellig[0].fields.auftragsnummer || ''
    : aktiveAuftraege[0]?.kundeName || '';

  const contextLine = ueberfaellig.length > 0
    ? `${namen(ueberfaellig.map(a => a.kundeName))} ${ueberfaellig.length === 1 ? 'hat' : 'haben'} überfällige Aufträge — sofort handeln.`
    : aktiveAuftraege.length > 0
    ? `${aktiveAuftraege.length} aktive Aufträge — nächster Kunde: ${namen([naechsterFaellig])}.`
    : 'Alle Aufträge sind erledigt. Super Arbeit heute!';

  // ─── Every hook is above the early-returns ──────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Resolve for overlay ─────────────────────────────────────────────────
  function resolveAuftrag(id: string) {
    return auftraege.find(a => a.record_id === id);
  }
  function resolveKunde(id: string) {
    return kunden.find(k => k.record_id === id);
  }
  function resolveFahrzeug(id: string) {
    return fahrzeuge.find(f => f.record_id === id);
  }
  function resolveRechnung(id: string) {
    return rechnungen.find(r => r.record_id === id);
  }
  function resolveMitarbeiter(id: string) {
    return mitarbeiter.find(m => m.record_id === id);
  }

  // ─── Open helpers ────────────────────────────────────────────────────────
  function openAuftragCreate(defaults?: AuftraegeDialogDefaults) {
    setAuftraegeDefaults(defaults);
    setEditingAuftragId(undefined);
    setAuftraegeDialogOpen(true);
  }

  function openAuftragEdit(auftrag: Auftraege) {
    setAuftraegeDefaults({ status: lookupKey(auftrag.fields.status) ?? undefined });
    setEditingAuftragId(auftrag.record_id);
    setAuftraegeDialogOpen(true);
  }

  function openRechnungCreate(defaults?: RechnungenDialogDefaults) {
    setRechnungDefaults(defaults);
    setEditingRechnungId(undefined);
    setRechnungDialogOpen(true);
  }

  function openRechnungEdit(rechnung: Rechnungen) {
    setRechnungDefaults(undefined);
    setEditingRechnungId(rechnung.record_id);
    setRechnungDialogOpen(true);
  }

  const firstUeberfaellig = ueberfaellig[0];

  return (
    <>
      {/* ─── Page header ─────────────────────────────────────────────── */}
      <div className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="text-muted-foreground mt-1">{contextLine}</p>
        </div>
        <button
          onClick={() => openAuftragCreate()}
          className="flex shrink-0 items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
        >
          <IconPlus size={16} className="shrink-0" />
          <span className="hidden sm:inline">Neuer Auftrag</span>
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaellig.length > 0 && firstUeberfaellig ? (
            <HeroBanner
              icon={<IconAlertCircle size={18} />}
              action={{
                label: `${lookupKey(firstUeberfaellig.fields.status) === 'warten_auf_teile' ? 'In Bearbeitung setzen' : 'Abschließen'}`,
                onClick: () => void advanceStatus(firstUeberfaellig as EnrichedAuftraege),
              }}
            >
              <b>{namen(ueberfaellig.map(a => a.kundeName))}</b>
              {' '}— {ueberfaellig.length === 1 ? 'Auftrag' : 'Aufträge'} überfällig
              {firstUeberfaellig.fields.fertigstellungsdatum
                ? ` (fällig ${formatDate(firstUeberfaellig.fields.fertigstellungsdatum)})`
                : ''}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktiv"
              value={aktiveAuftraege.length}
              icon={<IconClipboardList size={16} />}
              tone={aktiveAuftraege.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartendAufteile.length}
              icon={<IconClipboardList size={16} />}
              tone={wartendAufteile.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} />}
              tone={offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Mitarbeiter"
              value={mitarbeiter.length}
              icon={<IconUsers size={16} />}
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
            onAddCard={column => openAuftragCreate({ status: column })}
          />
        }
        aside={
          <>
            <WorkList
              title="Überfällig & offen"
              items={[
                ...ueberfaellig.map(a => ({
                  id: a.record_id,
                  title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
                  secondLine: (
                    <>
                      <span className="font-medium text-destructive">Überfällig</span>
                      {a.fields.fertigstellungsdatum && (
                        <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
                      )}
                    </>
                  ),
                  action: {
                    label: lookupKey(a.fields.status) === 'warten_auf_teile' ? '▶ Bearbeiten' : '✓ Abschließen',
                    onClick: () => void advanceStatus(a as EnrichedAuftraege),
                  },
                })),
                ...wartendAufteile
                  .filter(a => !ueberfaellig.find(u => u.record_id === a.record_id))
                  .map(a => ({
                    id: a.record_id,
                    title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
                    secondLine: (
                      <>
                        <span className="font-medium text-warning">Warten auf Teile</span>
                        {a.fahrzeugName && (
                          <span className="text-muted-foreground"> · {a.fahrzeugName}</span>
                        )}
                      </>
                    ),
                    action: {
                      label: '▶ Weiterführen',
                      onClick: () => void advanceStatus(a as EnrichedAuftraege),
                    },
                  })),
              ]}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              max={6}
              empty={{
                text: aktiveAuftraege.length > 0
                  ? `Nächster Auftrag: ${aktiveAuftraege[0].kundeName || aktiveAuftraege[0].fields.auftragsnummer || '—'}`
                  : 'Alles erledigt — toll!',
                action: { label: 'Neuer Auftrag', onClick: () => openAuftragCreate() },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 6).map(r => {
                const auftrag = auftraegeMap.get(extractRecordId(r.fields.auftrag) ?? '');
                const kundeId = auftrag ? extractRecordId(auftrag.fields.kunde) : null;
                const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
                const name = kunde
                  ? `${kunde.fields.vorname ?? ''} ${kunde.fields.nachname ?? ''}`.trim()
                  : r.auftragName || r.fields.rechnungsnummer || 'Rechnung';
                const statusKey = lookupKey(r.fields.zahlungsstatus);
                const isueberfaellig = statusKey === 'ueberfaellig';
                return {
                  id: r.record_id,
                  title: name || r.fields.rechnungsnummer || 'Rechnung',
                  secondLine: (
                    <>
                      <span className={isueberfaellig ? 'font-medium text-destructive' : 'font-medium text-warning'}>
                        {r.fields.zahlungsstatus?.label ?? 'Offen'}
                      </span>
                      {r.fields.betrag_brutto != null && (
                        <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                      )}
                    </>
                  ),
                  action: {
                    label: '✎ Bearbeiten',
                    onClick: () => openRechnungEdit(r),
                  },
                };
              })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              max={6}
              empty={{
                text: 'Alle Rechnungen bezahlt — super!',
                action: { label: 'Neue Rechnung', onClick: () => openRechnungCreate() },
              }}
            />
          </>
        }
      />

      {/* ─── Overlay stack ───────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const rec = resolveAuftrag(top.id);
            if (!rec) return null;
            const enriched = enrichedAuftraege.find(a => a.record_id === rec.record_id) ?? rec as EnrichedAuftraege;
            const kundeId = extractRecordId(rec.fields.kunde);
            const fahrzeugId = extractRecordId(rec.fields.fahrzeug);
            return (
              <>
                <RecordHeader
                  title={enriched.kundeName || rec.fields.auftragsnummer || 'Auftrag'}
                  subtitle={rec.fields.status?.label}
                  badges={
                    enriched.fahrzeugName
                      ? <span className="text-xs text-muted-foreground">{enriched.fahrzeugName}</span>
                      : undefined
                  }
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
                  onAddRechnungen={() => openRechnungCreate({
                    auftrag: rec.record_id,
                  })}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const rec = resolveKunde(top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={rec.fields.ort ?? undefined}
                />
                <KundenDetails
                  record={rec}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugePresetKundeId(rec.record_id);
                    setFahrzeugeDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openAuftragCreate({ kunde: rec.record_id })}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const rec = resolveFahrzeug(top.id);
            if (!rec) return null;
            const enrichedF = enrichedFahrzeuge.find(f => f.record_id === rec.record_id);
            return (
              <>
                <RecordHeader
                  title={rec.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[rec.fields.marke, rec.fields.modell].filter(Boolean).join(' ') || undefined}
                  badges={
                    enrichedF?.kundeName
                      ? <span className="text-xs text-muted-foreground">{enrichedF.kundeName}</span>
                      : undefined
                  }
                />
                <FahrzeugeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openAuftragCreate({ fahrzeug: rec.record_id })}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rec = resolveRechnung(top.id);
            if (!rec) return null;
            const enrichedR = enrichedRechnungen.find(r => r.record_id === rec.record_id);
            return (
              <>
                <RecordHeader
                  title={rec.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={enrichedR?.auftragName || undefined}
                  badges={
                    rec.fields.zahlungsstatus?.label
                      ? <span className="text-xs text-muted-foreground">{rec.fields.zahlungsstatus.label}</span>
                      : undefined
                  }
                />
                <RechnungenDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const rec = resolveMitarbeiter(top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Mitarbeiter'}
                  subtitle={rec.fields.position?.label ?? undefined}
                />
                <MitarbeiterDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => openAuftragCreate({ mitarbeiter: [rec.record_id] })}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const rec = resolveAuftrag(top.id);
            if (!rec) return null;
            const enriched = enrichedAuftraege.find(a => a.record_id === rec.record_id) ?? rec as EnrichedAuftraege;
            const statusKey = lookupKey(rec.fields.status);
            const nextMap: Record<string, string> = {
              offen: 'In Bearbeitung setzen',
              in_bearbeitung: 'Abschließen',
              warten_auf_teile: 'In Bearbeitung setzen',
            };
            const nextLabel = statusKey ? nextMap[statusKey] : undefined;
            if (!nextLabel) return undefined;
            return { label: nextLabel, onClick: () => void advanceStatus(enriched) };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const rec = resolveAuftrag(top.id);
            if (rec) openAuftragEdit(rec);
          } else if (top.type === 'rechnung') {
            const rec = resolveRechnung(top.id);
            if (rec) openRechnungEdit(rec);
          }
        }}
      />

      {/* ─── Dialogs ─────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => setAuftraegeDialogOpen(false)}
        onSubmit={async fields => {
          if (editingAuftragId) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftragId, fields as any);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields as any);
          }
          fetchAll();
        }}
        defaultValues={auftraegeDefaults}
        recordId={editingAuftragId}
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

      <KundenDialog
        open={kundenDialogOpen}
        onClose={() => setKundenDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createKundenEntry(fields as any);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />

      <FahrzeugeDialog
        open={fahrzeugeDialogOpen}
        onClose={() => { setFahrzeugeDialogOpen(false); setFahrzeugePresetKundeId(undefined); }}
        onSubmit={async fields => {
          await LivingAppsService.createFahrzeugeEntry(fields as any);
          fetchAll();
        }}
        defaultValues={fahrzeugePresetKundeId ? { kunde: fahrzeugePresetKundeId } : undefined}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
