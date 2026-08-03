import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isBefore, isToday } from 'date-fns';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege, EnrichedRechnungen } from '@/types/enriched';
import type { Auftraege, Rechnungen } from '@/types/app';
import { LOOKUP_OPTIONS, APP_IDS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, lookupKey } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { HeroBanner } from '@/components/HeroBanner';
import { WorkList } from '@/components/WorkList';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { KanbanWidget } from '@/components/widgets/KanbanWidget';
import type { KanbanCard, KanbanColumn } from '@/components/widgets/KanbanWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import type { FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import {
  IconAlertTriangle,
  IconClipboardList,
  IconTools,
  IconClock,
  IconCheck,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; record: EnrichedAuftraege }
  | { type: 'rechnung'; record: EnrichedRechnungen }
  | { type: 'fahrzeug'; record: import('@/types/app').Fahrzeuge }
  | { type: 'kunde'; record: import('@/types/app').Kunden }
  | { type: 'mitarbeiter'; record: import('@/types/app').Mitarbeiter };

const STATUS_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
  key: o.key,
  label: o.label,
  tone: o.key === 'abgeschlossen' ? 'success'
    : o.key === 'storniert' ? 'default'
    : o.key === 'warten_auf_teile' ? 'warning'
    : o.key === 'in_bearbeitung' ? 'primary'
    : 'default',
}));

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    setAuftraege,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  const [auftraegeDialogOpen, setAuftraegeDialogOpen] = useState(false);
  const [auftraegeDefaults, setAuftraegeDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editingAuftrag, setEditingAuftrag] = useState<EnrichedAuftraege | undefined>(undefined);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editingRechnung, setEditingRechnung] = useState<EnrichedRechnungen | undefined>(undefined);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>(undefined);
  const [editingFahrzeug, setEditingFahrzeug] = useState<import('@/types/app').Fahrzeuge | undefined>(undefined);

  const enrichedAuftraege = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );

  const enrichedRechnungen = useMemo(
    () => enrichRechnungen(rechnungen, { auftraegeMap }),
    [rechnungen, auftraegeMap]
  );

  const today = format(clock, 'yyyy-MM-dd');

  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      return key !== 'abgeschlossen' && key !== 'storniert';
    }),
    [enrichedAuftraege]
  );

  const heuteOderUeberfaellig = useMemo(
    () => enrichedAuftraege.filter(a => {
      const fd = a.fields.fertigstellungsdatum;
      if (!fd) return false;
      try {
        const d = parseISO(fd);
        return isToday(d) || isBefore(d, parseISO(today));
      } catch { return false; }
    }).filter(a => {
      const key = lookupKey(a.fields.status);
      return key !== 'abgeschlossen' && key !== 'storniert';
    }),
    [enrichedAuftraege, today]
  );

  const ueberfaelligeRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen]
  );

  const inBearbeitung = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung'),
    [enrichedAuftraege]
  );

  const abgeschlossenHeute = useMemo(
    () => enrichedAuftraege.filter(a =>
      lookupKey(a.fields.status) === 'abgeschlossen' &&
      a.fields.fertigstellungsdatum === today
    ),
    [enrichedAuftraege, today]
  );

  const advanceStatus = useCallback(async (auftrag: EnrichedAuftraege) => {
    const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
    const cur = lookupKey(auftrag.fields.status) ?? 'offen';
    const idx = ORDER.indexOf(cur);
    if (idx === -1 || idx >= ORDER.length - 1) return;
    const next = ORDER[idx + 1];
    const nextLabel = STATUS_COLUMNS.find(c => c.key === next)?.label ?? next;
    const prev = auftraege.find(a => a.record_id === auftrag.record_id);
    const snapshot = prev ? { ...prev.fields } : auftrag.fields;
    setAuftraege(prev => prev.map(a =>
      a.record_id === auftrag.record_id
        ? { ...a, fields: { ...a.fields, status: { key: next, label: nextLabel } } }
        : a
    ));
    undoToast(`Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${nextLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === auftrag.record_id ? { ...a, fields: { ...a.fields, ...snapshot } } : a
      ));
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: typeof snapshot.status === 'object' && snapshot.status && 'key' in snapshot.status ? (snapshot.status as { key: string }).key : (snapshot.status as unknown as string) });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(auftrag.record_id, { status: next });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  const handleCardMove = useCallback(async (cardId: string, newColumn: string): Promise<void | string> => {
    const id = cardId.split(':')[1];
    const auftrag = auftraege.find(a => a.record_id === id);
    if (!auftrag) return;
    const newLabel = STATUS_COLUMNS.find(c => c.key === newColumn)?.label ?? newColumn;
    const oldStatus = auftrag.fields.status;
    setAuftraege(prev => prev.map(a =>
      a.record_id === id
        ? { ...a, fields: { ...a.fields, status: { key: newColumn, label: newLabel } } }
        : a
    ));
    undoToast(`Auftrag ${auftrag.fields.auftragsnummer ?? ''} → ${newLabel}`, async () => {
      setAuftraege(prev => prev.map(a =>
        a.record_id === id ? { ...a, fields: { ...a.fields, status: oldStatus } } : a
      ));
      await LivingAppsService.updateAuftraegeEntry(id, {
        status: typeof oldStatus === 'object' && oldStatus && 'key' in oldStatus
          ? (oldStatus as { key: string }).key
          : (oldStatus as unknown as string),
      });
    });
    try {
      await LivingAppsService.updateAuftraegeEntry(id, { status: newColumn });
    } catch {
      await fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  const kanbanCards: KanbanCard[] = useMemo(
    () => enrichedAuftraege
      .filter(a => lookupKey(a.fields.status) !== 'storniert')
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => ({
        id: `auftrag:${a.record_id}`,
        column: lookupKey(a.fields.status) ?? 'offen',
        title: a.fields.auftragsnummer ?? '(kein Titel)',
        subtitle: a.kundeName ? `${a.kundeName} · ${a.fahrzeugName || '—'}` : a.fahrzeugName || undefined,
        tone: ((): KanbanCard['tone'] => {
          const fd = a.fields.fertigstellungsdatum;
          if (!fd) return 'default';
          try {
            const d = parseISO(fd);
            if (isBefore(d, parseISO(today)) && lookupKey(a.fields.status) !== 'abgeschlossen') return 'destructive';
            if (isToday(d)) return 'warning';
          } catch { /* noop */ }
          return 'default';
        })(),
      })),
    [enrichedAuftraege, today]
  );

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below this line: plain derivations only, no hooks ───

  const naechsteAblaufende = heuteOderUeberfaellig[0];
  const kontextZeile = (() => {
    const namen_ = namen(heuteOderUeberfaellig.map(a => a.kundeName || a.fields.auftragsnummer || ''));
    if (heuteOderUeberfaellig.length > 0) {
      return `Heute fällig oder überfällig: ${namen_}`;
    }
    if (aktiveAuftraege.length > 0) {
      return `${aktiveAuftraege.length} aktiver Auftrag${aktiveAuftraege.length !== 1 ? 'e' : ''} in Arbeit — alles im Zeitplan.`;
    }
    return 'Keine offenen Aufträge — richte neue Aufträge im Kanban ein.';
  })();

  return (
    <>
      <div className="mb-6">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">{gruss(clock)}</h1>
            <p className="mt-1 text-muted-foreground text-sm">{kontextZeile}</p>
          </div>
          <button
            onClick={() => { setAuftraegeDefaults(undefined); setEditingAuftrag(undefined); setAuftraegeDialogOpen(true); }}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shrink-0"
          >
            <IconClipboardList size={16} className="shrink-0" />
            Neuer Auftrag
          </button>
        </div>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaelligeRechnungen.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: 'Rechnung anzeigen',
                onClick: () => {
                  const r = ueberfaelligeRechnungen[0];
                  const enriched = enrichedRechnungen.find(e => e.record_id === r.record_id);
                  if (enriched) overlay.replace({ type: 'rechnung', record: enriched });
                },
              }}
            >
              <b>{namen(ueberfaelligeRechnungen.map(r => r.auftragName || r.fields.rechnungsnummer || ''))}</b>
              {' '}— {ueberfaelligeRechnungen.length === 1 ? 'Rechnung' : `${ueberfaelligeRechnungen.length} Rechnungen`} überfällig.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Offen"
              value={enrichedAuftraege.filter(a => lookupKey(a.fields.status) === 'offen').length}
              icon={<IconClipboardList size={16} className="shrink-0" />}
              tone="default"
            />
            <StatStripItem
              title="In Bearbeitung"
              value={inBearbeitung.length}
              icon={<IconTools size={16} className="shrink-0" />}
              tone={inBearbeitung.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Heute fällig"
              value={heuteOderUeberfaellig.length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={heuteOderUeberfaellig.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Heute fertig"
              value={abgeschlossenHeute.length}
              icon={<IconCheck size={16} className="shrink-0" />}
              tone={abgeschlossenHeute.length > 0 ? 'success' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            columns={STATUS_COLUMNS}
            defaultCollapsed={['storniert', 'abgeschlossen']}
            cards={kanbanCards}
            onCardClick={card => {
              const id = card.id.split(':')[1];
              const found = enrichedAuftraege.find(a => a.record_id === id);
              if (found) overlay.replace({ type: 'auftrag', record: found });
            }}
            onCardMove={handleCardMove}
            onAddCard={column => {
              setAuftraegeDefaults({ status: column });
              setEditingAuftrag(undefined);
              setAuftraegeDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig & überfällig"
              items={heuteOderUeberfaellig.map(a => {
                const isoDate = a.fields.fertigstellungsdatum;
                const isOverdue = isoDate
                  ? (() => { try { return isBefore(parseISO(isoDate), parseISO(today)); } catch { return false; } })()
                  : false;
                return {
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? '—',
                  secondLine: (
                    <>
                      <span className={`font-medium ${isOverdue ? 'text-destructive' : 'text-warning'}`}>
                        {isOverdue ? 'Überfällig' : 'Heute fällig'}
                      </span>
                      {a.kundeName && (
                        <span className="text-muted-foreground"> · {a.kundeName}</span>
                      )}
                    </>
                  ),
                  action: {
                    label: '→ Weiter',
                    onClick: () => advanceStatus(a),
                  },
                };
              })}
              onItemClick={id => {
                const found = enrichedAuftraege.find(a => a.record_id === id);
                if (found) overlay.replace({ type: 'auftrag', record: found });
              }}
              empty={{
                text: naechsteAblaufende
                  ? `Nächster Auftrag: ${naechsteAblaufende.fields.auftragsnummer}`
                  : 'Alles im Zeitplan — keine Aufträge fällig.',
                action: {
                  label: 'Neuer Auftrag',
                  onClick: () => { setAuftraegeDefaults(undefined); setAuftraegeDialogOpen(true); },
                },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={enrichedRechnungen
                .filter(r => {
                  const s = lookupKey(r.fields.zahlungsstatus);
                  return s === 'offen' || s === 'ueberfaellig' || s === 'teilweise_bezahlt';
                })
                .sort((a, b) => (a.fields.faelligkeitsdatum ?? '').localeCompare(b.fields.faelligkeitsdatum ?? ''))
                .slice(0, 8)
                .map(r => {
                  const isUeberfaellig = lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig';
                  const betrag = r.fields.betrag_brutto ?? r.fields.betrag_netto;
                  return {
                    id: r.record_id,
                    title: r.fields.rechnungsnummer ?? '—',
                    secondLine: (
                      <>
                        <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {r.fields.zahlungsstatus?.label ?? '—'}
                        </span>
                        {betrag != null && (
                          <span className="text-muted-foreground"> · {betrag.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}</span>
                        )}
                        {r.fields.faelligkeitsdatum && (
                          <span className="text-muted-foreground"> · fällig {formatDate(r.fields.faelligkeitsdatum)}</span>
                        )}
                      </>
                    ),
                    action: {
                      label: 'Bezahlt',
                      onClick: async () => {
                        const snap = r.fields.zahlungsstatus;
                        const newStatus = { key: 'bezahlt', label: 'Bezahlt' };
                        await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                        undoToast(`Rechnung ${r.fields.rechnungsnummer ?? ''} als bezahlt markiert`, async () => {
                          await LivingAppsService.updateRechnungenEntry(r.record_id, {
                            zahlungsstatus: typeof snap === 'object' && snap && 'key' in snap ? (snap as { key: string }).key : (snap as unknown as string),
                          });
                          await fetchAll();
                        });
                        await fetchAll();
                        void newStatus;
                      },
                    },
                  };
                })}
              onItemClick={id => {
                const found = enrichedRechnungen.find(r => r.record_id === id);
                if (found) overlay.replace({ type: 'rechnung', record: found });
              }}
              empty={{
                text: 'Keine offenen Rechnungen — alle bezahlt.',
                action: {
                  label: 'Rechnung erstellen',
                  onClick: () => { setRechnungDefaults(undefined); setRechnungDialogOpen(true); },
                },
              }}
            />
          </>
        }
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftraegeDialogOpen}
        onClose={() => { setAuftraegeDialogOpen(false); setEditingAuftrag(undefined); setAuftraegeDefaults(undefined); }}
        onSubmit={async (fields) => {
          if (editingAuftrag) {
            await LivingAppsService.updateAuftraegeEntry(editingAuftrag.record_id, fields as Parameters<typeof LivingAppsService.updateAuftraegeEntry>[1]);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields as Parameters<typeof LivingAppsService.createAuftraegeEntry>[0]);
          }
          await fetchAll();
        }}
        defaultValues={editingAuftrag?.fields ?? auftraegeDefaults}
        recordId={editingAuftrag?.record_id}
        kundenList={kunden}
        fahrzeugeList={fahrzeuge}
        mitarbeiterList={mitarbeiter}
        enablePhotoScan={AI_PHOTO_SCAN['Auftraege']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Auftraege']}
      />

      <RechnungenDialog
        open={rechnungDialogOpen}
        onClose={() => { setRechnungDialogOpen(false); setEditingRechnung(undefined); setRechnungDefaults(undefined); }}
        onSubmit={async (fields) => {
          if (editingRechnung) {
            await LivingAppsService.updateRechnungenEntry(editingRechnung.record_id, fields as Parameters<typeof LivingAppsService.updateRechnungenEntry>[1]);
          } else {
            await LivingAppsService.createRechnungenEntry(fields as Parameters<typeof LivingAppsService.createRechnungenEntry>[0]);
          }
          await fetchAll();
        }}
        defaultValues={editingRechnung?.fields ?? rechnungDefaults}
        recordId={editingRechnung?.record_id}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => { setFahrzeugDialogOpen(false); setEditingFahrzeug(undefined); setFahrzeugDefaults(undefined); }}
        onSubmit={async (fields) => {
          if (editingFahrzeug) {
            await LivingAppsService.updateFahrzeugeEntry(editingFahrzeug.record_id, fields as Parameters<typeof LivingAppsService.updateFahrzeugeEntry>[1]);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields as Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0]);
          }
          await fetchAll();
        }}
        defaultValues={editingFahrzeug?.fields ?? fahrzeugDefaults}
        recordId={editingFahrzeug?.record_id}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />

      {/* Record overlays */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const r = top.record as EnrichedAuftraege;
            return (
              <>
                <RecordHeader
                  title={r.fields.auftragsnummer ?? 'Auftrag'}
                  subtitle={r.kundeName || r.fahrzeugName || undefined}
                  badges={
                    r.fields.status ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {r.fields.status.label}
                      </span>
                    ) : undefined
                  }
                />
                <AuftraegeDetails
                  record={r}
                  kundenList={kunden}
                  fahrzeugeList={fahrzeuge}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenKunden={k => overlay.push({ type: 'kunde', record: k })}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', record: f })}
                  onOpenRechnungen={rec => {
                    const enriched = enrichedRechnungen.find(e => e.record_id === rec.record_id);
                    if (enriched) overlay.push({ type: 'rechnung', record: enriched });
                  }}
                  onAddRechnungen={() => {
                    setRechnungDefaults({ auftrag: r.record_id });
                    setEditingRechnung(undefined);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const r = top.record as EnrichedRechnungen;
            return (
              <>
                <RecordHeader
                  title={r.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={r.auftragName || undefined}
                  badges={
                    r.fields.zahlungsstatus ? (
                      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                        lookupKey(r.fields.zahlungsstatus) === 'bezahlt' ? 'bg-success/10 text-success' :
                        lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ? 'bg-destructive/10 text-destructive' :
                        'bg-muted text-muted-foreground'
                      }`}>
                        {r.fields.zahlungsstatus.label}
                      </span>
                    ) : undefined
                  }
                />
                <RechnungenDetails
                  record={r}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => {
                    const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id);
                    if (enriched) overlay.push({ type: 'auftrag', record: enriched });
                  }}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = top.record as import('@/types/app').Fahrzeuge;
            return (
              <>
                <RecordHeader
                  title={f.fields.kennzeichen ?? 'Fahrzeug'}
                  subtitle={[f.fields.marke, f.fields.modell, f.fields.baujahr?.toString()].filter(Boolean).join(' ')}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  auftraegeList={auftraege}
                  onOpenKunden={k => overlay.push({ type: 'kunde', record: k })}
                  onOpenAuftraege={a => {
                    const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id);
                    if (enriched) overlay.push({ type: 'auftrag', record: enriched });
                  }}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ fahrzeug: f.record_id });
                    setEditingAuftrag(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const k = top.record as import('@/types/app').Kunden;
            return (
              <>
                <RecordHeader
                  title={[k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || 'Kunde'}
                  subtitle={k.fields.email || k.fields.telefon || undefined}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  auftraegeList={auftraege}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', record: f })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: k.record_id });
                    setEditingFahrzeug(undefined);
                    setFahrzeugDialogOpen(true);
                  }}
                  onOpenAuftraege={a => {
                    const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id);
                    if (enriched) overlay.push({ type: 'auftrag', record: enriched });
                  }}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults({ kunde: k.record_id });
                    setEditingAuftrag(undefined);
                    setAuftraegeDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter') {
            const m = top.record as import('@/types/app').Mitarbeiter;
            return (
              <>
                <RecordHeader
                  title={[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || 'Mitarbeiter'}
                  subtitle={m.fields.position?.label || undefined}
                />
                <MitarbeiterDetails
                  record={m}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => {
                    const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id);
                    if (enriched) overlay.push({ type: 'auftrag', record: enriched });
                  }}
                  onAddAuftraege={() => {
                    setAuftraegeDefaults(undefined);
                    setEditingAuftrag(undefined);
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
            const r = top.record as EnrichedAuftraege;
            const ORDER = ['offen', 'in_bearbeitung', 'warten_auf_teile', 'abgeschlossen'];
            const cur = lookupKey(r.fields.status) ?? 'offen';
            const idx = ORDER.indexOf(cur);
            if (idx === -1 || idx >= ORDER.length - 1) return undefined;
            const nextKey = ORDER[idx + 1];
            const nextLabel = STATUS_COLUMNS.find(c => c.key === nextKey)?.label ?? nextKey;
            return {
              label: `→ ${nextLabel}`,
              onClick: () => advanceStatus(r),
            };
          }
          if (top.type === 'rechnung') {
            const r = top.record as EnrichedRechnungen;
            if (lookupKey(r.fields.zahlungsstatus) !== 'bezahlt' && lookupKey(r.fields.zahlungsstatus) !== 'storniert') {
              return {
                label: 'Als bezahlt markieren',
                onClick: async () => {
                  await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                  undoToast(`Rechnung ${r.fields.rechnungsnummer ?? ''} als bezahlt markiert`);
                  await fetchAll();
                },
              };
            }
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const r = top.record as EnrichedAuftraege;
            setEditingAuftrag(r);
            setAuftraegeDefaults(undefined);
            setAuftraegeDialogOpen(true);
          } else if (top.type === 'rechnung') {
            const r = top.record as EnrichedRechnungen;
            setEditingRechnung(r);
            setRechnungDefaults(undefined);
            setRechnungDialogOpen(true);
          } else if (top.type === 'fahrzeug') {
            const f = top.record as import('@/types/app').Fahrzeuge;
            setEditingFahrzeug(f);
            setFahrzeugDefaults(undefined);
            setFahrzeugDialogOpen(true);
          }
        }}
      />
    </>
  );
}
