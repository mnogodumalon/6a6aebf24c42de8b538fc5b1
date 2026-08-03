/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Abschluss bestätigen (Status + Fertigstellungsdatum) →
 *        3) Rechnung anlegen (verknüpft mit Auftrag) → 4) Bestätigung & Reset.
 * Reads: auftraege (EnrichedAuftraege), kunden, fahrzeuge, mitarbeiter.
 * Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { enrichAuftraege } from '@/lib/enrich';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import {
  IconClipboardCheck,
  IconFileInvoice,
  IconCircleCheck,
  IconAlertCircle,
  IconLoader2,
} from '@tabler/icons-react';

const AUFTRAEGE_STATUS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNGEN_ZAHLUNGSSTATUS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNGEN_ZAHLUNGSART = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

// Only "terminal" status options for closing an order
const ABSCHLUSS_STATUS_KEYS = ['abgeschlossen', 'storniert'];
const ABSCHLUSS_STATUS_OPTIONS = AUFTRAEGE_STATUS.filter(o => ABSCHLUSS_STATUS_KEYS.includes(o.key));

// Active (non-terminal) status keys eligible for closing
const ELIGIBLE_STATUS_KEYS = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

const TODAY = format(new Date(), 'yyyy-MM-dd');

const WIZARD_STEPS = [
  { label: 'Auftrag wählen' },
  { label: 'Abschluss bestätigen' },
  { label: 'Rechnung anlegen' },
  { label: 'Fertig' },
];

export default function AuftragAbschliessenPage() {
  const { auftraege, kunden, fahrzeuge, mitarbeiter, kundenMap, fahrzeugeMap, mitarbeiterMap, loading, error, fetchAll } = useDashboardData();

  // Wizard step
  const [step, setStep] = useState(1);

  // Step 1: selected order
  const [selectedAuftrag, setSelectedAuftrag] = useState<EnrichedAuftraege | null>(null);

  // Step 2: completion form
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [abschlussStatus, setAbschlussStatus] = useState(ABSCHLUSS_STATUS_OPTIONS[0]?.key ?? 'abgeschlossen');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: invoice form
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');
  const [createdBetragBrutto, setCreatedBetragBrutto] = useState('');

  // Enriched auftraege (only eligible = not yet closed/cancelled)
  const enrichedAuftraege = useMemo(() => {
    return enrichAuftraege(auftraege, { kundenMap, fahrzeugeMap, mitarbeiterMap })
      .filter(a => {
        const statusKey = a.fields.status?.key ?? '';
        return ELIGIBLE_STATUS_KEYS.includes(statusKey);
      });
  }, [auftraege, kundenMap, fahrzeugeMap, mitarbeiterMap]);

  function handleAuftragSelect(id: string) {
    const found = enrichedAuftraege.find(a => a.record_id === id) ?? null;
    setSelectedAuftrag(found);
    // Pre-fill rechnungsnummer suggestion
    const dateStr = format(new Date(), 'yyyy-MM-dd');
    setRechnungsnummer(`RE-${dateStr}`);
    setStep(2);
  }

  async function handleStep2Submit() {
    if (!selectedAuftrag) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      const payload: Record<string, unknown> = {
        fertigstellungsdatum,
        status: abschlussStatus,
      };
      if (arbeitszeitStunden !== '') {
        payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      }
      if (interneNotizen.trim() !== '') {
        payload.interne_notizen = interneNotizen;
      }
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, payload);
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setStep2Saving(false);
    }
  }

  async function handleStep3Submit() {
    if (!selectedAuftrag) return;
    if (!rechnungsnummer.trim() || !rechnungsdatum || !betragNetto) return;
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        rechnungsnummer: rechnungsnummer.trim(),
        rechnungsdatum,
        betrag_netto: parseFloat(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      };
      if (betragBrutto !== '') {
        payload.betrag_brutto = parseFloat(betragBrutto);
      }
      if (zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      if (faelligkeitsdatum !== '') {
        payload.faelligkeitsdatum = faelligkeitsdatum;
      }
      if (rechnungNotizen.trim() !== '') {
        payload.notizen = rechnungNotizen;
      }
      await LivingAppsService.createRechnungenEntry(payload);
      setCreatedRechnungsnummer(rechnungsnummer.trim());
      setCreatedBetragBrutto(betragBrutto || betragNetto);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setStep3Saving(false);
    }
  }

  function handleReset() {
    setSelectedAuftrag(null);
    setFertigstellungsdatum(TODAY);
    setAbschlussStatus(ABSCHLUSS_STATUS_OPTIONS[0]?.key ?? 'abgeschlossen');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(TODAY);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setStep3Error(null);
    setCreatedRechnungsnummer('');
    setCreatedBetragBrutto('');
    setStep(1);
  }

  // Live context panel: shown in steps 2 and 3
  function ContextPanel() {
    if (!selectedAuftrag) return null;
    const nettoVal = betragNetto !== '' ? parseFloat(betragNetto) : null;
    const bruttoVal = betragBrutto !== '' ? parseFloat(betragBrutto) : null;
    return (
      <div className="rounded-2xl border bg-secondary/40 p-4 space-y-2 text-sm">
        <div className="font-semibold text-foreground flex items-center gap-2">
          <IconClipboardCheck size={16} stroke={1.5} className="text-primary" />
          {selectedAuftrag.fields.auftragsnummer ?? '—'}
        </div>
        <div className="text-muted-foreground line-clamp-2">
          {selectedAuftrag.fields.arbeitsbeschreibung ?? '—'}
        </div>
        {selectedAuftrag.kundeName && (
          <div className="text-muted-foreground">Kunde: {selectedAuftrag.kundeName}</div>
        )}
        <div>
          <StatusBadge statusKey={selectedAuftrag.fields.status?.key} label={selectedAuftrag.fields.status?.label} />
        </div>
        {step === 3 && (nettoVal !== null || bruttoVal !== null) && (
          <div className="border-t pt-2 mt-2 space-y-1">
            {nettoVal !== null && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Netto</span>
                <span className="font-medium">{nettoVal.toFixed(2)} €</span>
              </div>
            )}
            {bruttoVal !== null && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Brutto</span>
                <span className="font-semibold text-primary">{bruttoVal.toFixed(2)} €</span>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Reparaturauftrag abschließen und Rechnung erstellen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Auftrag wählen ─────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={enrichedAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? '(kein Auftragsnummer)',
            subtitle: [
              a.kundeName,
              a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
              a.fields.arbeitsbeschreibung
                ? a.fields.arbeitsbeschreibung.length > 60
                  ? a.fields.arbeitsbeschreibung.slice(0, 60) + '…'
                  : a.fields.arbeitsbeschreibung
                : null,
            ].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            icon: <IconClipboardCheck size={20} stroke={1.5} className="text-primary" />,
          }))}
          onSelect={handleAuftragSelect}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden."
          emptyIcon={<IconClipboardCheck size={32} stroke={1.5} className="text-muted-foreground" />}
        />
      )}

      {/* ── Step 2: Abschluss bestätigen ──────────────────────── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            <ContextPanel />

            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold text-foreground">Abschlussdetails erfassen</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="fertigstellungsdatum">
                    Fertigstellungsdatum <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="fertigstellungsdatum"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="abschluss-status">
                    Status <span className="text-destructive">*</span>
                  </Label>
                  <Select value={abschlussStatus} onValueChange={setAbschlussStatus}>
                    <SelectTrigger id="abschluss-status">
                      <SelectValue placeholder="Status wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      {ABSCHLUSS_STATUS_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    min="0"
                    step="0.5"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z. B. 2.5"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="interne-notizen">Interne Notizen</Label>
                <Textarea
                  id="interne-notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Optionale Notizen zur Reparatur …"
                  rows={3}
                />
              </div>

              {step2Error && (
                <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                  <IconAlertCircle size={16} stroke={1.5} className="mt-0.5 shrink-0" />
                  {step2Error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="w-full sm:w-auto"
                  disabled={step2Saving}
                >
                  Zurück
                </Button>
                <Button
                  onClick={handleStep2Submit}
                  disabled={step2Saving || !fertigstellungsdatum || !abschlussStatus}
                  className="w-full sm:w-auto"
                >
                  {step2Saving ? (
                    <><IconLoader2 size={16} stroke={1.5} className="animate-spin mr-2" />Wird gespeichert …</>
                  ) : (
                    'Weiter zu Schritt 3'
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen ausgewählten Auftrag.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Rechnung anlegen ───────────────────────────── */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            <ContextPanel />

            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <div className="flex items-center gap-2">
                <IconFileInvoice size={20} stroke={1.5} className="text-primary" />
                <h3 className="font-semibold text-foreground">Rechnung anlegen</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="rechnungsnummer">
                    Rechnungsnummer <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsnummer"
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                    placeholder={`RE-${format(new Date(), 'yyyy-MM-dd')}`}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="rechnungsdatum">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsdatum"
                    type="date"
                    value={rechnungsdatum}
                    onChange={e => setRechnungsdatum(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="betrag-netto">
                    Betrag Netto (€) <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="betrag-netto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragNetto}
                    onChange={e => setBetragNetto(e.target.value)}
                    placeholder="0.00"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="betrag-brutto">Betrag Brutto (€)</Label>
                  <Input
                    id="betrag-brutto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragBrutto}
                    onChange={e => setBetragBrutto(e.target.value)}
                    placeholder="0.00"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="zahlungsstatus">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </Label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger id="zahlungsstatus">
                      <SelectValue placeholder="Status wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      {RECHNUNGEN_ZAHLUNGSSTATUS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart">
                      <SelectValue placeholder="Bitte wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {RECHNUNGEN_ZAHLUNGSART.map(o => (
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
                <Label htmlFor="rechnung-notizen">Notizen</Label>
                <Textarea
                  id="rechnung-notizen"
                  value={rechnungNotizen}
                  onChange={e => setRechnungNotizen(e.target.value)}
                  placeholder="Optionale Notizen zur Rechnung …"
                  rows={3}
                />
              </div>

              {step3Error && (
                <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3 text-sm text-destructive">
                  <IconAlertCircle size={16} stroke={1.5} className="mt-0.5 shrink-0" />
                  {step3Error}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  variant="outline"
                  onClick={() => setStep(2)}
                  className="w-full sm:w-auto"
                  disabled={step3Saving}
                >
                  Zurück
                </Button>
                <Button
                  onClick={handleStep3Submit}
                  disabled={step3Saving || !rechnungsnummer.trim() || !rechnungsdatum || !betragNetto}
                  className="w-full sm:w-auto"
                >
                  {step3Saving ? (
                    <><IconLoader2 size={16} stroke={1.5} className="animate-spin mr-2" />Rechnung wird erstellt …</>
                  ) : (
                    'Rechnung anlegen'
                  )}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen abgeschlossenen Auftrag.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 4: Bestätigung ────────────────────────────────── */}
      {step === 4 && (
        <div className="flex flex-col items-center text-center py-8 space-y-6">
          <div className="rounded-full bg-primary/10 p-5">
            <IconCircleCheck size={48} stroke={1.5} className="text-primary" />
          </div>

          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-foreground">Auftrag erfolgreich abgeschlossen!</h2>
            <p className="text-muted-foreground text-sm max-w-sm">
              Der Auftrag wurde abgeschlossen und die Rechnung wurde angelegt.
            </p>
          </div>

          {(selectedAuftrag || createdRechnungsnummer) && (
            <div className="rounded-2xl border bg-secondary/40 p-5 text-left w-full max-w-sm space-y-3">
              {selectedAuftrag && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Auftrag</span>
                  <span className="font-semibold">{selectedAuftrag.fields.auftragsnummer ?? '—'}</span>
                </div>
              )}
              {createdRechnungsnummer && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Rechnungsnummer</span>
                  <span className="font-semibold">{createdRechnungsnummer}</span>
                </div>
              )}
              {createdBetragBrutto && (
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Betrag (Brutto)</span>
                  <span className="font-semibold text-primary">{parseFloat(createdBetragBrutto).toFixed(2)} €</span>
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button variant="outline" onClick={handleReset} className="w-full sm:w-auto">
              Weiteren Auftrag abschließen
            </Button>
            <Button asChild className="w-full sm:w-auto">
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
