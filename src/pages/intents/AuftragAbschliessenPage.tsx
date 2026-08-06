/**
 * Auftrag Abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag wählen → 2) Abschluss-Details erfassen → 3) Rechnung erstellen → 4) Prüfen & anlegen → 5) Fertig.
 * Reads: auftraege, rechnungen. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep, StatusBadge.
 */
import { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { IconClipboardCheck, IconFileInvoice } from '@tabler/icons-react';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useIntentSubmit } from '@/hooks/useIntentSubmit';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';

const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];
const ELIGIBLE_STATUSES = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

const STEPS = [
  { label: 'Auftrag' },
  { label: 'Details' },
  { label: 'Rechnung' },
  { label: 'Prüfen' },
  { label: 'Fertig' },
];

interface WizardState {
  auftragId: string;
  arbeitszeitStunden: string;
  ersatzteile: string;
  interneNotizen: string;
  betragNetto: string;
  zahlungsartKey: string;
  faelligkeitsdatum: string;
  rechnungNotizen: string;
}

const INITIAL_STATE: WizardState = {
  auftragId: '',
  arbeitszeitStunden: '',
  ersatzteile: '',
  interneNotizen: '',
  betragNetto: '',
  zahlungsartKey: '',
  faelligkeitsdatum: '',
  rechnungNotizen: '',
};

function auftragTitle(a: { fields: { auftragsnummer?: string; arbeitsbeschreibung?: string } }): string {
  return a.fields.auftragsnummer ?? '(ohne Nummer)';
}

export default function AuftragAbschliessenPage() {
  const { auftraege, rechnungen, loading, error, fetchAll } = useDashboardData();
  const [searchParams, setSearchParams] = useSearchParams();

  const initialAuftragId = searchParams.get('auftragId') ?? '';
  const initialStep = initialAuftragId
    ? 2
    : Number(searchParams.get('step') ?? 1);

  const [step, setStep] = useState(initialStep);
  const [state, setState] = useState<WizardState>({
    ...INITIAL_STATE,
    auftragId: initialAuftragId,
  });

  // Idempotency guard for chained writes
  const [savedRechnungId, setSavedRechnungId] = useState<string | null>(null);

  const updateStep = (s: number) => {
    setStep(s);
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      next.set('step', String(s));
      return next;
    }, { replace: true });
  };

  const selectedAuftrag = useMemo(
    () => auftraege.find(a => a.record_id === state.auftragId) ?? null,
    [auftraege, state.auftragId],
  );

  const eligibleAuftraege = useMemo(
    () => auftraege.filter(a => ELIGIBLE_STATUSES.has(lookupKey(a.fields.status) ?? '')),
    [auftraege],
  );

  // Derived: rechnungsnummer from count + 1
  const rechnungsnummer = useMemo(() => {
    const count = rechnungen.length + 1;
    return `RE-${format(new Date(), 'yyyy-MM-dd')}-${String(count).padStart(3, '0')}`;
  }, [rechnungen.length]);

  const rechnungsdatum = format(new Date(), 'yyyy-MM-dd');

  const betragNetto = parseFloat(state.betragNetto) || 0;
  const betragBrutto = Math.round(betragNetto * 1.19 * 100) / 100;

  const { submit, submitting, error: submitError, result, reset } = useIntentSubmit(async () => {
    // Step 1: Update Auftrag status to abgeschlossen
    await LivingAppsService.updateAuftraegeEntry(state.auftragId, {
      status: 'abgeschlossen',
      arbeitszeit_stunden: parseFloat(state.arbeitszeitStunden) || undefined,
      ersatzteile: state.ersatzteile || undefined,
      interne_notizen: state.interneNotizen || undefined,
    });

    // Step 2: Create Rechnung (idempotency guard)
    let rechnungId = savedRechnungId;
    if (!rechnungId) {
      const rechnung = await LivingAppsService.createRechnungenEntry({
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: betragNetto,
        betrag_brutto: betragBrutto,
        zahlungsstatus: 'offen',
        zahlungsart: state.zahlungsartKey || undefined,
        faelligkeitsdatum: state.faelligkeitsdatum || undefined,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, state.auftragId),
        notizen: state.rechnungNotizen || undefined,
      });
      rechnungId = rechnung.record_id;
      setSavedRechnungId(rechnungId);
    }

    await fetchAll();

    return {
      rechnungsnummer,
      rechnungId,
      auftragsnummer: selectedAuftrag?.fields.auftragsnummer ?? state.auftragId,
      betragNetto,
      betragBrutto,
    };
  }, { draftKey: 'intent:auftrag-abschliessen' });

  const handleReset = () => {
    setState(INITIAL_STATE);
    setSavedRechnungId(null);
    reset();
    updateStep(1);
  };

  const missing: string[] = [];
  if (!state.betragNetto || betragNetto <= 0) missing.push('Nettobetrag');

  const answers = step > 1 && selectedAuftrag
    ? [{ label: 'Auftrag', value: auftragTitle(selectedAuftrag) }]
    : undefined;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Status setzen und Rechnung erstellen"
      steps={STEPS}
      currentStep={step}
      onStepChange={updateStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
      intro={{
        description: 'Schließt einen offenen Auftrag ab, erfasst die Arbeitsdetails und erstellt direkt die zugehörige Rechnung.',
        requirements: ['Abgeschlossener Auftrag', 'Nettobetrag für die Rechnung'],
      }}
      answers={answers}
      draftKey="intent:auftrag-abschliessen"
      draft={state}
      onDraftRestore={(d) => setState(d as WizardState)}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: auftragTitle(a),
            subtitle: [
              a.fields.eingangsdatum ? `Eingang: ${formatDate(a.fields.eingangsdatum)}` : '',
              a.fields.fertigstellungsdatum ? `Fertig: ${formatDate(a.fields.fertigstellungsdatum)}` : '',
            ].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              {
                label: 'Arbeitszeit',
                value: a.fields.arbeitszeit_stunden != null
                  ? `${a.fields.arbeitszeit_stunden} h`
                  : '—',
              },
            ],
            icon: <IconClipboardCheck size={20} className="text-primary" />,
          }))}
          onSelect={(id) => {
            const auftrag = auftraege.find(a => a.record_id === id);
            setState(prev => ({
              ...prev,
              auftragId: id,
              arbeitszeitStunden: auftrag?.fields.arbeitszeit_stunden != null
                ? String(auftrag.fields.arbeitszeit_stunden)
                : '',
              ersatzteile: auftrag?.fields.ersatzteile ?? '',
            }));
            updateStep(2);
          }}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden"
          emptyIcon={<IconClipboardCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2: Abschluss-Details */}
      {step === 2 && (
        <div className="rounded-[27px] bg-card shadow-lg p-6 sm:p-8 space-y-5">
          {!selectedAuftrag ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">Kein Auftrag ausgewählt.</p>
              <Button variant="outline" onClick={() => updateStep(1)}>Zurück zu Schritt 1</Button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  Abschluss-Details für {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </h2>
                {selectedAuftrag.fields.arbeitsbeschreibung && (
                  <p className="text-sm text-muted-foreground line-clamp-2">
                    {selectedAuftrag.fields.arbeitsbeschreibung}
                  </p>
                )}
                {selectedAuftrag.fields.status && (
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status.key}
                    label={selectedAuftrag.fields.status.label}
                  />
                )}
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Tatsächliche Arbeitszeit (Stunden)</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={state.arbeitszeitStunden}
                    onChange={e => setState(prev => ({ ...prev, arbeitszeitStunden: e.target.value }))}
                    placeholder="z. B. 2.5"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Verwendete Ersatzteile</label>
                  <Textarea
                    value={state.ersatzteile}
                    onChange={e => setState(prev => ({ ...prev, ersatzteile: e.target.value }))}
                    placeholder="Ölfilter, Luftfilter, …"
                    rows={3}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Interne Notizen</label>
                  <Textarea
                    value={state.interneNotizen}
                    onChange={e => setState(prev => ({ ...prev, interneNotizen: e.target.value }))}
                    placeholder="Nur intern sichtbar …"
                    rows={2}
                  />
                </div>
              </div>

              <Button className="w-full h-11" onClick={() => updateStep(3)}>
                Weiter zu Schritt 3: Rechnung
              </Button>
            </>
          )}
        </div>
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && (
        <div className="rounded-[27px] bg-card shadow-lg p-6 sm:p-8 space-y-5">
          {!selectedAuftrag ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">Kein Auftrag ausgewählt.</p>
              <Button variant="outline" onClick={() => updateStep(1)}>Zurück zu Schritt 1</Button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  Rechnung für {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Rechnungsnummer <span className="font-medium text-foreground">{rechnungsnummer}</span>
                  {' · '}Datum <span className="font-medium text-foreground">{formatDate(rechnungsdatum)}</span>
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Nettobetrag (€) <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={state.betragNetto}
                    onChange={e => setState(prev => ({ ...prev, betragNetto: e.target.value }))}
                    placeholder="0,00"
                  />
                  {betragNetto > 0 && (
                    <div className="rounded-xl bg-secondary px-3 py-2 text-sm space-y-0.5">
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Netto</span>
                        <span>{formatCurrency(betragNetto)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">MwSt. 19 %</span>
                        <span>{formatCurrency(Math.round((betragBrutto - betragNetto) * 100) / 100)}</span>
                      </div>
                      <div className="flex justify-between font-medium border-t border-border pt-1 mt-1">
                        <span>Brutto</span>
                        <span>{formatCurrency(betragBrutto)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Zahlungsart</label>
                  <Select
                    value={state.zahlungsartKey || 'none'}
                    onValueChange={v => setState(prev => ({ ...prev, zahlungsartKey: v === 'none' ? '' : v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Zahlungsart wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Fälligkeitsdatum</label>
                  <Input
                    type="date"
                    value={state.faelligkeitsdatum}
                    onChange={e => setState(prev => ({ ...prev, faelligkeitsdatum: e.target.value }))}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Notizen zur Rechnung</label>
                  <Textarea
                    value={state.rechnungNotizen}
                    onChange={e => setState(prev => ({ ...prev, rechnungNotizen: e.target.value }))}
                    placeholder="Zahlungshinweise, Rabatte, …"
                    rows={2}
                  />
                </div>
              </div>

              <Button
                className="w-full h-11"
                disabled={betragNetto <= 0}
                onClick={() => updateStep(4)}
              >
                Weiter zu Schritt 4: Prüfen
              </Button>
            </>
          )}
        </div>
      )}

      {/* Step 4: Zusammenfassung / Prüfen */}
      {step === 4 && !result && (
        <SummaryStep
          items={[
            {
              label: 'Auftrag',
              value: selectedAuftrag
                ? `${selectedAuftrag.fields.auftragsnummer ?? '—'} · ${selectedAuftrag.fields.status?.label ?? ''}`
                : '—',
              step: 1,
            },
            {
              label: 'Arbeitszeit',
              value: state.arbeitszeitStunden ? `${state.arbeitszeitStunden} h` : '—',
              step: 2,
            },
            {
              label: 'Ersatzteile',
              value: state.ersatzteile || '—',
              step: 2,
            },
            {
              label: 'Rechnungsnummer',
              value: rechnungsnummer,
            },
            {
              label: 'Nettobetrag',
              value: formatCurrency(betragNetto),
              step: 3,
            },
            {
              label: 'Bruttobetrag (inkl. 19 % MwSt.)',
              value: formatCurrency(betragBrutto),
            },
            {
              label: 'Zahlungsart',
              value: ZAHLUNGSART_OPTIONS.find(o => o.key === state.zahlungsartKey)?.label ?? '—',
              step: 3,
            },
            {
              label: 'Fälligkeitsdatum',
              value: state.faelligkeitsdatum ? formatDate(state.faelligkeitsdatum) : '—',
              step: 3,
            },
          ]}
          onEdit={updateStep}
          whatHappensNext={`Der Auftrag wird als „Abgeschlossen" markiert und die Rechnung ${rechnungsnummer} mit dem Status „Offen" angelegt.`}
          confirmLabel="Auftrag abschließen & Rechnung erstellen"
          onConfirm={async () => {
            if (await submit()) updateStep(5);
          }}
          submitting={submitting}
          missing={missing}
          error={submitError}
        />
      )}

      {/* Step 5: Erfolg */}
      {step === 5 && result && (
        <SuccessStep
          title={`Rechnung ${result.rechnungsnummer} erstellt`}
          details={[
            `Auftrag ${result.auftragsnummer} als „Abgeschlossen" markiert`,
            `Rechnung über ${formatCurrency(result.betragBrutto)} (brutto) angelegt`,
            `Zahlungsstatus: Offen`,
          ]}
          actions={[
            {
              label: 'Zahlungseingang erfassen',
              href: `#/intents/zahlungseingang?rechnungId=${result.rechnungId}`,
              icon: <IconFileInvoice size={18} />,
            },
            {
              label: 'Weiteren Auftrag abschließen',
              onClick: handleReset,
            },
            {
              label: 'Zum Dashboard',
              href: '#/',
            },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
