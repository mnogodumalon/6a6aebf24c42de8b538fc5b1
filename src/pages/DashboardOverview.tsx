import { useState, useMemo, useCallback } from 'react';
import { format, parseISO, isBefore, isToday } from 'date-fns';
import { de } from 'date-fns/locale';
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
import { MitarbeiterDetails } from '@/components/details/MitarbeiterDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import { type AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { type RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { type FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import {
  IconAlertTriangle,
  IconTool,
  IconClock,
  IconFileInvoice,
  IconPlus,
} from '@tabler/icons-react';

// ─── Overlay union type ────────────────────────────────────────────────────
type OverlayItem =
  | { type: 'auftrag'; id: string }
  | { type: 'rechnung'; id: string }
  | { type: 'fahrzeug'; id: string }
  | { type: 'kunde'; id: string }
  | { type: 'mitarbeiter'; id: string };

// ─── Kanban columns ────────────────────────────────────────────────────────
const AUFTRAG_COLUMNS: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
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

export default function DashboardOverview() {
  const {
    kunden, fahrzeuge, mitarbeiter, auftraege, rechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    setAuftraege,
    loading, error, fetchAll,
  } = useDashboardData();

  const clock = useClock();
  const overlay = useRecordOverlayStack<OverlayItem>();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  // Dialog state
  const [auftragDialogOpen, setAuftragDialogOpen] = useState(false);
  const [auftragDefaults, setAuftragDefaults] = useState<AuftraegeDialogDefaults | undefined>(undefined);
  const [editingAuftrag, setEditingAuftrag] = useState<Auftraege | null>(null);

  const [rechnungDialogOpen, setRechnungDialogOpen] = useState(false);
  const [rechnungDefaults, setRechnungDefaults] = useState<RechnungenDialogDefaults | undefined>(undefined);
  const [editingRechnung, setEditingRechnung] = useState<Rechnungen | null>(null);

  const [fahrzeugDialogOpen, setFahrzeugDialogOpen] = useState(false);
  const [fahrzeugDefaults, setFahrzeugDefaults] = useState<FahrzeugeDialogDefaults | undefined>(undefined);
  const [editingFahrzeug, setEditingFahrzeug] = useState<Fahrzeuge | null>(null);

  // ─── Derived data (all before early returns) ──────────────────────────────
  const today = format(clock, 'yyyy-MM-dd');

  const activeAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => lookupKey(a.fields.status) !== 'storniert'),
    [enrichedAuftraege],
  );

  const ueberfaelligAuftraege = useMemo(
    () =>
      activeAuftraege.filter(a => {
        const fert = a.fields.fertigstellungsdatum;
        const status = lookupKey(a.fields.status);
        if (!fert || status === 'abgeschlossen') return false;
        return isBefore(parseISO(fert), parseISO(today));
      }),
    [activeAuftraege, today],
  );

  const heuteAuftraege = useMemo(
    () =>
      activeAuftraege.filter(a => {
        const fert = a.fields.fertigstellungsdatum;
        return fert && fert.slice(0, 10) === today && lookupKey(a.fields.status) !== 'abgeschlossen';
      }),
    [activeAuftraege, today],
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => lookupKey(r.fields.zahlungsstatus) === 'offen' || lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig'),
    [enrichedRechnungen],
  );

  const ueberfaelligRechnungen = useMemo(
    () =>
      enrichedRechnungen.filter(r => {
        const fael = r.fields.faelligkeitsdatum;
        const zs = lookupKey(r.fields.zahlungsstatus);
        if (!fael || zs === 'bezahlt' || zs === 'storniert') return false;
        return isBefore(parseISO(fael), parseISO(today));
      }),
    [enrichedRechnungen, today],
  );

  const inBearbeitung = useMemo(
    () => activeAuftraege.filter(a => lookupKey(a.fields.status) === 'in_bearbeitung'),
    [activeAuftraege],
  );

  const kanbanCards = useMemo<KanbanCard[]>(
    () =>
      enrichedAuftraege.map(a => {
        const status = lookupKey(a.fields.status) ?? AUFTRAG_COLUMNS[0]?.key ?? '';
        return {
          id: `auftrag:${a.record_id}`,
          column: status,
          title: a.kundeName || a.fields.auftragsnummer || 'Auftrag',
          subtitle: a.fahrzeugName
            ? `${a.fahrzeugName}${a.fields.fertigstellungsdatum ? ' · bis ' + formatDate(a.fields.fertigstellungsdatum) : ''}`
            : a.fields.fertigstellungsdatum
            ? 'bis ' + formatDate(a.fields.fertigstellungsdatum)
            : undefined,
          tone: toneForStatus(status),
        };
      }),
    [enrichedAuftraege],
  );

  // ─── Advance helper (optimistic status write) ────────────────────────────
  const advanceAuftrag = useCallback(
    async (a: EnrichedAuftraege, newStatus: string, newLabel: string) => {
      const prev = a.fields.status;
      setAuftraege(list =>
        list.map(x =>
          x.record_id === a.record_id
            ? { ...x, fields: { ...x.fields, status: { key: newStatus, label: newLabel } } }
            : x,
        ),
      );
      undoToast(`Auftrag als „${newLabel}" markiert`, async () => {
        setAuftraege(list =>
          list.map(x => (x.record_id === a.record_id ? { ...x, fields: { ...x.fields, status: prev } } : x)),
        );
        await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: lookupKey(prev) });
      });
      try {
        await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: newStatus });
      } catch {
        fetchAll();
      }
    },
    [setAuftraege, fetchAll],
  );

  const moveCard = useCallback(
    async (cardId: string, newColumn: string) => {
      const rid = cardId.split(':')[1];
      if (!rid) return;
      const col = AUFTRAG_COLUMNS.find(c => c.key === newColumn);
      const label = col?.label ?? newColumn;
      const prev = auftraege.find(a => a.record_id === rid)?.fields.status;
      setAuftraege(list =>
        list.map(a =>
          a.record_id === rid
            ? { ...a, fields: { ...a.fields, status: { key: newColumn, label } } }
            : a,
        ),
      );
      undoToast(`Status auf „${label}" gesetzt`, async () => {
        setAuftraege(list =>
          list.map(a => (a.record_id === rid ? { ...a, fields: { ...a.fields, status: prev } } : a)),
        );
        await LivingAppsService.updateAuftraegeEntry(rid, { status: lookupKey(prev) });
      });
      try {
        await LivingAppsService.updateAuftraegeEntry(rid, { status: newColumn });
      } catch {
        fetchAll();
      }
    },
    [setAuftraege, auftraege, fetchAll],
  );

  // ─── Context line ─────────────────────────────────────────────────────────
  const contextLine = useMemo(() => {
    if (inBearbeitung.length === 0 && ueberfaelligAuftraege.length === 0) {
      return 'Keine aktiven Aufträge — alles ruhig in der Werkstatt.';
    }
    const parts: string[] = [];
    if (inBearbeitung.length > 0) {
      const names = namen(inBearbeitung.map(a => a.kundeName || a.fields.auftragsnummer || ''));
      parts.push(`${names} ${inBearbeitung.length === 1 ? 'ist' : 'sind'} in Bearbeitung`);
    }
    if (ueberfaelligAuftraege.length > 0) {
      parts.push(`${ueberfaelligAuftraege.length} Auftrag${ueberfaelligAuftraege.length > 1 ? 'räge' : ''} überfällig`);
    }
    return parts.join(' · ') + '.';
  }, [inBearbeitung, ueberfaelligAuftraege]);

  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Plain derivations only below ───────────────────────────────────────

  // Find overlay records
  const overlayTop = overlay.top;
  const overlayAuftrag = overlayTop?.type === 'auftrag' ? auftraege.find(a => a.record_id === overlayTop.id) : undefined;
  const overlayRechnung = overlayTop?.type === 'rechnung' ? rechnungen.find(r => r.record_id === overlayTop.id) : undefined;
  const overlayFahrzeug = overlayTop?.type === 'fahrzeug' ? fahrzeuge.find(f => f.record_id === overlayTop.id) : undefined;
  const overlayKunde = overlayTop?.type === 'kunde' ? kunden.find(k => k.record_id === overlayTop.id) : undefined;
  const overlayMitarbeiter = overlayTop?.type === 'mitarbeiter' ? mitarbeiter.find(m => m.record_id === overlayTop.id) : undefined;

  const nextStatus = (a: Auftraege) => {
    const s = lookupKey(a.fields.status);
    if (s === 'offen') return { key: 'in_bearbeitung', label: 'In Bearbeitung' };
    if (s === 'in_bearbeitung') return { key: 'abgeschlossen', label: 'Abgeschlossen' };
    if (s === 'warten_auf_teile') return { key: 'in_bearbeitung', label: 'In Bearbeitung' };
    return null;
  };

  return (
    <>
      {/* Page header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold text-foreground truncate">
            {gruss(clock)} Werkstattverwaltung
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">{contextLine}</p>
        </div>
        <button
          className="flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 shrink-0"
          onClick={() => { setAuftragDefaults(undefined); setEditingAuftrag(null); setAuftragDialogOpen(true); }}
        >
          <IconPlus size={16} className="shrink-0" />
          Neuer Auftrag
        </button>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          ueberfaelligAuftraege.length > 0 ? (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: `Auftrag annehmen`,
                onClick: () => {
                  const a = ueberfaelligAuftraege[0];
                  const next = nextStatus(a);
                  if (next) advanceAuftrag(a as EnrichedAuftraege, next.key, next.label);
                  else overlay.replace({ type: 'auftrag', id: a.record_id });
                },
              }}
            >
              <b>{namen(ueberfaelligAuftraege.map(a => (a as EnrichedAuftraege).kundeName || a.fields.auftragsnummer || ''))}</b>
              {' '}
              {ueberfaelligAuftraege.length === 1 ? 'hat einen überfälligen Auftrag' : `haben ${ueberfaelligAuftraege.length} überfällige Aufträge`}
              {ueberfaelligAuftraege[0]?.fields.fertigstellungsdatum
                ? ` — fällig war ${formatDate(ueberfaelligAuftraege[0].fields.fertigstellungsdatum)}`
                : ''}.
            </HeroBanner>
          ) : undefined
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="Aktive Aufträge"
              value={activeAuftraege.filter(a => lookupKey(a.fields.status) !== 'abgeschlossen').length}
              icon={<IconTool size={16} />}
              tone="default"
            />
            <StatStripItem
              title="In Bearbeitung"
              value={inBearbeitung.length}
              icon={<IconClock size={16} />}
              tone={inBearbeitung.length > 0 ? 'primary' : 'default'}
            />
            <StatStripItem
              title="Heute fällig"
              value={heuteAuftraege.length}
              icon={<IconAlertTriangle size={16} />}
              tone={heuteAuftraege.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconFileInvoice size={16} />}
              tone={ueberfaelligRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            cards={kanbanCards}
            columns={AUFTRAG_COLUMNS}
            defaultCollapsed={['storniert']}
            onCardClick={card => overlay.replace({ type: 'auftrag', id: card.id.split(':')[1] })}
            onCardMove={moveCard}
            onAddCard={column => {
              setAuftragDefaults({ status: column });
              setEditingAuftrag(null);
              setAuftragDialogOpen(true);
            }}
          />
        }
        aside={
          <>
            <WorkList
              title="Heute fällig & überfällig"
              items={[...ueberfaelligAuftraege, ...heuteAuftraege]
                .filter((a, i, arr) => arr.findIndex(x => x.record_id === a.record_id) === i)
                .slice(0, 8)
                .map(a => {
                  const ea = a as EnrichedAuftraege;
                  const isUeberfaellig = ueberfaelligAuftraege.some(u => u.record_id === a.record_id);
                  const next = nextStatus(a);
                  return {
                    id: a.record_id,
                    title: ea.kundeName || a.fields.auftragsnummer || 'Auftrag',
                    secondLine: (
                      <>
                        <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-warning'}`}>
                          {isUeberfaellig ? 'Überfällig' : 'Heute fällig'}
                        </span>
                        {ea.fahrzeugName && (
                          <span className="text-muted-foreground"> · {ea.fahrzeugName}</span>
                        )}
                        {a.fields.fertigstellungsdatum && (
                          <span className="text-muted-foreground"> · {formatDate(a.fields.fertigstellungsdatum)}</span>
                        )}
                      </>
                    ),
                    action: next
                      ? { label: `→ ${next.label}`, onClick: () => advanceAuftrag(ea, next.key, next.label) }
                      : undefined,
                  };
                })}
              onItemClick={id => overlay.replace({ type: 'auftrag', id })}
              empty={{
                text: 'Alles im Zeitplan — keine Aufträge heute fällig',
                action: { label: 'Neuer Auftrag', onClick: () => setAuftragDialogOpen(true) },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={offeneRechnungen
                .sort((a, b) => {
                  const fa = a.fields.faelligkeitsdatum ?? '';
                  const fb = b.fields.faelligkeitsdatum ?? '';
                  return fa < fb ? -1 : fa > fb ? 1 : 0;
                })
                .slice(0, 6)
                .map(r => {
                  const er = r as EnrichedRechnungen;
                  const isUeberfaellig = lookupKey(r.fields.zahlungsstatus) === 'ueberfaellig' ||
                    (r.fields.faelligkeitsdatum ? isBefore(parseISO(r.fields.faelligkeitsdatum), parseISO(today)) : false);
                  return {
                    id: r.record_id,
                    title: er.auftragName || r.fields.rechnungsnummer || 'Rechnung',
                    secondLine: (
                      <>
                        <span className={`font-medium ${isUeberfaellig ? 'text-destructive' : 'text-muted-foreground'}`}>
                          {isUeberfaellig ? 'Überfällig' : 'Offen'}
                        </span>
                        {r.fields.betrag_brutto != null && (
                          <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)}</span>
                        )}
                        {r.fields.faelligkeitsdatum && (
                          <span className="text-muted-foreground"> · fällig {formatDate(r.fields.faelligkeitsdatum)}</span>
                        )}
                      </>
                    ),
                    action: {
                      label: '✓ Bezahlt',
                      onClick: () => {
                        const prev = r.fields.zahlungsstatus;
                        LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' })
                          .then(() => fetchAll())
                          .catch(() => fetchAll());
                        undoToast('Rechnung als bezahlt markiert', async () => {
                          await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: lookupKey(prev) });
                          fetchAll();
                        });
                      },
                    },
                  };
                })}
              onItemClick={id => overlay.replace({ type: 'rechnung', id })}
              empty={{
                text: 'Keine offenen Rechnungen',
                action: { label: 'Neue Rechnung', onClick: () => { setRechnungDefaults(undefined); setRechnungDialogOpen(true); } },
              }}
            />
          </>
        }
      />

      {/* ─── Overlay host ─────────────────────────────────────────────────── */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag' && overlayAuftrag) {
            return (
              <>
                <RecordHeader
                  title={(overlayAuftrag as EnrichedAuftraege).kundeName || overlayAuftrag.fields.auftragsnummer || 'Auftrag'}
                  subtitle={overlayAuftrag.fields.status?.label}
                  actions={
                    <button
                      className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
                      onClick={() => {
                        setEditingAuftrag(overlayAuftrag);
                        setAuftragDefaults(overlayAuftrag.fields as AuftraegeDialogDefaults);
                        setAuftragDialogOpen(true);
                      }}
                    >
                      Bearbeiten
                    </button>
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
                    setRechnungDefaults({ auftrag: overlayAuftrag.record_id });
                    setEditingRechnung(null);
                    setRechnungDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'rechnung' && overlayRechnung) {
            return (
              <>
                <RecordHeader
                  title={overlayRechnung.fields.rechnungsnummer || 'Rechnung'}
                  subtitle={overlayRechnung.fields.zahlungsstatus?.label}
                  actions={
                    <button
                      className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
                      onClick={() => {
                        setEditingRechnung(overlayRechnung);
                        setRechnungDefaults(overlayRechnung.fields as RechnungenDialogDefaults);
                        setRechnungDialogOpen(true);
                      }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <RechnungenDetails
                  record={overlayRechnung}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug' && overlayFahrzeug) {
            return (
              <>
                <RecordHeader
                  title={overlayFahrzeug.fields.kennzeichen || 'Fahrzeug'}
                  subtitle={[overlayFahrzeug.fields.marke, overlayFahrzeug.fields.modell].filter(Boolean).join(' ')}
                  actions={
                    <button
                      className="rounded-md border border-input bg-background px-3 py-1.5 text-xs font-medium hover:bg-accent"
                      onClick={() => {
                        setEditingFahrzeug(overlayFahrzeug);
                        setFahrzeugDefaults(overlayFahrzeug.fields as FahrzeugeDialogDefaults);
                        setFahrzeugDialogOpen(true);
                      }}
                    >
                      Bearbeiten
                    </button>
                  }
                />
                <FahrzeugeDetails
                  record={overlayFahrzeug}
                  kundenList={kunden}
                  onOpenKunden={k => overlay.push({ type: 'kunde', id: k.record_id })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ fahrzeug: overlayFahrzeug.record_id });
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde' && overlayKunde) {
            return (
              <>
                <RecordHeader
                  title={[overlayKunde.fields.vorname, overlayKunde.fields.nachname].filter(Boolean).join(' ') || 'Kunde'}
                  subtitle={overlayKunde.fields.telefon || overlayKunde.fields.email}
                />
                <KundenDetails
                  record={overlayKunde}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={f => overlay.push({ type: 'fahrzeug', id: f.record_id })}
                  onAddFahrzeuge={() => {
                    setFahrzeugDefaults({ kunde: overlayKunde.record_id });
                    setEditingFahrzeug(null);
                    setFahrzeugDialogOpen(true);
                  }}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({ kunde: overlayKunde.record_id });
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          if (top.type === 'mitarbeiter' && overlayMitarbeiter) {
            return (
              <>
                <RecordHeader
                  title={[overlayMitarbeiter.fields.vorname, overlayMitarbeiter.fields.nachname].filter(Boolean).join(' ') || 'Mitarbeiter'}
                  subtitle={overlayMitarbeiter.fields.position?.label}
                />
                <MitarbeiterDetails
                  record={overlayMitarbeiter}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', id: a.record_id })}
                  onAddAuftraege={() => {
                    setAuftragDefaults({});
                    setEditingAuftrag(null);
                    setAuftragDialogOpen(true);
                  }}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag' && overlayAuftrag) {
            const next = nextStatus(overlayAuftrag);
            if (!next) return undefined;
            return {
              label: `→ ${next.label}`,
              onClick: () => advanceAuftrag(overlayAuftrag as EnrichedAuftraege, next.key, next.label),
            };
          }
          if (top.type === 'rechnung' && overlayRechnung) {
            const zs = lookupKey(overlayRechnung.fields.zahlungsstatus);
            if (zs === 'bezahlt' || zs === 'storniert') return undefined;
            return {
              label: '✓ Als bezahlt markieren',
              onClick: () => {
                const prev = overlayRechnung.fields.zahlungsstatus;
                LivingAppsService.updateRechnungenEntry(overlayRechnung.record_id, { zahlungsstatus: 'bezahlt' })
                  .then(() => fetchAll())
                  .catch(() => fetchAll());
                undoToast('Rechnung als bezahlt markiert', async () => {
                  await LivingAppsService.updateRechnungenEntry(overlayRechnung.record_id, { zahlungsstatus: lookupKey(prev) });
                  fetchAll();
                });
              },
            };
          }
          return undefined;
        }}
      />

      {/* ─── Dialogs ───────────────────────────────────────────────────────── */}
      <AuftraegeDialog
        open={auftragDialogOpen}
        onClose={() => { setAuftragDialogOpen(false); setEditingAuftrag(null); }}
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
        open={rechnungDialogOpen}
        onClose={() => { setRechnungDialogOpen(false); setEditingRechnung(null); }}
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

      <FahrzeugeDialog
        open={fahrzeugDialogOpen}
        onClose={() => { setFahrzeugDialogOpen(false); setEditingFahrzeug(null); }}
        onSubmit={async fields => {
          if (editingFahrzeug) {
            await LivingAppsService.updateFahrzeugeEntry(editingFahrzeug.record_id, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugDefaults}
        recordId={editingFahrzeug?.record_id}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />
    </>
  );
}
