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
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { format } from 'date-fns';
import {
  IconAlertTriangle,
  IconTool,
  IconClock,
  IconCheck,
  IconPlus,
  IconReceipt,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'mitarbeiter'; id: string };

const AUFTRAG_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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

  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [editAuftragId, setEditAuftragId] = useState<string | undefined>();
  const [editRechnungId, setEditRechnungId] = useState<string | undefined>();

  const overlay = useRecordOverlayStack<OverlayItem>();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  const today = format(clock, 'yyyy-MM-dd');

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const key = lookupKey(r.fields.zahlungsstatus);
      if (key === 'bezahlt' || key === 'storniert') return false;
      if (!r.fields.faelligkeitsdatum) return false;
      return r.fields.faelligkeitsdatum < today;
    }),
    [enrichedRechnungen, today],
  );

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(r => {
      const key = lookupKey(r.fields.status);
      return key !== 'abgeschlossen' && key !== 'storniert';
    }),
    [enrichedAuftraege],
  );

  const heutigeAuftraege = useMemo(
    () => aktiveAuftraege.filter(r => r.fields.fertigstellungsdatum === today),
    [aktiveAuftraege, today],
  );

  const überfaelligeAuftraege = useMemo(
    () => aktiveAuftraege.filter(r => r.fields.fertigstellungsdatum && r.fields.fertigstellungsdatum < today),
    [aktiveAuftraege, today],
  );

  const wartenAufTeile = useMemo(
    () => enrichedAuftraege.filter(r => lookupKey(r.fields.status) === 'warten_auf_teile'),
    [enrichedAuftraege],
  );

  // Context line
  const contextNames = heutigeAuftraege.length > 0
    ? namen(heutigeAuftraege.map(a => a.kundeName).filter(Boolean))
    : überfaelligeAuftraege.length > 0
    ? namen(überfaelligeAuftraege.map(a => a.kundeName).filter(Boolean))
    : null;

  const contextLine = useMemo(() => {
    if (heutigeAuftraege.length > 0)
      return `Heute ${heutigeAuftraege.length === 1 ? 'ein Auftrag' : `${heutigeAuftraege.length} Aufträge`} fällig — ${contextNames}.`;
    if (überfaelligeAuftraege.length > 0)
      return `${überfaelligeAuftraege.length} überfällige Aufträge — u.a. ${contextNames}.`;
    if (aktiveAuftraege.length > 0)
      return `${aktiveAuftraege.length} aktive Aufträge, alles im Zeitplan.`;
    return 'Keine offenen Aufträge — leg den ersten an!';
  }, [heutigeAuftraege, überfaelligeAuftraege, aktiveAuftraege, contextNames]);

  // Kanban cards
  const kanbanCards = useMemo<KanbanCard[]>(
    () => enrichedAuftraege.map(a => {
      const status = lookupKey(a.fields.status) ?? AUFTRAG_COLUMNS[0]?.key ?? '';
      const isUeberfaellig = a.fields.fertigstellungsdatum && a.fields.fertigstellungsdatum < today && status !== 'abgeschlossen' && status !== 'storniert';
      return {
        id: `auftrag:${a.record_id}`,
        column: status,
        title: `${a.fields.auftragsnummer ?? '—'} · ${a.kundeName || a.fahrzeugName || '—'}`,
        subtitle: a.fields.fertigstellungsdatum
          ? `Fällig: ${formatDate(a.fields.fertigstellungsdatum)}${isUeberfaellig ? ' ⚠' : ''}`
          : a.fahrzeugName || undefined,
        tone: isUeberfaellig ? 'destructive' : toneForStatus(status),
      };
    }),
    [enrichedAuftraege, today],
  );

  const filteredCards = useMemo(
    () => statusFilter ? kanbanCards.filter(c => c.column === statusFilter) : kanbanCards,
    [kanbanCards, statusFilter],
  );

  // Advance helper: Auftrag auf nächsten Status setzen
  const advanceAuftrag = useCallback(async (a: EnrichedAuftraege) => {
    const currentKey = lookupKey(a.fields.status);
    const nextKey =
      currentKey === 'offen' ? 'in_bearbeitung' :
      currentKey === 'in_bearbeitung' ? 'abgeschlossen' :
      currentKey === 'warten_auf_teile' ? 'abgeschlossen' : null;
    if (!nextKey) return;
    const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
    const snapshot = auftraege;
    setAuftraege(prev => prev.map(x =>
      x.record_id === a.record_id
        ? { ...x, fields: { ...x.fields, status: { key: nextKey, label: nextLabel } } }
        : x,
    ));
    undoToast(`${a.fields.auftragsnummer ?? 'Auftrag'} → ${nextLabel}`, async () => {
      setAuftraege(snapshot);
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: currentKey ?? 'offen' });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: nextKey });
    } catch {
      setAuftraege(snapshot);
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // Rechnung als bezahlt markieren
  const markBezahlt = useCallback(async (r: EnrichedRechnungen) => {
    const snapshot = rechnungen;
    setRechnungen(prev => prev.map(x =>
      x.record_id === r.record_id
        ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
        : x,
    ));
    undoToast(`${r.fields.rechnungsnummer ?? 'Rechnung'} als bezahlt markiert`, async () => {
      setRechnungen(snapshot);
      const prevKey = lookupKey(r.fields.zahlungsstatus) ?? 'offen';
      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: prevKey });
    });
    try {
      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
    } catch {
      setRechnungen(snapshot);
      fetchAll();
    }
  }, [rechnungen, setRechnungen, fetchAll]);

  // Kanban move
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = AUFTRAG_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const snapshot = auftraege;
    setAuftraege(prev => prev.map(a =>
      a.record_id === rid
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a,
    ));
    const rec = auftraege.find(a => a.record_id === rid);
    undoToast(`Status → ${newLabel}`, async () => {
      setAuftraege(snapshot);
      const prevKey = lookupKey(rec?.fields.status) ?? 'offen';
      await LivingAppsService.updateAuftraegeEntry(rid, { status: prevKey });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      setAuftraege(snapshot);
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below this line: plain derivations only, no hooks. ───

  const offeneRechnungenSumme = enrichedRechnungen
    .filter(r => {
      const k = lookupKey(r.fields.zahlungsstatus);
      return k !== 'bezahlt' && k !== 'storniert';
    })
    .reduce((sum, r) => sum + (r.fields.betrag_brutto ?? 0), 0);

  return (
    <>
      {/* Page header */}
      <div className="mb-6">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {gruss(clock)} Werkstatt
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
          </div>
          <button
            onClick={() => { setAuftragDefaults(undefined); setEditAuftragId(undefined); setAuftragDialogOpen(true); }}
            className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors shrink-0"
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
            icon={<IconAlertTriangle size={18} />}
            action={{
              label: 'Als bezahlt markieren',
              onClick: () => markBezahlt(ueberfaelligeRechnungen[0]),
            }}
          >
            <b>{namen(ueberfaelligeRechnungen.map(r => r.fields.rechnungsnummer ?? ''))}</b>{' '}
            {ueberfaelligeRechnungen.length === 1 ? 'ist überfällig' : 'sind überfällig'} —
            {' '}Fällig war {formatDate(ueberfaelligeRechnungen[0].fields.faelligkeitsdatum)}.
          </HeroBanner>
        )}
        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktive Aufträge"
              value={aktiveAuftraege.length}
              icon={<IconTool size={16} />}
              tone="default"
            />
            <StatStripItem
              title="Heute fällig"
              value={heutigeAuftraege.length}
              icon={<IconClock size={16} />}
              tone={heutigeAuftraege.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === '__heute' ? null : '__heute')}
              active={statusFilter === '__heute'}
            />
            <StatStripItem
              title="Warten auf Teile"
              value={wartenAufTeile.length}
              icon={<IconTool size={16} />}
              tone={wartenAufTeile.length > 0 ? 'warning' : 'default'}
              onClick={() => setStatusFilter(f => f === 'warten_auf_teile' ? null : 'warten_auf_teile')}
              active={statusFilter === 'warten_auf_teile'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={formatCurrency(offeneRechnungenSumme)}
              icon={<IconReceipt size={16} />}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={statusFilter === '__heute'
              ? kanbanCards.filter(c => {
                  const a = enrichedAuftraege.find(x => x.record_id === c.id.split(':')[1]);
                  return a?.fields.fertigstellungsdatum === today;
                })
              : statusFilter === 'warten_auf_teile'
              ? kanbanCards.filter(c => c.column === 'warten_auf_teile')
              : kanbanCards
            }
            columns={AUFTRAG_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditAuftragId(undefined);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig & überfällig"
              items={[...heutigeAuftraege, ...überfaelligeAuftraege].map(a => ({
                id: a.record_id,
                title: `${a.fields.auftragsnummer ?? '—'} · ${a.kundeName || a.fahrzeugName || '—'}`,
                secondLine: (
                  <>
                    <span className={überfaelligeAuftraege.some(x => x.record_id === a.record_id) ? 'font-medium text-destructive' : 'font-medium text-warning'}>
                      {überfaelligeAuftraege.some(x => x.record_id === a.record_id) ? 'Überfällig' : 'Heute fällig'}
                    </span>
                    <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
                  </>
                ),
                action: {
                  label: lookupKey(a.fields.status) === 'offen' ? '→ In Bearbeitung' : '✓ Abschließen',
                  onClick: () => advanceAuftrag(a),
                },
              }))}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: aktiveAuftraege.length > 0
                  ? `Nächste Fälligkeit: ${formatDate(aktiveAuftraege.sort((a, b) => (a.fields.fertigstellungsdatum ?? '').localeCompare(b.fields.fertigstellungsdatum ?? ''))[0]?.fields.fertigstellungsdatum)}`
                  : 'Keine aktiven Aufträge',
                action: { label: 'Neuer Auftrag', onClick: () => setAuftragDialogOpen(true) },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={enrichedRechnungen
                .filter(r => {
                  const k = lookupKey(r.fields.zahlungsstatus);
                  return k !== 'bezahlt' && k !== 'storniert';
                })
                .sort((a, b) => (a.fields.faelligkeitsdatum ?? '').localeCompare(b.fields.faelligkeitsdatum ?? ''))
                .slice(0, 8)
                .map(r => ({
                  id: r.record_id,
                  title: `${r.fields.rechnungsnummer ?? '—'} · ${r.auftragName || '—'}`,
                  secondLine: (
                    <>
                      <span className={lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'font-medium text-destructive' : 'font-medium text-muted-foreground'}>
                        {r.fields.zahlungsstatus?.label ?? '—'}
                      </span>
                      {r.fields.betrag_brutto != null && (
                        <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                      )}
                    </>
                  ),
                  action: {
                    label: '✓ Bezahlt',
                    onClick: () => markBezahlt(r),
                  },
                }))
              }
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Alle Rechnungen beglichen',
                action: { label: 'Neue Rechnung', onClick: () => setRechnungDialogOpen(true) },
              }}
            />
          </>
        }
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => { setAuftragDialogOpen(false); setAuftragDefaults(undefined); setEditAuftragId(undefined); }}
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
        onClose={() => { setRechnungDialogOpen(false); setRechnungDefaults(undefined); setEditRechnungId(undefined); }}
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

      {/* ONE RecordOverlayHost for the whole page */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={rec.fields.status?.label}
                />
                <AuftraegeDetails
                  record={rec}
                  kundenList={kunden}
                  fahrzeugeList={fahrzeuge}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: rec.record_id });
                    setEditRechnungId(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const rec = fahrzeuge.find(f => f.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={[rec.fields.kennzeichen, rec.fields.marke, rec.fields.modell].filter(Boolean).join(' · ')}
                  subtitle={rec.fields.kraftstoffart?.label}
                />
                <FahrzeugeDetails
                  record={rec}
                  kundenList={kunden}
                  auftraegeList={auftraege}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: rec.record_id });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const rec = kunden.find(k => k.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={[rec.fields.vorname, rec.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={rec.fields.email}
                />
                <KundenDetails
                  record={rec}
                  fahrzeugeList={fahrzeuge}
                  auftraegeList={auftraege}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    overlay.close();
                  }}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: rec.record_id });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const rec = rechnungen.find(r => r.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={rec.fields.zahlungsstatus?.label}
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
            const rec = mitarbeiter.find(m => m.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={[rec.fields.vorname, rec.fields.nachname].filter(Boolean).join(' ')}
                  subtitle={rec.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ mitarbeiter: [rec.record_id] });
                    setEditAuftragId(undefined);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const rec = enrichedAuftraege.find(a => a.record_id === top.id);
            if (!rec) return undefined;
            const key = lookupKey(rec.fields.status);
            if (key === 'abgeschlossen' || key === 'storniert') return undefined;
            const nextLabel =
              key === 'offen' ? 'In Bearbeitung' :
              key === 'in_bearbeitung' ? 'Abschließen' :
              key === 'warten_auf_teile' ? 'Abschließen' : undefined;
            if (!nextLabel) return undefined;
            return { label: `→ ${nextLabel}`, onClick: () => { void advanceAuftrag(rec); overlay.close(); } };
          }
          if (top.type === 'rechnung') {
            const rec = enrichedRechnungen.find(r => r.record_id === top.id);
            if (!rec) return undefined;
            const key = lookupKey(rec.fields.zahlungsstatus);
            if (key === 'bezahlt' || key === 'storniert') return undefined;
            return { label: '✓ Als bezahlt markieren', onClick: () => { void markBezahlt(rec); overlay.close(); } };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (rec) {
              setAuftragDefaults(rec.fields as AuftraegeDialogDefaults);
              setEditAuftragId(rec.record_id);
              setAuftragDialogOpen(true);
              overlay.close();
            }
          }
          if (top.type === 'rechnung') {
            const rec = rechnungen.find(r => r.record_id === top.id);
            if (rec) {
              setRechnungDefaults(rec.fields as RechnungenDialogDefaults);
              setEditRechnungId(rec.record_id);
              setRechnungDialogOpen(true);
              overlay.close();
            }
          }
        }}
      />
    </>
  );
}
