import { useState, useMemo, useCallback } from 'react';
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
  RecordAttachments,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog, type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { format, isAfter, isBefore, startOfDay } from 'date-fns';
import {
  IconAlertCircle,
  IconPlus,
  IconCheck,
  IconClock,
  IconFileInvoice,
  IconTool,
  IconCar,
  IconUsers,
} from '@tabler/icons-react';

// ─── Overlay union ──────────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnung'; id: string };

// ─── Column tones ───────────────────────────────────────────────────────────
const AUFTRAG_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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
    kunden, setKunden, fahrzeuge, setFahrzeuge, mitarbeiter, auftraege, setAuftraege, rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  // ─── Enriched data ──────────────────────────────────────────────────────
  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  // ─── Overlay stack ──────────────────────────────────────────────────────
  const overlay = useRecordOverlayStack<OverlayItem>();

  // ─── Dialog state ───────────────────────────────────────────────────────
  const [auftragDialog, setAuftragDialog] = useState<{ open: boolean; defaults?: AuftraegeDialogDefaults; recordId?: string }>({ open: false });
  const [rechnungDialog, setRechnungDialog] = useState<{ open: boolean; defaults?: RechnungenDialogDefaults; recordId?: string }>({ open: false });
  const [fahrzeugDialog, setFahrzeugDialog] = useState<{ open: boolean; defaults?: FahrzeugeDialogDefaults; recordId?: string }>({ open: false });
  const [kundenDialogOpen, setKundenDialogOpen] = useState(false);

  // ─── Status filter ──────────────────────────────────────────────────────
  const [statusFilter, setStatusFilter] = useState<string | null>(null);

  // ─── Derived data ───────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) !== 'storniert' && lookupKey(a.fields.status) !== 'abgeschlossen'),
    [enrichedAuftraege]
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen' || lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const wartenAufTeile = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile'),
    [enrichedAuftraege]
  );

  const heuteAbgeschlossen = useMemo(
    () => enrichedAuftraege.filter(a => a.fields.fertigstellungsdatum === today && lookupKey(a.fields.status) !== 'storniert'),
    [enrichedAuftraege, today]
  );

  // ─── KanbanCards ────────────────────────────────────────────────────────
  const cards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege.map(a => {
      const status = lookupKey(a.fields.status) ?? AUFTRAG_COLUMNS[0]?.key ?? '';
      const kundeName = a.kundeName || a.fields.auftragsnummer || 'Ohne Kunde';
      const fahrzeugName = a.fahrzeugName || '—';
      return {
        id: `auftrag:${a.record_id}`,
        column: status,
        title: kundeName,
        subtitle: fahrzeugName + (a.fields.fertigstellungsdatum ? ' · ' + formatDate(a.fields.fertigstellungsdatum) : ''),
        tone: toneForStatus(status),
      };
    }).sort((a, b) => {
      const ra = enrichedAuftraege.find(x => x.record_id === a.id.split(':')[1]);
      const rb = enrichedAuftraege.find(x => x.record_id === b.id.split(':')[1]);
      const da = ra?.fields.eingangsdatum ?? '';
      const db = rb?.fields.eingangsdatum ?? '';
      return db.localeCompare(da);
    }),
    [enrichedAuftraege]
  );

  // ─── Status advance helper (shared: board + worklist + overlay) ─────────
  const advanceStatus = useCallback(async (auftrag: Auftraege | EnrichedAuftraege) => {
    const curr = lookupKey(auftrag.fields.status);
    const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
    const idx = ORDER.indexOf(curr ?? '');
    if (idx < 0 || idx >= ORDER.length - 1) return;
    const nextKey = ORDER[idx + 1];
    const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
    const snapshot = { ...auftrag.fields };
    // optimistic
    setAuftraege(prev => prev.map(a =>
      a.record_id === auftrag.record_id
        ? { ...a, fields: { ...a.fields, status: { key: nextKey, label: nextLabel } } }
        : a
    ));
    undoToast(`Status → ${nextLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: snapshot.status } }
          : a
      ));
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: curr });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: nextKey });
    } catch {
      await fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  const markRechnungBezahlt = useCallback(async (rechnung: Rechnungen) => {
    const snapshot = rechnung.fields.zahlungsstatus;
    setRechnungen(prev => prev.map(r =>
      r.record_id === rechnung.record_id
        ? { ...r, fields: { ...r.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
        : r
    ));
    undoToast('Rechnung als bezahlt markiert', async () => {
      setRechnungen(prev => prev.map(r =>
        r.record_id === rechnung.record_id
          ? { ...r, fields: { ...r.fields, zahlungsstatus: snapshot } }
          : r
      ));
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: snapshot ? (typeof snapshot === 'object' && 'key' in snapshot ? String(snapshot.key) : String(snapshot)) : 'offen' });
    });
    try {
      await LivingAppsService.updateRechnungenEntry(rechnung.record_id, { zahlungsstatus: 'bezahlt' });
    } catch {
      await fetchAll();
    }
  }, [setRechnungen, fetchAll]);

  // ─── Context line ────────────────────────────────────────────────────────
  const contextLine = useMemo(() => {
    const aktiv = aktiveAuftraege.length;
    const offeneNames = namen(offeneRechnungen.slice(0, 3).map(r => {
      const auftragId = extractRecordId(r.fields.auftrag);
      const a = auftragId ? auftraegeMap.get(auftragId) : undefined;
      const kundeId = a ? extractRecordId(a.fields.kunde) : null;
      const k = kundeId ? kundenMap.get(kundeId) : undefined;
      return k ? `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() : r.fields.rechnungsnummer ?? '';
    }));
    if (aktiv === 0) return 'Keine aktiven Aufträge — starte den Tag mit einem neuen Auftrag.';
    if (ueberfaelligeRechnungen.length > 0)
      return `${aktiv} aktive Aufträge · ${ueberfaelligeRechnungen.length} Rechnung${ueberfaelligeRechnungen.length > 1 ? 'en' : ''} überfällig bei ${offeneNames}.`;
    if (wartenAufTeile.length > 0)
      return `${aktiv} aktive Aufträge · ${wartenAufTeile.length} warten auf Teile.`;
    return `${aktiv} aktive Aufträge laufen gerade.`;
  }, [aktiveAuftraege, ueberfaelligeRechnungen, wartenAufTeile, offeneRechnungen, auftraegeMap, kundenMap]);

  // ─── Hooks ABOVE early returns ───────────────────────────────────────────
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Move card handler ──────────────────────────────────────────────────
  const moveCard = async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const a = auftraege.find(x => x.record_id === rid);
    if (!a) return;
    const newLabel = AUFTRAG_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const snapshot = a.fields.status;
    setAuftraege(prev => prev.map(x =>
      x.record_id === rid
        ? { ...x, fields: { ...x.fields, status: { key: newColumn, label: newLabel } } }
        : x
    ));
    undoToast(`Status → ${newLabel}`, async () => {
      setAuftraege(prev => prev.map(x =>
        x.record_id === rid
          ? { ...x, fields: { ...x.fields, status: snapshot } }
          : x
      ));
      await LivingAppsService.updateAuftraegeEntry(rid, { status: lookupKey(snapshot) ?? 'offen' });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      await fetchAll();
    }
  };

  // ─── Hero signal: überfällige Rechnungen ────────────────────────────────
  const heroRechnung = ueberfaelligeRechnungen[0];
  const heroAuftragId = heroRechnung ? extractRecordId(heroRechnung.fields.auftrag) : null;
  const heroAuftrag = heroAuftragId ? auftraegeMap.get(heroAuftragId) : undefined;
  const heroKundeId = heroAuftrag ? extractRecordId(heroAuftrag.fields.kunde) : null;
  const heroKunde = heroKundeId ? kundenMap.get(heroKundeId) : undefined;
  const heroName = heroKunde
    ? `${heroKunde.fields.vorname ?? ''} ${heroKunde.fields.nachname ?? ''}`.trim()
    : heroRechnung?.fields.rechnungsnummer ?? '';

  return (
    <>
      {/* ─── Page header ─────────────────────────────────────────────────── */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          onClick={() => setAuftragDialog({ open: true })}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90 transition-colors shrink-0"
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={ueberfaelligeRechnungen.length > 0 && heroRechnung ? (
          <HeroBanner
            icon={<IconAlertCircle size={18} />}
            action={{
              label: 'Als bezahlt markieren',
              onClick: () => markRechnungBezahlt(heroRechnung),
            }}
          >
            <b>{namen([heroName])}</b> — Rechnung{' '}
            <b>{heroRechnung.fields.rechnungsnummer}</b> über{' '}
            {formatCurrency(heroRechnung.fields.betrag_brutto ?? heroRechnung.fields.betrag_netto)}{' '}
            ist überfällig{heroRechnung.fields.faelligkeitsdatum ? ` seit ${formatDate(heroRechnung.fields.faelligkeitsdatum)}` : ''}.
            {ueberfaelligeRechnungen.length > 1 && ` +${ueberfaelligeRechnungen.length - 1} weitere`}
          </HeroBanner>
        ) : undefined}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktive Aufträge"
              value={aktiveAuftraege.length}
              icon={<IconTool size={14} />}
              tone={aktiveAuftraege.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartenAufTeile.length}
              icon={<IconClock size={14} />}
              tone={wartenAufTeile.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === 'warten_auf_teile' ? null : 'warten_auf_teile')}
              active={statusFilter === 'warten_auf_teile'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconFileInvoice size={14} />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === 'offene_rechnungen' ? null : 'offene_rechnungen')}
              active={statusFilter === 'offene_rechnungen'}
            />
            <StatStripItem
              title="Fahrzeuge"
              value={fahrzeuge.length}
              icon={<IconCar size={14} />}
            />
            <StatStripItem
              title="Mitarbeiter"
              value={mitarbeiter.length}
              icon={<IconUsers size={14} />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={statusFilter === 'warten_auf_teile'
              ? cards.filter(c => c.column === 'warten_auf_teile')
              : statusFilter === 'offene_rechnungen'
              ? cards.filter(c => {
                const rid = c.id.split(':')[1];
                const a = auftraegeMap.get(rid ?? '');
                if (!a) return false;
                return rechnungen.some(r => {
                  const aId = extractRecordId(r.fields.auftrag);
                  const zs = lookupKey(r.fields.zahlungsstatus);
                  return aId === a.record_id && (zs === 'offen' || zs === 'ueberfaellig');
                });
              })
              : cards}
            columns={AUFTRAG_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] ?? '' })}
            onCardMove={moveCard}
            onAddCard={column => setAuftragDialog({ open: true, defaults: { status: column } })}
          />
        }
        aside={
          <>
            {/* Heute fällig & Überfällig: cross-stage, sorted by due date */}
            <WorkList
              title="Heute fällig & überfällig"
              items={enrichedAuftraege
                .filter(a => {
                  const s = lookupKey(a.fields.status);
                  if (s === 'abgeschlossen' || s === 'storniert') return false;
                  if (!a.fields.fertigstellungsdatum) return false;
                  return a.fields.fertigstellungsdatum <= today;
                })
                .sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? ''))
                .slice(0, 8)
                .map(a => {
                  const isUeberfaellig = a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today;
                  const nextStatus = (() => {
                    const curr = lookupKey(a.fields.status);
                    const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
                    const idx = ORDER.indexOf(curr ?? '');
                    return idx >= 0 && idx < ORDER.length - 1 ? AUFTRAG_COLUMNS.find(c => c.key === ORDER[idx + 1])?.label : null;
                  })();
                  return {
                    id: a.record_id,
                    title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
                    secondLine: (
                      <>
                        <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-warning'}`}>
                          {isUeberfaellig ? 'Überfällig' : 'Heute fällig'}
                        </span>
                        <span className="text-muted-foreground"> · {a.fahrzeugName || '—'} · {a.fields.status?.label ?? '—'}</span>
                      </>
                    ),
                    action: nextStatus ? {
                      label: `→ ${nextStatus}`,
                      onClick: () => advanceStatus(a),
                    } : undefined,
                  };
                })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alles im Zeitplan — kein Auftrag heute fällig.',
                action: { label: 'Neuer Auftrag', onClick: () => setAuftragDialog({ open: true }) },
              }}
            />

            {/* Offene Rechnungen */}
            <WorkList
              title="Offene Rechnungen"
              items={enrichedRechnungen
                .filter(r => {
                  const zs = lookupKey(r.fields.zahlungsstatus);
                  return zs === 'offen' || zs === 'ueberfaellig';
                })
                .sort((a, b) => {
                  const za = lookupKey(a.fields.zahlungsstatus) === 'ueberfaellig' ? 0 : 1;
                  const zb = lookupKey(b.fields.zahlungsstatus) === 'ueberfaellig' ? 0 : 1;
                  if (za !== zb) return za - zb;
                  return (a.fields.faelligkeitsdatum ?? '').localeCompare(b.fields.faelligkeitsdatum ?? '');
                })
                .slice(0, 8)
                .map(r => {
                  const isUeberfaellig = lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig';
                  return {
                    id: r.record_id,
                    title: r.fields.rechnungsnummer ?? 'Rechnung',
                    secondLine: (
                      <>
                        <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {isUeberfaellig ? 'Überfällig' : 'Offen'}
                        </span>
                        <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto ?? r.fields.betrag_netto)}{r.fields.faelligkeitsdatum ? ` · fällig ${formatDate(r.fields.faelligkeitsdatum)}` : ''}</span>
                      </>
                    ),
                    action: {
                      label: <><IconCheck size={14} className="shrink-0" /><span className="ml-1">Bezahlt</span></>,
                      onClick: () => markRechnungBezahlt(r),
                    },
                  };
                })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Keine offenen Rechnungen — super!',
                action: { label: 'Neue Rechnung', onClick: () => setRechnungDialog({ open: true }) },
              }}
            />
          </>
        }
      />

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialog.open}
        onClose={() => setAuftragDialog({ open: false })}
        onSubmit={async fields => {
          await LivingAppsService.createAuftraegeEntry(fields);
          fetchAll();
        }}
        defaultValues={auftragDialog.defaults}
        recordId={auftragDialog.recordId}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungDialog.open}
        onClose={() => setRechnungDialog({ open: false })}
        onSubmit={async fields => {
          await LivingAppsService.createRechnungenEntry(fields);
          fetchAll();
        }}
        defaultValues={rechnungDialog.defaults}
        recordId={rechnungDialog.recordId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialog.open}
        onClose={() => setFahrzeugDialog({ open: false })}
        onSubmit={async fields => {
          await LivingAppsService.createFahrzeugeEntry(fields);
          fetchAll();
        }}
        defaultValues={fahrzeugDialog.defaults}
        recordId={fahrzeugDialog.recordId}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />

      <KundenDialog
        open={kundenDialogOpen}
        onClose={() => setKundenDialogOpen(false)}
        onSubmit={async fields => {
          await LivingAppsService.createKundenEntry(fields);
          fetchAll();
        }}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />

      {/* ─── Overlay stack ────────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return null;
            const nextStatus = (() => {
              const curr = lookupKey(a.fields.status);
              const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
              const idx = ORDER.indexOf(curr ?? '');
              return idx >= 0 && idx < ORDER.length - 1 ? ORDER[idx + 1] : null;
            })();
            const nextLabel = nextStatus ? AUFTRAG_COLUMNS.find(c => c.key === nextStatus)?.label : null;
            return (
              <>
                <RecordHeader
                  title={(() => {
                    const kundeId = extractRecordId(a.fields.kunde);
                    const k = kundeId ? kundenMap.get(kundeId) : undefined;
                    return k ? `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() : a.fields.auftragsnummer ?? 'Auftrag';
                  })()}
                  subtitle={a.fields.status?.label}
                  badges={<span className="text-xs text-muted-foreground">{a.fields.auftragsnummer}</span>}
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
                  onAddRechnungen={() => setRechnungDialog({ open: true, defaults: { auftrag: a.record_id } })}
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
                  subtitle={k.fields.ort}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => setFahrzeugDialog({ open: true, defaults: { kunde: k.record_id } })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => setAuftragDialog({ open: true, defaults: { kunde: k.record_id } })}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = fahrzeuge.find(x => x.record_id === top.id);
            if (!f) return null;
            const kundeId = extractRecordId(f.fields.kunde);
            const k = kundeId ? kundenMap.get(kundeId) : undefined;
            return (
              <>
                <RecordHeader
                  title={f.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[f.fields.marke, f.fields.modell, f.fields.baujahr].filter(Boolean).join(' · ')}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={k2 => overlay.push({ type: 'kunde', id: k2.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => setAuftragDialog({ open: true, defaults: { fahrzeug: f.record_id, kunde: k?.record_id } })}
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
                  onAddAuftraege={() => setAuftragDialog({ open: true })}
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
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = auftraege.find(x => x.record_id === top.id);
            if (!a) return undefined;
            const curr = lookupKey(a.fields.status);
            const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const idx = ORDER.indexOf(curr ?? '');
            if (idx < 0 || idx >= ORDER.length - 1) return undefined;
            const nextKey = ORDER[idx + 1];
            const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
            return { label: `→ ${nextLabel}`, onClick: () => advanceStatus(a) };
          }
          if (top.type === 'rechnung') {
            const r = rechnungen.find(x => x.record_id === top.id);
            if (!r) return undefined;
            const zs = lookupKey(r.fields.zahlungsstatus);
            if (zs === 'bezahlt' || zs === 'storniert') return undefined;
            return { label: 'Als bezahlt markieren', onClick: () => markRechnungBezahlt(r) };
          }
          return undefined;
        }}
      />
    </>
  );
}
