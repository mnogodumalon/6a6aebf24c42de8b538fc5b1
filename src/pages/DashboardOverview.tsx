import { useState, useMemo, useCallback } from 'react';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichFahrzeuge, enrichAuftraege, enrichRechnungen } from '@/lib/enrich';
import type { EnrichedAuftraege } from '@/types/enriched';
import type { Kunden, Fahrzeuge, Mitarbeiter, Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { formatDate, formatCurrency } from '@/lib/formatters';
import { DashboardSkeleton, DashboardError } from '@/components/DashboardStates';
import { DashboardGrid } from '@/components/DashboardGrid';
import { StatStrip, StatStripItem } from '@/components/StatCard';
import { WorkList } from '@/components/WorkList';
import { HeroBanner } from '@/components/HeroBanner';
import { KanbanWidget } from '@/components/widgets/KanbanWidget';
import type { KanbanCard, KanbanColumn } from '@/components/widgets/KanbanWidget';
import {
  useRecordOverlayStack,
  RecordOverlayHost,
  RecordHeader,
} from '@/components/widgets/RecordView';
import { AuftraegeDetails } from '@/components/details/AuftraegeDetails';
import { KundenDetails } from '@/components/details/KundenDetails';
import { FahrzeugeDetails } from '@/components/details/FahrzeugeDetails';
import { RechnungenDetails } from '@/components/details/RechnungenDetails';
import { AuftraegeDialog } from '@/components/dialogs/AuftraegeDialog';
import type { AuftraegeDialogDefaults } from '@/components/dialogs/AuftraegeDialog';
import { KundenDialog } from '@/components/dialogs/KundenDialog';
import { FahrzeugeDialog } from '@/components/dialogs/FahrzeugeDialog';
import type { FahrzeugeDialogDefaults } from '@/components/dialogs/FahrzeugeDialog';
import { RechnungenDialog } from '@/components/dialogs/RechnungenDialog';
import type { RechnungenDialogDefaults } from '@/components/dialogs/RechnungenDialog';
import { AI_PHOTO_SCAN, AI_PHOTO_LOCATION } from '@/config/ai-features';
import { useClock, gruss, namen, undoToast } from '@/lib/polish';
import { format } from 'date-fns';
import {
  IconAlertTriangle,
  IconPlus,
  IconCheck,
  IconClock,
  IconReceipt,
  IconTool,
  IconCar,
  IconUsers,
} from '@tabler/icons-react';

type OverlayItem =
  | { type: 'auftrag'; record: Auftraege }
  | { type: 'kunde'; record: Kunden }
  | { type: 'fahrzeug'; record: Fahrzeuge }
  | { type: 'rechnung'; record: Rechnungen };

export default function DashboardOverview() {
  const clock = useClock();

  const {
    kunden, setKunden,
    fahrzeuge, setFahrzeuge,
    mitarbeiter, setMitarbeiter,
    auftraege, setAuftraege,
    rechnungen, setRechnungen,
    kundenMap, fahrzeugeMap, mitarbeiterMap, auftraegeMap,
    loading, error, fetchAll,
  } = useDashboardData();

  const enrichedFahrzeuge = enrichFahrzeuge(fahrzeuge, { kundenMap });
  const enrichedAuftraege = enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap });
  const enrichedRechnungen = enrichRechnungen(rechnungen, { auftraegeMap });

  const overlay = useRecordOverlayStack<OverlayItem>();

  // Dialog state
  const [auftragDialog, setAuftragDialog] = useState<{ open: boolean; defaults?: AuftraegeDialogDefaults; recordId?: string }>({ open: false });
  const [kundenDialogOpen, setKundenDialogOpen] = useState(false);
  const [fahrzeugDialog, setFahrzeugDialog] = useState<{ open: boolean; defaults?: FahrzeugeDialogDefaults; recordId?: string }>({ open: false });
  const [rechnungDialog, setRechnungDialog] = useState<{ open: boolean; defaults?: RechnungenDialogDefaults; recordId?: string }>({ open: false });

  const heute = format(clock, 'yyyy-MM-dd');

  // Derived data
  const aktiveAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const key = a.fields.status?.key;
      return key === 'offen' || key === 'in_bearbeitung' || key === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  const ueberfaelligAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const key = a.fields.status?.key;
      if (key === 'abgeschlossen' || key === 'storniert') return false;
      return a.fields.fertigstellungsdatum != null && a.fields.fertigstellungsdatum < heute;
    }),
    [enrichedAuftraege, heute]
  );

  const ueberfaelligRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const key = r.fields.zahlungsstatus?.key;
      return (key === 'offen' || key === 'teilweise_bezahlt') &&
        r.fields.faelligkeitsdatum != null && r.fields.faelligkeitsdatum < heute;
    }),
    [enrichedRechnungen, heute]
  );

  const offeneRechnungen = useMemo(
    () => enrichedRechnungen.filter(r => {
      const key = r.fields.zahlungsstatus?.key;
      return key === 'offen' || key === 'teilweise_bezahlt' || key === 'ueberfaellig';
    }),
    [enrichedRechnungen]
  );

  const offenerBetrag = useMemo(
    () => offeneRechnungen.reduce((sum, r) => sum + (r.fields.betrag_brutto ?? 0), 0),
    [offeneRechnungen]
  );

  // Status advance helper
  const advanceAuftrag = useCallback(async (a: Auftraege) => {
    const currentKey = a.fields.status?.key;
    const nextStatus: Record<string, string> = {
      offen: 'in_bearbeitung',
      in_bearbeitung: 'abgeschlossen',
      warten_auf_teile: 'abgeschlossen',
    };
    const newKey = nextStatus[currentKey ?? ''];
    if (!newKey) return;

    const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newKey)?.label ?? newKey;
    const prevStatus = a.fields.status;

    // Optimistic update
    setAuftraege(prev => prev.map(x =>
      x.record_id === a.record_id
        ? { ...x, fields: { ...x.fields, status: { key: newKey, label: newLabel } } }
        : x
    ));

    undoToast(
      `Auftrag ${a.fields.auftragsnummer ?? ''} → ${newLabel}`,
      async () => {
        setAuftraege(prev => prev.map(x =>
          x.record_id === a.record_id
            ? { ...x, fields: { ...x.fields, status: prevStatus } }
            : x
        ));
        await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: currentKey });
      }
    );

    try {
      await LivingAppsService.updateAuftraegeEntry(a.record_id, { status: newKey });
    } catch {
      fetchAll();
    }
  }, [setAuftraege, fetchAll]);

  const nextStatusLabel = (a: Auftraege): string | null => {
    const map: Record<string, string> = {
      offen: 'In Bearbeitung',
      in_bearbeitung: 'Abgeschlossen',
      warten_auf_teile: 'Abgeschlossen',
    };
    return map[a.fields.status?.key ?? ''] ?? null;
  };

  // Context line
  const contextLine = useMemo(() => {
    if (ueberfaelligAuftraege.length > 0) {
      const names = namen(ueberfaelligAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
      return `${names} — Fertigstellung überfällig.`;
    }
    if (aktiveAuftraege.length > 0) {
      const names = namen(aktiveAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''));
      return `Aktive Aufträge: ${names}.`;
    }
    return 'Keine offenen Aufträge — alles im Zeitplan.';
  }, [ueberfaelligAuftraege, aktiveAuftraege]);

  // Kanban columns + cards
  const kanbanColumns: KanbanColumn[] = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []).map(o => ({
    key: o.key,
    label: o.label,
    tone: o.key === 'abgeschlossen' ? 'success' : o.key === 'storniert' ? 'default' : 'default',
  }));

  const kanbanCards: KanbanCard[] = useMemo(() =>
    enrichedAuftraege
      .sort((a, b) => (a.fields.eingangsdatum ?? '').localeCompare(b.fields.eingangsdatum ?? ''))
      .map(a => ({
        id: `auftrag:${a.record_id}`,
        column: a.fields.status?.key ?? '',
        title: `${a.fields.auftragsnummer ?? '—'} · ${a.kundeName || '—'}`,
        subtitle: [
          a.fahrzeugName,
          a.fields.fertigstellungsdatum ? `bis ${formatDate(a.fields.fertigstellungsdatum)}` : null,
        ].filter(Boolean).join(' · '),
        tone: (() => {
          const key = a.fields.status?.key;
          if (ueberfaelligAuftraege.some(u => u.record_id === a.record_id)) return 'destructive';
          if (key === 'in_bearbeitung') return 'primary';
          if (key === 'abgeschlossen') return 'success';
          if (key === 'warten_auf_teile') return 'warning';
          return 'default';
        })(),
      })),
    [enrichedAuftraege, ueberfaelligAuftraege]
  );

  const handleCardMove = useCallback(async (cardId: string, newColumn: string) => {
    const id = cardId.split(':')[1];
    const a = auftraege.find(x => x.record_id === id);
    if (!a) return;

    const newLabel = LOOKUP_OPTIONS['auftraege']?.['status']?.find(o => o.key === newColumn)?.label ?? newColumn;
    const prevStatus = a.fields.status;

    // Optimistic
    setAuftraege(prev => prev.map(x =>
      x.record_id === id
        ? { ...x, fields: { ...x.fields, status: { key: newColumn, label: newLabel } } }
        : x
    ));

    undoToast(
      `Status → ${newLabel}`,
      async () => {
        setAuftraege(prev => prev.map(x =>
          x.record_id === id
            ? { ...x, fields: { ...x.fields, status: prevStatus } }
            : x
        ));
        await LivingAppsService.updateAuftraegeEntry(id, { status: prevStatus?.key });
      }
    );

    try {
      await LivingAppsService.updateAuftraegeEntry(id, { status: newColumn });
    } catch {
      fetchAll();
    }
  }, [auftraege, setAuftraege, fetchAll]);

  const handleCardClick = useCallback((card: KanbanCard) => {
    const id = card.id.split(':')[1];
    const rec = auftraege.find(a => a.record_id === id);
    if (rec) overlay.replace({ type: 'auftrag', record: rec });
  }, [auftraege, overlay]);

  const handleAddCard = useCallback((column: string) => {
    setAuftragDialog({ open: true, defaults: { status: column } });
  }, []);

  // ─── Every hook goes ABOVE this line ───
  if (loading) return <DashboardSkeleton />;
  if (error) return <DashboardError error={error} onRetry={fetchAll} />;
  // ─── Below this line: plain derivations only, no hooks. ───

  // Aside: WorkList items — überfällige Aufträge + offene Rechnungen
  const faelligItems = ueberfaelligAuftraege.slice(0, 6).map(a => ({
    id: a.record_id,
    title: `${a.kundeName || '—'} — ${a.fahrzeugName || '—'}`,
    secondLine: (
      <>
        <span className="font-medium text-destructive">Überfällig</span>
        <span className="text-muted-foreground"> · bis {formatDate(a.fields.fertigstellungsdatum)}</span>
      </>
    ),
    action: nextStatusLabel(a) ? {
      label: `✓ ${nextStatusLabel(a)}`,
      onClick: () => advanceAuftrag(a),
    } : undefined,
  }));

  const rechnungItems = ueberfaelligRechnungen.slice(0, 5).map(r => ({
    id: r.record_id,
    title: `${r.fields.rechnungsnummer ?? '—'}`,
    secondLine: (
      <>
        <span className="font-medium text-warning">Ausstehend</span>
        <span className="text-muted-foreground"> · {formatCurrency(r.fields.betrag_brutto)} · bis {formatDate(r.fields.faelligkeitsdatum)}</span>
      </>
    ),
    action: {
      label: '✓ Als bezahlt',
      onClick: async () => {
        const prev = r.fields.zahlungsstatus;
        setRechnungen(prev2 => prev2.map(x =>
          x.record_id === r.record_id
            ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
            : x
        ));
        undoToast(
          `Rechnung ${r.fields.rechnungsnummer ?? ''} als bezahlt markiert`,
          async () => {
            setRechnungen(prev2 => prev2.map(x =>
              x.record_id === r.record_id
                ? { ...x, fields: { ...x.fields, zahlungsstatus: prev } }
                : x
            ));
            await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: prev?.key });
          }
        );
        try {
          await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
        } catch {
          fetchAll();
        }
      },
    },
  }));

  const firstUeberfaellig = ueberfaelligAuftraege[0];

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-foreground">{gruss(clock)}</h1>
        <p className="text-muted-foreground mt-1">{contextLine}</p>
      </div>

      <DashboardGrid
        variant="wide"
        hero={
          firstUeberfaellig && (
            <HeroBanner
              icon={<IconAlertTriangle size={18} />}
              action={{
                label: `✓ ${nextStatusLabel(firstUeberfaellig) ?? 'Weiter'}`,
                onClick: () => advanceAuftrag(firstUeberfaellig),
              }}
            >
              <b>{namen(ueberfaelligAuftraege.map(a => a.kundeName || a.fields.auftragsnummer || ''))}</b>
              {ueberfaelligAuftraege.length === 1
                ? ` — Fertigstellung war ${formatDate(firstUeberfaellig.fields.fertigstellungsdatum)}.`
                : ` — ${ueberfaelligAuftraege.length} Aufträge überfällig.`}
            </HeroBanner>
          )
        }
        kpis={
          <StatStrip>
            <StatStripItem
              title="In Bearbeitung"
              value={aktiveAuftraege.filter(a => a.fields.status?.key === 'in_bearbeitung').length}
              icon={<IconTool size={16} className="shrink-0" />}
              tone="primary"
            />
            <StatStripItem
              title="Warten auf Teile"
              value={enrichedAuftraege.filter(a => a.fields.status?.key === 'warten_auf_teile').length}
              icon={<IconClock size={16} className="shrink-0" />}
              tone={enrichedAuftraege.filter(a => a.fields.status?.key === 'warten_auf_teile').length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Offene Rechnungen"
              value={offeneRechnungen.length}
              icon={<IconReceipt size={16} className="shrink-0" />}
              tone={ueberfaelligRechnungen.length > 0 ? 'destructive' : offeneRechnungen.length > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Ausstehend"
              value={formatCurrency(offenerBetrag)}
              icon={<IconReceipt size={16} className="shrink-0" />}
              tone={offenerBetrag > 0 ? 'warning' : 'default'}
            />
            <StatStripItem
              title="Fahrzeuge"
              value={fahrzeuge.length}
              icon={<IconCar size={16} className="shrink-0" />}
            />
            <StatStripItem
              title="Kunden"
              value={kunden.length}
              icon={<IconUsers size={16} className="shrink-0" />}
            />
          </StatStrip>
        }
        primary={
          <KanbanWidget
            columns={kanbanColumns}
            cards={kanbanCards}
            onCardClick={handleCardClick}
            onCardMove={handleCardMove}
            onAddCard={handleAddCard}
            defaultCollapsed={['storniert']}
          />
        }
        aside={
          <>
            <WorkList
              title="Überfällige Aufträge"
              items={faelligItems}
              onItemClick={id => {
                const rec = auftraege.find(a => a.record_id === id);
                if (rec) overlay.replace({ type: 'auftrag', record: rec });
              }}
              empty={{
                text: 'Alle Aufträge im Zeitplan',
                action: { label: 'Neuer Auftrag', onClick: () => setAuftragDialog({ open: true }) },
              }}
            />
            <WorkList
              title="Offene Rechnungen"
              items={rechnungItems}
              onItemClick={id => {
                const rec = rechnungen.find(r => r.record_id === id);
                if (rec) overlay.replace({ type: 'rechnung', record: rec });
              }}
              empty={{
                text: 'Keine offenen Rechnungen',
                action: { label: 'Neue Rechnung', onClick: () => setRechnungDialog({ open: true }) },
              }}
            />
          </>
        }
      />

      {/* Record Overlay */}
      <RecordOverlayHost
        overlay={overlay}
        render={top => {
          if (top.type === 'auftrag') {
            const a = top.record as Auftraege;
            const enriched = enrichedAuftraege.find(e => e.record_id === a.record_id) ?? { ...a, kundeName: '', fahrzeugName: '', mitarbeiterName: '' };
            return (
              <>
                <RecordHeader
                  title={`${a.fields.auftragsnummer ?? 'Auftrag'} — ${enriched.kundeName || '—'}`}
                  subtitle={enriched.fahrzeugName || undefined}
                  badges={
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {a.fields.status?.label ?? '—'}
                    </span>
                  }
                />
                <AuftraegeDetails
                  record={a}
                  kundenList={kunden}
                  onOpenKunden={r => overlay.push({ type: 'kunde', record: r })}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={r => overlay.push({ type: 'fahrzeug', record: r })}
                  mitarbeiterList={mitarbeiter}
                  rechnungenList={rechnungen}
                  onOpenRechnungen={r => overlay.push({ type: 'rechnung', record: r })}
                  onAddRechnungen={() => {
                    setRechnungDialog({ open: true, defaults: { auftrag: a.record_id } });
                  }}
                />
              </>
            );
          }
          if (top.type === 'kunde') {
            const k = top.record as Kunden;
            return (
              <>
                <RecordHeader
                  title={`${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '—'}
                  subtitle={[k.fields.ort, k.fields.strasse].filter(Boolean).join(', ') || undefined}
                />
                <KundenDetails
                  record={k}
                  fahrzeugeList={fahrzeuge}
                  onOpenFahrzeuge={r => overlay.push({ type: 'fahrzeug', record: r })}
                  onAddFahrzeuge={() => setFahrzeugDialog({ open: true, defaults: { kunde: k.record_id } })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={r => overlay.push({ type: 'auftrag', record: r })}
                  onAddAuftraege={() => setAuftragDialog({ open: true, defaults: { kunde: k.record_id } })}
                />
              </>
            );
          }
          if (top.type === 'fahrzeug') {
            const f = top.record as Fahrzeuge;
            const enrichedF = enrichedFahrzeuge.find(e => e.record_id === f.record_id);
            return (
              <>
                <RecordHeader
                  title={`${f.fields.kennzeichen ?? '—'}`}
                  subtitle={[f.fields.marke, f.fields.modell, f.fields.baujahr].filter(Boolean).join(' · ') || undefined}
                />
                <FahrzeugeDetails
                  record={f}
                  kundenList={kunden}
                  onOpenKunden={r => overlay.push({ type: 'kunde', record: r })}
                  auftraegeList={auftraege}
                  onOpenAuftraege={r => overlay.push({ type: 'auftrag', record: r })}
                  onAddAuftraege={() => setAuftragDialog({ open: true, defaults: { fahrzeug: f.record_id } })}
                />
              </>
            );
          }
          if (top.type === 'rechnung') {
            const r = top.record as Rechnungen;
            const enrichedR = enrichedRechnungen.find(e => e.record_id === r.record_id);
            return (
              <>
                <RecordHeader
                  title={r.fields.rechnungsnummer ?? 'Rechnung'}
                  subtitle={enrichedR?.auftragName || undefined}
                  badges={
                    <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                      {r.fields.zahlungsstatus?.label ?? '—'}
                    </span>
                  }
                />
                <RechnungenDetails
                  record={r}
                  auftraegeList={auftraege}
                  onOpenAuftraege={a => overlay.push({ type: 'auftrag', record: a })}
                />
              </>
            );
          }
          return null;
        }}
        footer={top => {
          if (top.type === 'auftrag') {
            const a = top.record as Auftraege;
            const label = nextStatusLabel(a);
            if (!label) return undefined;
            return { label: `✓ ${label}`, onClick: () => advanceAuftrag(a) };
          }
          if (top.type === 'rechnung') {
            const r = top.record as Rechnungen;
            const key = r.fields.zahlungsstatus?.key;
            if (key === 'offen' || key === 'teilweise_bezahlt' || key === 'ueberfaellig') {
              return {
                label: '✓ Als bezahlt markieren',
                onClick: async () => {
                  const prev = r.fields.zahlungsstatus;
                  setRechnungen(prev2 => prev2.map(x =>
                    x.record_id === r.record_id
                      ? { ...x, fields: { ...x.fields, zahlungsstatus: { key: 'bezahlt', label: 'Bezahlt' } } }
                      : x
                  ));
                  undoToast(
                    `Rechnung ${r.fields.rechnungsnummer ?? ''} bezahlt`,
                    async () => {
                      setRechnungen(prev2 => prev2.map(x =>
                        x.record_id === r.record_id
                          ? { ...x, fields: { ...x.fields, zahlungsstatus: prev } }
                          : x
                      ));
                      await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: prev?.key });
                    }
                  );
                  try {
                    await LivingAppsService.updateRechnungenEntry(r.record_id, { zahlungsstatus: 'bezahlt' });
                  } catch {
                    fetchAll();
                  }
                  overlay.close();
                },
              };
            }
          }
          return undefined;
        }}
        onEdit={top => {
          if (top.type === 'auftrag') {
            const a = top.record as Auftraege;
            setAuftragDialog({ open: true, defaults: a.fields as AuftraegeDialogDefaults, recordId: a.record_id });
          } else if (top.type === 'kunde') {
            const k = top.record as Kunden;
            setKundenDialogOpen(true);
          } else if (top.type === 'fahrzeug') {
            const f = top.record as Fahrzeuge;
            setFahrzeugDialog({ open: true, defaults: f.fields as FahrzeugeDialogDefaults, recordId: f.record_id });
          } else if (top.type === 'rechnung') {
            const r = top.record as Rechnungen;
            setRechnungDialog({ open: true, defaults: r.fields as RechnungenDialogDefaults, recordId: r.record_id });
          }
        }}
      />

      {/* Dialogs */}
      <AuftraegeDialog
        open={auftragDialog.open}
        onClose={() => setAuftragDialog({ open: false })}
        onSubmit={async fields => {
          if (auftragDialog.recordId) {
            await LivingAppsService.updateAuftraegeEntry(auftragDialog.recordId, fields);
          } else {
            await LivingAppsService.createAuftraegeEntry(fields);
          }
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

      <FahrzeugeDialog
        open={fahrzeugDialog.open}
        onClose={() => setFahrzeugDialog({ open: false })}
        onSubmit={async fields => {
          if (fahrzeugDialog.recordId) {
            await LivingAppsService.updateFahrzeugeEntry(fahrzeugDialog.recordId, fields);
          } else {
            await LivingAppsService.createFahrzeugeEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={fahrzeugDialog.defaults}
        recordId={fahrzeugDialog.recordId}
        kundenList={kunden}
        enablePhotoScan={AI_PHOTO_SCAN['Fahrzeuge']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Fahrzeuge']}
      />

      <RechnungenDialog
        open={rechnungDialog.open}
        onClose={() => setRechnungDialog({ open: false })}
        onSubmit={async fields => {
          if (rechnungDialog.recordId) {
            await LivingAppsService.updateRechnungenEntry(rechnungDialog.recordId, fields);
          } else {
            await LivingAppsService.createRechnungenEntry(fields);
          }
          fetchAll();
        }}
        defaultValues={rechnungDialog.defaults}
        recordId={rechnungDialog.recordId}
        auftraegeList={auftraege}
        enablePhotoScan={AI_PHOTO_SCAN['Rechnungen']}
        enablePhotoLocation={AI_PHOTO_LOCATION['Rechnungen']}
      />

      {/* FAB: Neuer Auftrag */}
      <button
        onClick={() => setAuftragDialog({ open: true })}
        className="fixed bottom-6 right-6 z-[var(--z-overlay)] flex items-center gap-2 rounded-full bg-primary px-4 py-3 text-primary-foreground shadow-lg hover:bg-primary/90 transition-colors md:px-5"
        aria-label="Neuer Auftrag"
      >
        <IconPlus size={18} className="shrink-0" />
        <span className="hidden sm:inline font-medium">Neuer Auftrag</span>
      </button>
    </>
  );
}
