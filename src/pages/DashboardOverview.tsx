import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isBefore, isToday } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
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
import { RechnungenDialog, type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { KundenDialog, type KundenDialogDefaults } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog, type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertTriangle,
  IconPlus,
  IconCheck,
} from '@tabler/icons-react';

// ─── Overlay union ──────────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'kunden'; id: string }
  | { type: 'fahrzeuge'; id: string }
  | { type: 'mitarbeiter'; id: string }
  | { type: 'rechnungen'; id: string };

// ─── Kanban columns from schema ─────────────────────────────────────────────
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
    kunden, setKunden, fahrzeuge, setFahrzeuge, mitarbeiter, auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  // Overlay stack
  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftraegeDialogOpen, setAuftraegeDialogOpen] = useState(false);
  const [auftraegeDefaults, setAuftraegeDefaults] = useState<AuftraegeDialogDefaults | undefined>();
  const [auftraegeEditId, setAuftraegeEditId] = useState<string | undefined>();

  const [rechnungenDialogOpen, setRechnungenDialogOpen] = useState(false);
  const [rechnungenDefaults, setRechnungenDefaults] = useState<RechnungenDialogDefaults | undefined>();
  const [rechnungenEditId, setRechnungenEditId] = useState<string | undefined>();

  const [kundenDialogOpen, setKundenDialogOpen] = useState(false);
  const [kundenDefaults, setKundenDefaults] = useState<KundenDialogDefaults | undefined>();
  const [kundenEditId, setKundenEditId] = useState<string | undefined>();

  const [fahrzeugeDialogOpen, setFahrzeugeDialogOpen] = useState(false);
  const [fahrzeugeDefaults, setFahrzeugeDefaults] = useState<FahrzeugeDialogDefaults | undefined>();
  const [fahrzeugeEditId, setFahrzeugeEditId] = useState<string | undefined>();

  // ─── Derived data ─────────────────────────────────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const ueberfaelligeAuftraege = useMemo(() =>
    enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      if (key === 'abgeschlossen' || key === 'storniert') return false;
      if (!a.fields.fertigstellungsdatum) return false;
      return a.fields.fertigstellungsdatum < today;
    }),
    [enrichedAuftraege, today]
  );

  const offeneAuftraege = useMemo(() =>
    enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      return key === 'offen' || key === 'in_bearbeitung' || key === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  const offeneRechnungen = useMemo(() =>
    enrichedRechnungen.filter(r => {
      const key = lookupKey(r.fields.zahlungsstatus);
      return key === 'offen' || key === 'ueberfaellig' || key === 'teilweise_bezahlt';
    }),
    [enrichedRechnungen]
  );

  const ueberfaelligeRechnungen = useMemo(() =>
    enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const gesamtOffenerBetrag = useMemo(() =>
    offeneRechnungen.reduce((sum, r) => sum + (r.fields.betrag_brutto ?? 0), 0),
    [offeneRechnungen]
  );

  // ─── Kanban cards ──────────────────────────────────────────────────────────
  const kanbanCards = useMemo<KanbanCard[]>(() =>
    enrichedAuftraege.map(a => {
      const status = lookupKey(a.fields.status) ?? AUFTRAG_COLUMNS[0]?.key ?? '';
      return {
        id: `auftrag:${a.record_id}`,
        column: status,
        title: a.kundeName || a.fields.auftragsnummer || 'Ohne Kunde',
        subtitle: a.fahrzeugName ? `${a.fahrzeugName}${a.fields.fertigstellungsdatum ? ' · fällig ' + formatDate(a.fields.fertigstellungsdatum) : ''}` : (a.fields.fertigstellungsdatum ? 'fällig ' + formatDate(a.fields.fertigstellungsdatum) : a.fields.arbeitsbeschreibung?.slice(0, 50)),
        tone: toneForStatus(status),
      };
    }),
    [enrichedAuftraege]
  );

  // ─── Status-Advance helper ─────────────────────────────────────────────────
  const STATUS_NEXT: Record<string, string> = {
    offen: 'in_bearbeitung',
    in_bearbeitung: 'abgeschlossen',
    warten_auf_teile: 'in_bearbeitung',
  };

  const advanceAuftrag = useCallback(async (auftrag: Auftraege | EnrichedAuftraege) => {
    const current = lookupKey(auftrag.fields.status) ?? 'offen';
    const next = STATUS_NEXT[current];
    if (!next) return;
    const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === next)?.label ?? next;
    const snapshot = auftrag.fields.status;
    // Optimistic update
    setAuftraege(prev => prev.map(a =>
      a.record_id === auftrag.record_id
        ? { ...a, fields: { ...a.fields, status: { key: next, label: nextLabel } } }
        : a
    ));
    undoToast(`Status → ${nextLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === auftrag.record_id
          ? { ...a, fields: { ...a.fields, status: snapshot } }
          : a
      ));
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: current });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: next });
    } catch {
      await fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  // ─── Kanban move ──────────────────────────────────────────────────────────
  const moveCard = useCallback(async (cardId: string, newColumn: string) => {
    const rid = cardId.split(':')[1];
    if (!rid) return;
    const newLabel = AUFTRAG_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const auftrag = auftraege.find(a => a.record_id === rid);
    if (!auftrag) return;
    const snapshot = auftrag.fields.status;
    setAuftraege(prev => prev.map(a =>
      a.record_id === rid
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    undoToast(`Status → ${newLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === rid
          ? { ...a, fields: { ...a.fields, status: snapshot } }
          : a
      ));
      if (snapshot) {
        const k = lookupKey(snapshot) ?? '';
        await LivingAppsService.updateAuftraegeEntry(rid, { status: k });
      }
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  // ─── Greeting context line ────────────────────────────────────────────────
  const contextLine = useMemo(() => {
    const parts: string[] = [];
    if (ueberfaelligeAuftraege.length > 0) {
      parts.push(`${ueberfaelligeAuftraege.length} Auftrag${ueberfaelligeAuftraege.length > 1 ? 'träge' : ''} überfällig`);
    }
    if (ueberfaelligeRechnungen.length > 0) {
      parts.push(`${ueberfaelligeRechnungen.length} Rechnung${ueberfaelligeRechnungen.length > 1 ? 'en' : ''} unbezahlt`);
    }
    if (parts.length > 0) return parts.join(' · ');
    if (offeneAuftraege.length > 0) {
      const names = namen(offeneAuftraege.slice(0, 3).map(a => a.kundeName ?? ''));
      return `${offeneAuftraege.length} offene Aufträge${names ? ' · ' + names : ''}`;
    }
    return 'Alle Aufträge auf dem neuesten Stand.';
  }, [ueberfaelligeAuftraege, ueberfaelligeRechnungen, offeneAuftraege]);

  // ALL hooks ABOVE this line
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;

  // ─── Hero signal ──────────────────────────────────────────────────────────
  const heroAuftrag = ueberfaelligeAuftraege[0];

  return (
    <>
      {/* Page header */}
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-foreground">
          {gruss(clock)}
        </h1>
        <p className="text-muted-foreground mt-1">{contextLine}</p>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          heroAuftrag ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Als fertig markieren',
                onClick: () => advanceAuftrag(heroAuftrag),
              }}
            >
              <b>{namen(ueberfaelligeAuftraege.map(a => a.kundeName ?? a.fields.auftragsnummer ?? ''))}</b>
              {' '}— {ueberfaelligeAuftraege.length === 1 ? 'Auftrag überfällig' : `${ueberfaelligeAuftraege.length} Aufträge überfällig`}
              {heroAuftrag.fields.fertigstellungsdatum ? ` (fällig ${formatDate(heroAuftrag.fields.fertigstellungsdatum)})` : ''}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'offen').length}
              tone="warning"
            />
            <StatStripItem
              title="In Bearbeitung"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung').length}
              tone="primary"
            />
            <StatStripItem
              title="Warten auf Teile"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length}
              tone={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'warten_auf_teile').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={formatCurrency(gesamtOffenerBetrag)}
              tone={ueberfaelligeRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={AUFTRAG_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => {
              const id = card.id.split(':')[1] ?? '';
              overlay.replace({ type: 'auftrag', id });
            }}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftraegeDefaults({ status: column });
              setAuftraegeEditId(undefined);
              setAuftraegeDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Überfällig & dringend"
              items={[
                ...ueberfaelligeAuftraege.map(a => ({
                  id: `auftrag:${a.record_id}`,
                  title: a.kundeName || a.fields.auftragsnummer || '—',
                  secondLine: (
                    <>
                      <span className="font-medium text-destructive">Überfällig</span>
                      {a.fields.fertigstellungsdatum && (
                        <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
                      )}
                    </>
                  ),
                  action: STATUS_NEXT[lookupKey(a.fields.status) ?? ''] ? {
                    label: '✓ Weiterschalten',
                    onClick: () => advanceAuftrag(a),
                  } : undefined,
                })),
              ]}
              onItemClick={id => {
                const rid = id.split(':')[1] ?? '';
                overlay.replace({ type: 'auftrag', id: rid });
              }}
              empty={{
                text: offeneAuftraege.length > 0
                  ? `${offeneAuftraege.length} laufende Aufträge — alles im Zeitplan`
                  : 'Keine offenen Aufträge',
                action: { label: 'Neuer Auftrag', onClick: () => { setAuftraegeDefaults(undefined); setAuftraegeEditId(undefined); setAuftraegeDialogOpen(true); } },
              }}
            />

            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen.slice(0, 8).map(r => ({
                id: `rechnungen:${r.record_id}`,
                title: r.fields.rechnungsnummer || r.auftragName || '—',
                secondLine: (
                  <>
                    <span className={lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'font-medium text-destructive' : 'font-medium text-warning'}>
                      {r.fields.zahlungsstatus?.label ?? '—'}
                    </span>
                    {r.fields.betrag_brutto != null && (
                      <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                    )}
                  </>
                ),
                action: lookupKey(r.fields.zahlungsstatus) !== 'bezahlt' ? {
                  label: '✓ Als bezahlt markieren',
                  onClick: async () => {
                    const snap = r.fields.zahlungsstatus;
                    setRechnungen(prev => prev.map(x =>
                      x.record_id === r.record_id
                        ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
                        : x
                    ));
                    undoToast('Rechnung als bezahlt markiert', async () => {
                      setRechnungen(prev => prev.map(x =>
                        x.record_id === r.record_id
                          ? { ...x, fields: { ...x.fields, zahlungsstatus: snap } }
                          : x
                      ));
                      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: lookupKey(snap) ?? 'offen' });
                    });
                    try {
                      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                    } catch {
                      await fetchAll();
                    }
                  },
                } : undefined,
              }))}
              onItemClick={id => {
                const rid = id.split(':')[1] ?? '';
                overlay.replace({ type: 'rechnungen', id: rid });
              }}
              empty={{
                text: 'Alle Rechnungen bezahlt',
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungenDefaults(undefined); setRechnungenEditId(undefined); setRechnungenDialogOpen(true); } },
              }}
            />
          </>
        }
      />

      {/* ─── Single RecordOverlayHost for all entity types ─────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (!rec) return null;
            const current = lookupKey(rec.fields.status) ?? '';
            const nextKey = STATUS_NEXT[current];
            const nextLabel = nextKey ? AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label : undefined;
            return (
              <>
                <RecordHeader
                  title={rec.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={rec.fields.status?.label}
                  badges={rec.fields.fertigstellungsdatum ? (
                    <span className="text-xs text-muted-foreground">fällig {formatDate(rec.fields.fertigstellungsdatum)}</span>
                  ) : undefined}
                />
                <AuftraegeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunden', id: k.record_id })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeuge', id: f.record_id })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnungen', id: r.record_id })}
                  onAddRechnungen={() => {
                    setRechnungenDefaults({ auftrag: rec.record_id });
                    setRechnungenEditId(undefined);
                    setRechnungenDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunden') {
            const rec = kunden.find(k => k.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Kunde'}
                  subtitle={rec.fields.email ?? rec.fields.telefon}
                />
                <KundenDetails
                  record={rec}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeuge', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugeDefaults({ kunde: rec.record_id });
                    setFahrzeugeEditId(undefined);
                    setFahrzeugeDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ kunde: rec.record_id });
                    setAuftraegeEditId(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeuge') {
            const rec = fahrzeuge.find(f => f.record_id === top.id);
            if (!rec) return null;
            return (
              <>
                <RecordHeader
                  title={rec.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[rec.fields.marke, rec.fields.modell].filter(Boolean).join(' ')}
                />
                <FahrzeugeDetails
                  record={rec}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunden', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ fahrzeug: rec.record_id });
                    setAuftraegeEditId(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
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
                  title={`${rec.fields.vorname ?? ''} ${rec.fields.nachname ?? ''}`.trim() || 'Mitarbeiter'}
                  subtitle={rec.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={rec}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults(undefined);
                    setAuftraegeEditId(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnungen') {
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
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (!rec) return undefined;
            const current = lookupKey(rec.fields.status) ?? '';
            const nextKey = STATUS_NEXT[current];
            if (!nextKey) return undefined;
            const nextLabel = AUFTRAG_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
            return { label: `→ ${nextLabel}`, onClick: () => advanceAuftrag(rec) };
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const rec = auftraege.find(a => a.record_id === top.id);
            if (rec) {
              setAuftraegeDefaults(rec.fields as AuftraegeDialogDefaults);
              setAuftraegeEditId(rec.record_id);
              setAuftraegeDialogOpen(true);
            }
          } else if (top.type === 'kunden') {
            const rec = kunden.find(k => k.record_id === top.id);
            if (rec) {
              setKundenDefaults(rec.fields as KundenDialogDefaults);
              setKundenEditId(rec.record_id);
              setKundenDialogOpen(true);
            }
          } else if (top.type === 'fahrzeuge') {
            const rec = fahrzeuge.find(f => f.record_id === top.id);
            if (rec) {
              setFahrzeugeDefaults(rec.fields as FahrzeugeDialogDefaults);
              setFahrzeugeEditId(rec.record_id);
              setFahrzeugeDialogOpen(true);
            }
          } else if (top.type === 'rechnungen') {
            const rec = rechnungen.find(r => r.record_id === top.id);
            if (rec) {
              setRechnungenDefaults(rec.fields as RechnungenDialogDefaults);
              setRechnungenEditId(rec.record_id);
              setRechnungenDialogOpen(true);
            }
          }
        }}
      />

      {/* ─── Dialogs ──────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => setAuftraegeDialogOpen(false)}
        onSubmit={async (fields) => {
          if (auftraegeEditId) {
            await LivingAppsService.updateAuftraegeEntry(auftraegeEditId, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={auftraegeDefaults}
        recordId={auftraegeEditId}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungenDialogOpen}
        onClose={() => setRechnungenDialogOpen(false)}
        onSubmit={async (fields) => {
          if (rechnungenEditId) {
            await LivingAppsService.updateRechnungenEntry(rechnungenEditId, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={rechnungenDefaults}
        recordId={rechnungenEditId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <KundenDialog
        open={kundenDialogOpen}
        onClose={() => setKundenDialogOpen(false)}
        onSubmit={async (fields) => {
          if (kundenEditId) {
            await LivingAppsService.updateKundenEntry(kundenEditId, fields);
          } else {
            await LivingAppsService.createKundenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={kundenDefaults}
        recordId={kundenEditId}
        enablePhotoScan={AI_PHOTO_SCAN['Kunden']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Kunden']}
      />

      <FahrzeugeDialog
        open={fahrzeugeDialogOpen}
        onClose={() => setFahrzeugeDialogOpen(false)}
        onSubmit={async (fields) => {
          if (fahrzeugeEditId) {
            await LivingAppsService.updateFahrzeugeEntry(fahrzeugeEditId, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugeDefaults}
        recordId={fahrzeugeEditId}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
