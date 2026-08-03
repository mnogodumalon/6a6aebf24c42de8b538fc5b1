/**
 * Auftrag abschließen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Fertigstellung erfassen & Status auf abgeschlossen setzen
 *        → 3) Rechnung anlegen & Bestätigung.
 * Reads: auftraege, kunden, fahrzeuge (via enrichAuftraege).
 * Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IconCheckbox, IconFileInvoice, IconCircleCheck } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAuftraege } from '@/lib/enrich';
import { formatDate, formatCurrency, lookupKey } from '@/lib/formatters';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const WIZARD_STEPS = [
  { label: 'Auftrag' },
  { label: 'Abschließen' },
  { label: 'Rechnung' },
];

export default function AuftragAbschliessenPage() {
  const [searchParams, setSearchParams] = useSearchParams();

  const initialAuftragId = searchParams.get('auftragId') ?? '';
  const initialStep = initialAuftragId ? 2 : (parseInt(searchParams.get('step') ?? '1', 10) || 1);

  const [step, setStep] = useState(initialStep);
  const [selectedAuftragId, setSelectedAuftragId] = useState<string>(initialAuftragId);

  // Step 2 state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState<string>(
    format(new Date(), 'yyyy-MM-dd')
  );
  const [interneNotizen, setInterneNotizen] = useState<string>('');
  const [step2Submitting, setStep2Submitting] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 state
  const [rechnungsnummer, setRechnungsnummer] = useState<string>('');
  const [rechnungsdatum, setRechnungsdatum] = useState<string>(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState<string>('');
  const [betragBrutto, setBetragBrutto] = useState<string>('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState<string>(
    ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen'
  );
  const [zahlungsartKey, setZahlungsartKey] = useState<string>('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState<string>('');
  const [notizen, setNotizen] = useState<string>('');
  const [step3Submitting, setStep3Submitting] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState<string>('');

  const { auftraege, kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll, kundenMap, fahrzeugeMap, mitarbeiterMap } = useDashboardData();

  const enrichedAuftraege: EnrichedAuftraege[] = useMemo(
    () => enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap }),
    [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]
  );

  const eligibleAuftraege = useMemo(
    () => enrichedAuftraege.filter(a => {
      const key = lookupKey(a.fields.status);
      return key === 'offen' || key === 'in_bearbeitung' || key === 'warten_auf_teile';
    }),
    [enrichedAuftraege]
  );

  const selectedAuftrag = useMemo(
    () => enrichedAuftraege.find(a => a.record_id === selectedAuftragId) ?? null,
    [enrichedAuftraege, selectedAuftragId]
  );

  function handleStepChange(newStep: number) {
    setStep(newStep);
    const params = new URLSearchParams(searchParams);
    params.set('step', String(newStep));
    setSearchParams(params, { replace: true });
  }

  function handleSelectAuftrag(id: string) {
    setSelectedAuftragId(id);
    handleStepChange(2);
  }

  async function handleAbschliessen() {
    if (!selectedAuftragId) return;
    setStep2Submitting(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        ...(interneNotizen ? { interne_notizen: interneNotizen } : {}),
      });
      await fetchAll();
      handleStepChange(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren des Auftrags');
    } finally {
      setStep2Submitting(false);
    }
  }

  async function handleRechnungAnlegen() {
    if (!selectedAuftragId) return;
    if (createdRechnungId) {
      // Already created — idempotency guard
      handleStepChange(4);
      return;
    }
    setStep3Submitting(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: betragNetto ? parseFloat(betragNetto) : undefined,
        betrag_brutto: betragBrutto ? parseFloat(betragBrutto) : undefined,
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
      };
      if (zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
      if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
      if (notizen) payload.notizen = notizen;

      const result = await LivingAppsService.createRechnungenEntry(payload as Parameters<typeof LivingAppsService.createRechnungenEntry>[0]);
      setCreatedRechnungId(result.record_id);
      setCreatedRechnungsnummer(rechnungsnummer);
      await fetchAll();
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Anlegen der Rechnung');
    } finally {
      setStep3Submitting(false);
    }
  }

  function handleReset() {
    setSelectedAuftragId('');
    setFertigstellungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setInterneNotizen('');
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
    setCreatedRechnungsnummer('');
    handleStepChange(1);
  }

  // Suppress unused variable warnings — kunden/fahrzeuge loaded for enrichment via maps
  void kunden;
  void fahrzeuge;
  void mitarbeiter;

  const step3CanSubmit = rechnungsnummer.trim().length > 0 && rechnungsdatum.length > 0 && betragNetto.length > 0 && zahlungsstatusKey.length > 0;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Status setzen und Rechnung anlegen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={handleStepChange}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
            subtitle: [
              a.kundeName || null,
              a.fahrzeugName || null,
              a.fields.eingangsdatum ? `Eingang: ${formatDate(a.fields.eingangsdatum)}` : null,
            ].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            icon: <IconCheckbox size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden"
        />
      )}

      {/* Step 2: Auftrag abschließen */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Auftrag summary */}
            <div className="rounded-2xl border bg-card p-5 space-y-3 overflow-hidden">
              <div className="flex items-center justify-between flex-wrap gap-2 min-w-0">
                <h3 className="font-semibold text-foreground truncate">
                  {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </h3>
                <StatusBadge
                  statusKey={lookupKey(selectedAuftrag.fields.status)}
                  label={selectedAuftrag.fields.status?.label}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                {selectedAuftrag.kundeName && (
                  <div><span className="font-medium text-foreground">Kunde:</span> {selectedAuftrag.kundeName}</div>
                )}
                {selectedAuftrag.fahrzeugName && (
                  <div><span className="font-medium text-foreground">Fahrzeug:</span> {selectedAuftrag.fahrzeugName}</div>
                )}
                {selectedAuftrag.fields.eingangsdatum && (
                  <div><span className="font-medium text-foreground">Eingang:</span> {formatDate(selectedAuftrag.fields.eingangsdatum)}</div>
                )}
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <div><span className="font-medium text-foreground">Arbeitszeit:</span> {selectedAuftrag.fields.arbeitszeit_stunden} Std.</div>
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <div className="text-sm">
                  <span className="font-medium text-foreground">Arbeitsbeschreibung:</span>
                  <p className="mt-1 text-muted-foreground line-clamp-2">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
                </div>
              )}
              {selectedAuftrag.fields.ersatzteile && (
                <div className="text-sm">
                  <span className="font-medium text-foreground">Ersatzteile:</span>
                  <p className="mt-1 text-muted-foreground line-clamp-2">{selectedAuftrag.fields.ersatzteile}</p>
                </div>
              )}
            </div>

            {/* Mini-form */}
            <div className="rounded-2xl border bg-card p-5 space-y-4 overflow-hidden">
              <h4 className="font-semibold text-foreground">Fertigstellung erfassen</h4>
              <div className="space-y-1">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="interne_notizen">Interne Notizen <span className="text-muted-foreground text-xs">(optional)</span></Label>
                <Textarea
                  id="interne_notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Abschlussnotizen, Hinweise für die Abrechnung …"
                  rows={3}
                />
              </div>
              {step2Error && (
                <p className="text-sm text-destructive">{step2Error}</p>
              )}
              <div className="flex gap-3 flex-wrap">
                <Button
                  onClick={handleAbschliessen}
                  disabled={!fertigstellungsdatum || step2Submitting}
                >
                  {step2Submitting ? 'Wird gespeichert …' : 'Auftrag abschließen'}
                </Button>
                <Button variant="outline" onClick={() => handleStepChange(1)}>
                  Zurück
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen ausgewählten Auftrag.</p>
            <Button variant="outline" onClick={() => handleStepChange(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Rechnung anlegen */}
      {step === 3 && (
        selectedAuftrag ? (
          createdRechnungId ? (
            /* Success state */
            <div className="space-y-6">
              <div className="rounded-2xl border bg-card p-6 space-y-4 overflow-hidden text-center">
                <div className="flex justify-center">
                  <IconCircleCheck size={48} className="text-green-500" />
                </div>
                <h3 className="font-semibold text-xl text-foreground">Rechnung angelegt!</h3>
                <div className="text-sm text-muted-foreground space-y-1">
                  <p><span className="font-medium text-foreground">Rechnungsnummer:</span> {createdRechnungsnummer}</p>
                  {betragBrutto && (
                    <p><span className="font-medium text-foreground">Betrag (brutto):</span> {formatCurrency(parseFloat(betragBrutto))}</p>
                  )}
                  {betragNetto && !betragBrutto && (
                    <p><span className="font-medium text-foreground">Betrag (netto):</span> {formatCurrency(parseFloat(betragNetto))}</p>
                  )}
                  <div className="flex justify-center pt-1">
                    <StatusBadge
                      statusKey={zahlungsstatusKey}
                      label={ZAHLUNGSSTATUS_OPTIONS.find(o => o.key === zahlungsstatusKey)?.label}
                    />
                  </div>
                </div>
                <div className="flex gap-3 flex-wrap justify-center pt-2">
                  <Button onClick={handleReset}>Neuen Auftrag abschließen</Button>
                  <a href="#/" className="inline-flex items-center justify-center rounded-md border px-4 py-2 text-sm font-medium bg-background hover:bg-accent transition-colors">
                    Zurück zum Dashboard
                  </a>
                </div>
              </div>
            </div>
          ) : (
            /* Rechnung form */
            <div className="space-y-6">
              {/* Auftrag reference */}
              <div className="rounded-2xl border bg-secondary/50 px-4 py-3 flex items-center gap-3 overflow-hidden">
                <IconFileInvoice size={18} className="text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <span className="text-sm font-medium text-foreground truncate block">
                    {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                  </span>
                  {selectedAuftrag.kundeName && (
                    <span className="text-xs text-muted-foreground">{selectedAuftrag.kundeName}</span>
                  )}
                </div>
                <div className="ml-auto shrink-0">
                  <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
                </div>
              </div>

              <div className="rounded-2xl border bg-card p-5 space-y-4 overflow-hidden">
                <h4 className="font-semibold text-foreground">Rechnung anlegen</h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label htmlFor="rechnungsnummer">Rechnungsnummer <span className="text-destructive">*</span></Label>
                    <Input
                      id="rechnungsnummer"
                      value={rechnungsnummer}
                      onChange={e => setRechnungsnummer(e.target.value)}
                      placeholder="RE-2026-001"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rechnungsdatum">Rechnungsdatum <span className="text-destructive">*</span></Label>
                    <Input
                      id="rechnungsdatum"
                      type="date"
                      value={rechnungsdatum}
                      onChange={e => setRechnungsdatum(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="betrag_netto">Betrag netto (€) <span className="text-destructive">*</span></Label>
                    <Input
                      id="betrag_netto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="betrag_brutto">Betrag brutto (€)</Label>
                    <Input
                      id="betrag_brutto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="zahlungsstatus">Zahlungsstatus <span className="text-destructive">*</span></Label>
                    <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                      <SelectTrigger id="zahlungsstatus" className="w-full">
                        <SelectValue placeholder="Status wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        {ZAHLUNGSSTATUS_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="zahlungsart">Zahlungsart</Label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger id="zahlungsart" className="w-full">
                        <SelectValue placeholder="Art wählen (optional)" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">— keine Angabe —</SelectItem>
                        {ZAHLUNGSART_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                    <Input
                      id="faelligkeitsdatum"
                      type="date"
                      value={faelligkeitsdatum}
                      onChange={e => setFaelligkeitsdatum(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="notizen">Notizen <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Textarea
                    id="notizen"
                    value={notizen}
                    onChange={e => setNotizen(e.target.value)}
                    placeholder="Zahlungshinweise, Skonto, sonstige Angaben …"
                    rows={2}
                  />
                </div>

                {step3Error && (
                  <p className="text-sm text-destructive">{step3Error}</p>
                )}

                <div className="flex gap-3 flex-wrap">
                  <Button
                    onClick={handleRechnungAnlegen}
                    disabled={!step3CanSubmit || step3Submitting}
                  >
                    {step3Submitting ? 'Wird angelegt …' : 'Rechnung anlegen'}
                  </Button>
                  <Button variant="outline" onClick={() => handleStepChange(2)}>
                    Zurück
                  </Button>
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen abgeschlossenen Auftrag.</p>
            <Button variant="outline" onClick={() => handleStepChange(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
