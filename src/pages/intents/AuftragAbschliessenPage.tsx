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

import { makeT } from '@/i18n';

const tt = makeT({
  de: {
    ohne_nummer: '(ohne Nummer)',
    auftrag: 'Auftrag',
    details: 'Details',
    rechnung: 'Rechnung',
    pruefen: 'Prüfen',
    fertig: 'Fertig',
    auftrag_abschliessen: 'Auftrag abschließen',
    status_setzen_und_rechnung_erste: 'Status setzen und Rechnung erstellen',
    schliesst_einen_offenen_auftrag: 'Schließt einen offenen Auftrag ab, erfasst die Arbeitsdetails und erstellt direkt die zugehörige Rechnung.',
    eingang: 'Eingang: {p0}',
    text_txt: '',
    fertig_2: 'Fertig: {p0}',
    arbeitszeit: 'Arbeitszeit',
    auftrag_suchen: 'Auftrag suchen …',
    keine_offenen_auftraege_gefunden: 'Keine offenen Aufträge gefunden',
    kein_auftrag_ausgewaehlt: 'Kein Auftrag ausgewählt.',
    zurueck_zu_schritt_1: 'Zurück zu Schritt 1',
    abschluss_details_fuer: 'Abschluss-Details für',
    tatsaechliche_arbeitszeit_stunde: 'Tatsächliche Arbeitszeit (Stunden)',
    verwendete_ersatzteile: 'Verwendete Ersatzteile',
    oelfilter_luftfilter: 'Ölfilter, Luftfilter, …',
    interne_notizen: 'Interne Notizen',
    nur_intern_sichtbar: 'Nur intern sichtbar …',
    weiter_zu_schritt_3_rechnung: 'Weiter zu Schritt 3: Rechnung',
    rechnung_fuer: 'Rechnung für',
    rechnungsnummer: 'Rechnungsnummer',
    datum: 'Datum',
    nettobetrag: 'Nettobetrag (€)',
    netto: 'Netto',
    mwst_19: 'MwSt. 19 %',
    brutto: 'Brutto',
    zahlungsart: 'Zahlungsart',
    zahlungsart_waehlen: 'Zahlungsart wählen …',
    keine_angabe: 'Keine Angabe',
    faelligkeitsdatum: 'Fälligkeitsdatum',
    notizen_zur_rechnung: 'Notizen zur Rechnung',
    zahlungshinweise_rabatte: 'Zahlungshinweise, Rabatte, …',
    weiter_zu_schritt_4_pruefen: 'Weiter zu Schritt 4: Prüfen',
    ersatzteile: 'Ersatzteile',
    nettobetrag_2: 'Nettobetrag',
    bruttobetrag_inkl_19_mwst: 'Bruttobetrag (inkl. 19 % MwSt.)',
    der_auftrag_wird_als_abgeschloss: 'Der Auftrag wird als „Abgeschlossen" markiert und die Rechnung {p0} mit dem Status „Offen" angelegt.',
    rechnung_erstellt: 'Rechnung {p0} erstellt',
    auftrag_als_abgeschlossen_markie: 'Auftrag {p0} als „Abgeschlossen" markiert',
    rechnung_ueber_brutto_angelegt: 'Rechnung über {p0} (brutto) angelegt',
    zahlungseingang_erfassen: 'Zahlungseingang erfassen',
    weiteren_auftrag_abschliessen: 'Weiteren Auftrag abschließen',
    zum_dashboard: 'Zum Dashboard',
    abgeschlossener_auftrag: 'Abgeschlossener Auftrag',
    nettobetrag_fuer_rechnung: 'Nettobetrag für die Rechnung',
  },
  en: {
    ohne_nummer: '(ohne Nummer)',
    auftrag: 'Auftrag',
    details: 'Details',
    rechnung: 'Rechnung',
    pruefen: 'Prüfen',
    fertig: 'Fertig',
    auftrag_abschliessen: 'Auftrag abschließen',
    status_setzen_und_rechnung_erste: 'Status setzen und Rechnung erstellen',
    schliesst_einen_offenen_auftrag: 'Schließt einen offenen Auftrag ab, erfasst die Arbeitsdetails und erstellt direkt die zugehörige Rechnung.',
    eingang: 'Eingang: {p0}',
    text_txt: '',
    fertig_2: 'Done: {p0}',
    arbeitszeit: 'Working Hours',
    auftrag_suchen: 'Search order …',
    keine_offenen_auftraege_gefunden: 'No open orders found',
    kein_auftrag_ausgewaehlt: 'No order selected.',
    zurueck_zu_schritt_1: 'Back to Step 1',
    abschluss_details_fuer: 'Completion Details for',
    tatsaechliche_arbeitszeit_stunde: 'Actual Working Hours (hours)',
    verwendete_ersatzteile: 'Spare Parts Used',
    oelfilter_luftfilter: 'Oil filter, air filter, …',
    interne_notizen: 'Internal Notes',
    nur_intern_sichtbar: 'Visible internally only …',
    weiter_zu_schritt_3_rechnung: 'Continue to Step 3: Invoice',
    rechnung_fuer: 'Invoice for',
    rechnungsnummer: 'Invoice Number',
    datum: 'Date',
    nettobetrag: 'Net Amount (€)',
    netto: 'Net',
    mwst_19: 'VAT 19 %',
    brutto: 'Gross',
    zahlungsart: 'Payment Method',
    zahlungsart_waehlen: 'Select payment method …',
    keine_angabe: 'Not specified',
    faelligkeitsdatum: 'Due Date',
    notizen_zur_rechnung: 'Invoice Notes',
    zahlungshinweise_rabatte: 'Payment instructions, discounts, …',
    weiter_zu_schritt_4_pruefen: 'Continue to Step 4: Review',
    ersatzteile: 'Spare Parts',
    nettobetrag_2: 'Net Amount',
    bruttobetrag_inkl_19_mwst: 'Gross Amount (incl. 19 % VAT)',
    der_auftrag_wird_als_abgeschloss: 'The order will be marked as "Completed" and invoice {p0} will be created with status "Open".',
    rechnung_erstellt: 'Invoice {p0} created',
    auftrag_als_abgeschlossen_markie: 'Order {p0} marked as "Completed"',
    rechnung_ueber_brutto_angelegt: 'Invoice for {p0} (gross) created',
    zahlungseingang_erfassen: 'Record Payment',
    weiteren_auftrag_abschliessen: 'Complete Another Order',
    zum_dashboard: 'Go to Dashboard',
    abgeschlossener_auftrag: 'Completed Order',
    nettobetrag_fuer_rechnung: 'Net Amount for the Invoice',
  },
});

const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];
const ELIGIBLE_STATUSES = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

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
  return a.fields.auftragsnummer ?? tt('ohne_nummer');
}

export default function AuftragAbschliessenPage() {
  const STEPS = [
  { label: tt('auftrag') },
  { label: tt('details') },
  { label: tt('rechnung') },
  { label: tt('pruefen') },
  { label: tt('fertig') },
];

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
  if (!state.betragNetto || betragNetto <= 0) missing.push(tt('nettobetrag_2'));

  const answers = step > 1 && selectedAuftrag
    ? [{ label: tt('auftrag'), value: auftragTitle(selectedAuftrag) }]
    : undefined;

  return (
    <IntentWizardShell
      title={tt('auftrag_abschliessen')}
      subtitle={tt('status_setzen_und_rechnung_erste')}
      steps={STEPS}
      currentStep={step}
      onStepChange={updateStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
      intro={{
        description: tt('schliesst_einen_offenen_auftrag'),
        requirements: [tt('abgeschlossener_auftrag'), tt('nettobetrag_fuer_rechnung')],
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
              (a.fields.eingangsdatum ? tt('eingang', { p0: formatDate(a.fields.eingangsdatum) }) : tt('text_txt')),
              (a.fields.fertigstellungsdatum ? tt('fertig_2', { p0: formatDate(a.fields.fertigstellungsdatum) }) : tt('text_txt')),
            ].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              {
                label: tt('arbeitszeit'),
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
          searchPlaceholder={tt('auftrag_suchen')}
          emptyText={tt('keine_offenen_auftraege_gefunden')}
          emptyIcon={<IconClipboardCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2: Abschluss-Details */}
      {step === 2 && (
        <div className="rounded-[27px] bg-card shadow-lg p-6 sm:p-8 space-y-5">
          {!selectedAuftrag ? (
            <div className="space-y-3 text-center">
              <p className="text-sm text-muted-foreground">{tt('kein_auftrag_ausgewaehlt')}</p>
              <Button variant="outline" onClick={() => updateStep(1)}>{tt('zurueck_zu_schritt_1')}</Button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  {tt('abschluss_details_fuer')} {selectedAuftrag.fields.auftragsnummer ?? tt('auftrag')}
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
                  <label className="text-sm font-medium">{tt('tatsaechliche_arbeitszeit_stunde')}</label>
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
                  <label className="text-sm font-medium">{tt('verwendete_ersatzteile')}</label>
                  <Textarea
                    value={state.ersatzteile}
                    onChange={e => setState(prev => ({ ...prev, ersatzteile: e.target.value }))}
                    placeholder={tt('oelfilter_luftfilter')}
                    rows={3}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">{tt('interne_notizen')}</label>
                  <Textarea
                    value={state.interneNotizen}
                    onChange={e => setState(prev => ({ ...prev, interneNotizen: e.target.value }))}
                    placeholder={tt('nur_intern_sichtbar')}
                    rows={2}
                  />
                </div>
              </div>

              <Button className="w-full h-11" onClick={() => updateStep(3)}>
                {tt('weiter_zu_schritt_3_rechnung')}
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
              <p className="text-sm text-muted-foreground">{tt('kein_auftrag_ausgewaehlt')}</p>
              <Button variant="outline" onClick={() => updateStep(1)}>{tt('zurueck_zu_schritt_1')}</Button>
            </div>
          ) : (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  {tt('rechnung_fuer')} {selectedAuftrag.fields.auftragsnummer ?? tt('auftrag')}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {tt('rechnungsnummer')} <span className="font-medium text-foreground">{rechnungsnummer}</span>
                  {' · '}{tt('datum')} <span className="font-medium text-foreground">{formatDate(rechnungsdatum)}</span>
                </p>
              </div>

              <div className="space-y-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    {tt('nettobetrag')} <span className="text-destructive">*</span>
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
                        <span className="text-muted-foreground">{tt('netto')}</span>
                        <span>{formatCurrency(betragNetto)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{tt('mwst_19')}</span>
                        <span>{formatCurrency(Math.round((betragBrutto - betragNetto) * 100) / 100)}</span>
                      </div>
                      <div className="flex justify-between font-medium border-t border-border pt-1 mt-1">
                        <span>{tt('brutto')}</span>
                        <span>{formatCurrency(betragBrutto)}</span>
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">{tt('zahlungsart')}</label>
                  <Select
                    value={state.zahlungsartKey || 'none'}
                    onValueChange={v => setState(prev => ({ ...prev, zahlungsartKey: v === 'none' ? '' : v }))}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tt('zahlungsart_waehlen')} />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">{tt('keine_angabe')}</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">{tt('faelligkeitsdatum')}</label>
                  <Input
                    type="date"
                    value={state.faelligkeitsdatum}
                    onChange={e => setState(prev => ({ ...prev, faelligkeitsdatum: e.target.value }))}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">{tt('notizen_zur_rechnung')}</label>
                  <Textarea
                    value={state.rechnungNotizen}
                    onChange={e => setState(prev => ({ ...prev, rechnungNotizen: e.target.value }))}
                    placeholder={tt('zahlungshinweise_rabatte')}
                    rows={2}
                  />
                </div>
              </div>

              <Button
                className="w-full h-11"
                disabled={betragNetto <= 0}
                onClick={() => updateStep(4)}
              >
                {tt('weiter_zu_schritt_4_pruefen')}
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
              label: tt('auftrag'),
              value: selectedAuftrag
                ? `${selectedAuftrag.fields.auftragsnummer ?? '—'} · ${selectedAuftrag.fields.status?.label ?? ''}`
                : '—',
              step: 1,
            },
            {
              label: tt('arbeitszeit'),
              value: state.arbeitszeitStunden ? `${state.arbeitszeitStunden} h` : '—',
              step: 2,
            },
            {
              label: tt('ersatzteile'),
              value: state.ersatzteile || '—',
              step: 2,
            },
            {
              label: tt('rechnungsnummer'),
              value: rechnungsnummer,
            },
            {
              label: tt('nettobetrag_2'),
              value: formatCurrency(betragNetto),
              step: 3,
            },
            {
              label: tt('bruttobetrag_inkl_19_mwst'),
              value: formatCurrency(betragBrutto),
            },
            {
              label: tt('zahlungsart'),
              value: ZAHLUNGSART_OPTIONS.find(o => o.key === state.zahlungsartKey)?.label ?? '—',
              step: 3,
            },
            {
              label: tt('faelligkeitsdatum'),
              value: state.faelligkeitsdatum ? formatDate(state.faelligkeitsdatum) : '—',
              step: 3,
            },
          ]}
          onEdit={updateStep}
          whatHappensNext={tt('der_auftrag_wird_als_abgeschloss', { p0: rechnungsnummer })}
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
          title={tt('rechnung_erstellt', { p0: result.rechnungsnummer })}
          details={[
            tt('auftrag_als_abgeschlossen_markie', { p0: result.auftragsnummer }),
            tt('rechnung_ueber_brutto_angelegt', { p0: formatCurrency(result.betragBrutto) }),
            `Zahlungsstatus: Offen`,
          ]}
          actions={[
            {
              label: tt('zahlungseingang_erfassen'),
              href: `#/intents/zahlungseingang?rechnungId=${result.rechnungId}`,
              icon: <IconFileInvoice size={18} />,
            },
            {
              label: tt('weiteren_auftrag_abschliessen'),
              onClick: handleReset,
            },
            {
              label: tt('zum_dashboard'),
              href: '#/',
            },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
