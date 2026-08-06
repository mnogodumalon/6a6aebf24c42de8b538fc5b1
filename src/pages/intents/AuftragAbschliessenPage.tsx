/**
 * Auftrag abschließen & Rechnung erstellen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (offen/in_bearbeitung/warten_auf_teile) →
 *        2) Abschluss bestätigen (Arbeitszeit, Ersatzteile, Fertigstellungsdatum) →
 *        3) Rechnung erstellen (Betrag, Zahlungsart, Fälligkeit) — übersprungen wenn Rechnung bereits existiert →
 *        4) Erfolgreich abgeschlossen.
 * Reads: auftraege, rechnungen, kunden (via kundenMap). Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep, StatusBadge.
 */
import { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  IconCheck,
  IconFileInvoice,
  IconAlertTriangle,
  IconTool,
} from '@tabler/icons-react';
import { IntentWizardShell, clearIntentDraft } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useIntentSubmit } from '@/hooks/useIntentSubmit';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { EnrichedAuftraege } from '@/types/enriched';
import { lookupKey, formatDate, formatCurrency } from '@/lib/formatters';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const DRAFT_KEY = 'intent:auftrag-abschliessen';

const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

type WizardState = {
  auftragId: string;
  arbeitszeit_stunden: string;
  ersatzteile: string;
  fertigstellungsdatum: string;
  interne_notizen: string;
  betrag_netto: string;
  zahlungsartKey: string;
  faelligkeitsdatum: string;
  rechnungsnotizen: string;
};

const emptyState = (): WizardState => ({
  auftragId: '',
  arbeitszeit_stunden: '',
  ersatzteile: '',
  fertigstellungsdatum: format(new Date(), 'yyyy-MM-dd'),
  interne_notizen: '',
  betrag_netto: '',
  zahlungsartKey: '',
  faelligkeitsdatum: '',
  rechnungsnotizen: '',
});

export default function AuftragAbschliessenPage() {
  const [searchParams] = useSearchParams();
  const urlAuftragId = searchParams.get('auftragId') ?? '';

  const { auftraege, rechnungen, kundenMap, loading, error, fetchAll } = useDashboardData();

  const today = format(new Date(), 'yyyy-MM-dd');

  // Determine initial step based on URL params
  const initialStep = (() => {
    const stepParam = parseInt(searchParams.get('step') ?? '1', 10);
    if (urlAuftragId && stepParam >= 2) return stepParam;
    if (urlAuftragId) return 2;
    return 1;
  })();

  const [step, setStep] = useState(initialStep);
  const [state, setState] = useState<WizardState>(() => {
    const s = emptyState();
    if (urlAuftragId) s.auftragId = urlAuftragId;
    return s;
  });

  // For chained create idempotency
  const [rechnungId, setRechnungId] = useState<string | null>(null);

  // Enrich auftraege with kundeName
  const enrichedAuftraege: EnrichedAuftraege[] = useMemo(() =>
    auftraege.map(a => {
      const kundeId = extractRecordId(a.fields.kunde);
      const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
      const kundeName = kunde
        ? [kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ') || '—'
        : '—';
      return { ...a, kundeName, fahrzeugName: '—', mitarbeiterName: '—' };
    }),
    [auftraege, kundenMap]
  );

  // Eligible: offen, in_bearbeitung, warten_auf_teile
  const eligibleAuftraege = useMemo(() =>
    enrichedAuftraege.filter(a => {
      const k = lookupKey(a.fields.status);
      return k === 'offen' || k === 'in_bearbeitung' || k === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  const selectedAuftrag = useMemo(
    () => enrichedAuftraege.find(a => a.record_id === state.auftragId) ?? null,
    [enrichedAuftraege, state.auftragId]
  );

  // Check if there is already a Rechnung for selected Auftrag
  const existingRechnung = useMemo(() => {
    if (!state.auftragId) return null;
    return rechnungen.find(r => {
      const rid = extractRecordId(r.fields.auftrag);
      return rid === state.auftragId;
    }) ?? null;
  }, [rechnungen, state.auftragId]);

  // Derived: rechnungsnummer
  const rechnungsnummer = useMemo(() => {
    const todayCount = rechnungen.filter(r => r.fields.rechnungsdatum === today).length;
    const seq = String(todayCount + 1).padStart(3, '0');
    return `RE-${today}-${seq}`;
  }, [rechnungen, today]);

  // Betrag brutto
  const betragNetto = parseFloat(state.betrag_netto) || 0;
  const betragBrutto = Math.round(betragNetto * 1.19 * 100) / 100;

  // Determine steps (skip Rechnung step if already exists)
  const skipRechnung = !!existingRechnung;
  const totalSteps = skipRechnung ? 3 : 4;
  const stepLabels = skipRechnung
    ? [{ label: 'Auftrag' }, { label: 'Abschluss' }, { label: 'Fertig' }]
    : [{ label: 'Auftrag' }, { label: 'Abschluss' }, { label: 'Rechnung' }, { label: 'Fertig' }];

  // Summary step number depends on whether Rechnung step is shown
  const summaryStep = skipRechnung ? 2 : 3;
  const successStep = skipRechnung ? 3 : 4;

  // useIntentSubmit for the update + create chain
  const { submit, submitting, error: submitError, done, reset } = useIntentSubmit(async () => {
    // Step: update Auftrag to abgeschlossen
    await LivingAppsService.updateAuftraegeEntry(state.auftragId, {
      status: 'abgeschlossen',
      arbeitszeit_stunden: state.arbeitszeit_stunden ? parseFloat(state.arbeitszeit_stunden) : undefined,
      ersatzteile: state.ersatzteile || undefined,
      fertigstellungsdatum: state.fertigstellungsdatum || today,
      interne_notizen: state.interne_notizen || undefined,
    });

    // Step: create Rechnung (only if not already existing and not skipped)
    if (!skipRechnung) {
      let rid = rechnungId;
      if (!rid) {
        const result = await LivingAppsService.createRechnungenEntry({
          rechnungsnummer,
          rechnungsdatum: today,
          betrag_netto: betragNetto,
          betrag_brutto: betragBrutto,
          zahlungsstatus: 'offen',
          zahlungsart: state.zahlungsartKey || undefined,
          faelligkeitsdatum: state.faelligkeitsdatum || undefined,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, state.auftragId),
          notizen: state.rechnungsnotizen || undefined,
        });
        rid = result.record_id;
        setRechnungId(rid);
      }
    }

    clearIntentDraft(DRAFT_KEY);
    await fetchAll();
  });

  const handleReset = () => {
    setState(emptyState());
    setRechnungId(null);
    reset();
    setStep(1);
  };

  const auftragName = selectedAuftrag
    ? `${selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'} – ${selectedAuftrag.kundeName}`
    : '';

  const answers = step > 1 && selectedAuftrag
    ? [{ label: 'Auftrag', value: auftragName }]
    : undefined;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={stepLabels}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
      intro={{
        description: 'Schließt einen offenen Werkstattauftrag ab, setzt den Status auf „Abgeschlossen" und erstellt direkt die zugehörige Rechnung.',
        requirements: ['Offener oder in Bearbeitung befindlicher Auftrag', 'Nettobetrag für die Rechnung'],
      }}
      answers={answers}
      draftKey={DRAFT_KEY}
      draft={state}
      onDraftRestore={(d) => setState(d as WizardState)}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: `${a.fields.auftragsnummer ?? '—'} · ${a.kundeName}`,
            subtitle: `Eingang: ${formatDate(a.fields.eingangsdatum)}${a.fields.arbeitsbeschreibung ? ` · ${a.fields.arbeitsbeschreibung.slice(0, 60)}${a.fields.arbeitsbeschreibung.length > 60 ? '…' : ''}` : ''}`,
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              { label: 'Offene Aufträge gesamt', value: eligibleAuftraege.length },
            ],
            icon: <IconTool size={20} className="text-primary" />,
          }))}
          onSelect={(id) => {
            setState(prev => ({ ...prev, auftragId: id }));
            setStep(2);
          }}
          searchPlaceholder="Auftragsnummer oder Kundenname suchen …"
          emptyText="Keine offenen Aufträge gefunden"
          emptyIcon={<IconTool size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2: Abschluss bestätigen */}
      {step === 2 && (
        <div className="space-y-5">
          {!selectedAuftrag ? (
            <div className="rounded-2xl border p-4 text-sm text-muted-foreground flex flex-col gap-3">
              <p>Kein Auftrag ausgewählt.</p>
              <Button variant="outline" onClick={() => setStep(1)}>Zurück zu Schritt 1</Button>
            </div>
          ) : (
            <>
              {/* Context card */}
              <div className="rounded-2xl border bg-secondary/40 p-4 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-foreground">{selectedAuftrag.fields.auftragsnummer}</span>
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status?.key}
                    label={selectedAuftrag.fields.status?.label}
                  />
                  <span className="text-sm text-muted-foreground">– {selectedAuftrag.kundeName}</span>
                </div>
                {selectedAuftrag.fields.arbeitsbeschreibung && (
                  <p className="text-sm text-muted-foreground">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
                )}
              </div>

              {existingRechnung && (
                <div className="rounded-2xl border border-amber-400/50 bg-amber-50 dark:bg-amber-950/20 p-3 flex gap-2 text-sm text-amber-800 dark:text-amber-300">
                  <IconAlertTriangle size={16} className="shrink-0 mt-0.5" />
                  <span>Für diesen Auftrag existiert bereits eine Rechnung ({existingRechnung.fields.rechnungsnummer ?? '—'}). Der Rechnungsschritt wird übersprungen.</span>
                </div>
              )}

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    min="0"
                    step="0.5"
                    placeholder="z. B. 2.5"
                    value={state.arbeitszeit_stunden}
                    onChange={e => setState(prev => ({ ...prev, arbeitszeit_stunden: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="ersatzteile">Verwendete Ersatzteile</Label>
                  <Textarea
                    id="ersatzteile"
                    placeholder="z. B. Bremsscheiben, Bremsbeläge vorne …"
                    rows={3}
                    value={state.ersatzteile}
                    onChange={e => setState(prev => ({ ...prev, ersatzteile: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="fertigstellung">Fertigstellungsdatum</Label>
                  <Input
                    id="fertigstellung"
                    type="date"
                    value={state.fertigstellungsdatum}
                    onChange={e => setState(prev => ({ ...prev, fertigstellungsdatum: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="interne_notizen">Interne Notizen</Label>
                  <Textarea
                    id="interne_notizen"
                    placeholder="Interne Hinweise für das Team …"
                    rows={2}
                    value={state.interne_notizen}
                    onChange={e => setState(prev => ({ ...prev, interne_notizen: e.target.value }))}
                  />
                </div>
              </div>

              <Button
                className="w-full"
                onClick={() => setStep(skipRechnung ? summaryStep : 3)}
                disabled={!state.fertigstellungsdatum}
              >
                {skipRechnung ? 'Weiter zur Zusammenfassung' : 'Weiter zur Rechnung'}
              </Button>
            </>
          )}
        </div>
      )}

      {/* Step 3: Rechnung erstellen (only when no existing Rechnung) */}
      {step === 3 && !skipRechnung && (
        <div className="space-y-5">
          {!selectedAuftrag ? (
            <div className="rounded-2xl border p-4 text-sm text-muted-foreground flex flex-col gap-3">
              <p>Kein Auftrag ausgewählt.</p>
              <Button variant="outline" onClick={() => setStep(1)}>Zurück zu Schritt 1</Button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border bg-secondary/40 p-4 space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <IconFileInvoice size={16} className="text-primary" />
                  <span className="font-semibold text-foreground">Rechnung für {selectedAuftrag.fields.auftragsnummer}</span>
                  <span className="text-sm text-muted-foreground">– {selectedAuftrag.kundeName}</span>
                </div>
                <p className="text-xs text-muted-foreground">Rechnungsnummer (automatisch): <b>{rechnungsnummer}</b> · Zahlungsstatus: „Offen"</p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="betrag_netto">Nettobetrag (€) *</Label>
                  <Input
                    id="betrag_netto"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="z. B. 350.00"
                    value={state.betrag_netto}
                    onChange={e => setState(prev => ({ ...prev, betrag_netto: e.target.value }))}
                  />
                  {betragNetto > 0 && (
                    <p className="text-xs text-muted-foreground">
                      Bruttobetrag (inkl. 19% MwSt.): <b>{formatCurrency(betragBrutto)}</b>
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select
                    value={state.zahlungsartKey}
                    onValueChange={v => setState(prev => ({ ...prev, zahlungsartKey: v === 'none' ? '' : v }))}
                  >
                    <SelectTrigger id="zahlungsart">
                      <SelectValue placeholder="Zahlungsart wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                  <Input
                    id="faelligkeitsdatum"
                    type="date"
                    value={state.faelligkeitsdatum}
                    onChange={e => setState(prev => ({ ...prev, faelligkeitsdatum: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rechnungsnotizen">Notizen</Label>
                  <Textarea
                    id="rechnungsnotizen"
                    placeholder="Hinweise zur Rechnung …"
                    rows={2}
                    value={state.rechnungsnotizen}
                    onChange={e => setState(prev => ({ ...prev, rechnungsnotizen: e.target.value }))}
                  />
                </div>
              </div>

              <Button
                className="w-full"
                disabled={!state.betrag_netto || betragNetto <= 0}
                onClick={() => setStep(summaryStep)}
              >
                Weiter zur Zusammenfassung
              </Button>
            </>
          )}
        </div>
      )}

      {/* Summary Step */}
      {step === summaryStep && !done && (
        <SummaryStep
          title="Alles richtig?"
          items={[
            {
              label: 'Auftrag',
              value: selectedAuftrag
                ? `${selectedAuftrag.fields.auftragsnummer ?? '—'} – ${selectedAuftrag.kundeName}`
                : '—',
              step: 1,
            },
            {
              label: 'Fertigstellungsdatum',
              value: formatDate(state.fertigstellungsdatum),
              step: 2,
            },
            ...(state.arbeitszeit_stunden
              ? [{ label: 'Arbeitszeit', value: `${state.arbeitszeit_stunden} Stunden`, step: 2 }]
              : []),
            ...(state.ersatzteile
              ? [{ label: 'Ersatzteile', value: state.ersatzteile.slice(0, 80) + (state.ersatzteile.length > 80 ? '…' : ''), step: 2 }]
              : []),
            { label: 'Neuer Status', value: 'Abgeschlossen' },
            ...(skipRechnung
              ? [{ label: 'Rechnung', value: `Bereits vorhanden (${existingRechnung?.fields.rechnungsnummer ?? '—'})` }]
              : [
                  { label: 'Rechnungsnummer', value: rechnungsnummer },
                  { label: 'Nettobetrag', value: formatCurrency(betragNetto) },
                  { label: 'Bruttobetrag', value: formatCurrency(betragBrutto) },
                  ...(state.zahlungsartKey
                    ? [{ label: 'Zahlungsart', value: ZAHLUNGSART_OPTIONS.find(o => o.key === state.zahlungsartKey)?.label ?? state.zahlungsartKey, step: 3 as number }]
                    : []),
                  ...(state.faelligkeitsdatum
                    ? [{ label: 'Fälligkeit', value: formatDate(state.faelligkeitsdatum), step: 3 as number }]
                    : []),
                ]),
          ]}
          onEdit={setStep}
          whatHappensNext={
            skipRechnung
              ? 'Der Auftrag wird auf „Abgeschlossen" gesetzt. Die vorhandene Rechnung bleibt unverändert.'
              : 'Der Auftrag wird auf „Abgeschlossen" gesetzt und eine neue Rechnung wird automatisch angelegt.'
          }
          confirmLabel={skipRechnung ? 'Auftrag abschließen' : 'Auftrag abschließen & Rechnung erstellen'}
          onConfirm={async () => {
            const ok = await submit();
            if (ok !== null) setStep(successStep);
          }}
          submitting={submitting}
          error={submitError}
        />
      )}

      {/* Success Step */}
      {step === successStep && done && (
        <SuccessStep
          title={`Auftrag ${selectedAuftrag?.fields.auftragsnummer ?? ''} abgeschlossen`}
          details={[
            `Status auf „Abgeschlossen" gesetzt`,
            ...(state.fertigstellungsdatum ? [`Fertigstellungsdatum: ${formatDate(state.fertigstellungsdatum)}`] : []),
            ...(skipRechnung
              ? [`Vorhandene Rechnung ${existingRechnung?.fields.rechnungsnummer ?? '—'} bleibt unverändert`]
              : [`Rechnung ${rechnungsnummer} über ${formatCurrency(betragBrutto)} angelegt`]),
          ]}
          actions={[
            {
              label: 'Neuen Auftrag anlegen',
              href: '#/intents/auftrag-anlegen',
              icon: <IconCheck size={16} />,
            },
            {
              label: 'Weiteren Auftrag abschließen',
              onClick: handleReset,
            },
            {
              label: 'Zurück zum Dashboard',
              href: '#/',
            },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
