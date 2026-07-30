/**
 * Auftrag abschließen — 4-Schritt-Wizard für die Kfz-Werkstatt.
 * Steps: 1) Auftrag auswählen → 2) Auftrag finalisieren → 3) Rechnung erstellen → 4) Bestätigung.
 * Reads: auftraege, kunden, fahrzeuge. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Auftraege } from '@/types/app';
import {
  IconCar,
  IconCheck,
  IconFileInvoice,
  IconArrowLeft,
} from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Auftrag' },
  { label: 'Finalisieren' },
  { label: 'Rechnung' },
  { label: 'Bestätigung' },
];

const TODAY = new Date().toISOString().slice(0, 10);
const FOURTEEN_DAYS = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' }).format(value);
}

const statusOptions = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const finalStatusKeys = new Set(['abgeschlossen', 'storniert']);
const defaultFinalStatusKey = statusOptions.find(o => o.key === 'abgeschlossen')?.key ?? '';
const zahlungsstatusOptions = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const zahlungsartOptions = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll, kundenMap, fahrzeugeMap } = useDashboardData();
  const [searchParams] = useSearchParams();

  // Step state — read from URL on mount
  const urlStep = parseInt(searchParams.get('step') ?? '1', 10);
  const [step, setStep] = useState(isNaN(urlStep) || urlStep < 1 || urlStep > 4 ? 1 : urlStep);

  // Step 1: selected auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(
    searchParams.get('auftragId') ?? null
  );

  // Step 2: finalize form
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState<string>('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [selectedStatus, setSelectedStatus] = useState(defaultFinalStatusKey);
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: invoice form
  const [rechnungsnummer, setRechnungsnummer] = useState(`R-${Date.now().toString().slice(-6)}`);
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState(FOURTEEN_DAYS);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatus, setZahlungsstatus] = useState(zahlungsstatusOptions[0]?.key ?? '');
  const [zahlungsart, setZahlungsart] = useState(zahlungsartOptions[0]?.key ?? '');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4: created invoice info
  const [_createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');
  const [createdBetragBrutto, setCreatedBetragBrutto] = useState(0);
  const [createdZahlungsstatus, setCreatedZahlungsstatus] = useState('');
  const [createdZahlungsstatusLabel, setCreatedZahlungsstatusLabel] = useState('');
  const [createdFaelligkeitsdatum, setCreatedFaelligkeitsdatum] = useState('');

  // Pre-select auftrag from URL param and jump to step 2
  useEffect(() => {
    const auftragId = searchParams.get('auftragId');
    if (auftragId && auftraege.length > 0) {
      const found = auftraege.find(a => a.record_id === auftragId);
      if (found) {
        setSelectedAuftragId(auftragId);
        prefillStep2(found);
        setStep(2);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auftraege]);

  function prefillStep2(auftrag: Auftraege) {
    setArbeitszeitStunden(auftrag.fields.arbeitszeit_stunden != null ? String(auftrag.fields.arbeitszeit_stunden) : '');
    setErsatzteile(auftrag.fields.ersatzteile ?? '');
    setInterneNotizen(auftrag.fields.interne_notizen ?? '');
    setSelectedStatus(defaultFinalStatusKey || (statusOptions[0]?.key ?? ''));
  }

  const selectedAuftrag = useMemo(
    () => auftraege.find(a => a.record_id === selectedAuftragId) ?? null,
    [auftraege, selectedAuftragId]
  );

  // Filter: only open / in-progress orders
  const offeneAuftraege = useMemo(
    () => auftraege.filter(a => !finalStatusKeys.has(a.fields.status?.key ?? '')),
    [auftraege]
  );

  function getKundeName(auftrag: Auftraege): string {
    const id = extractRecordId(auftrag.fields.kunde);
    if (!id) return '—';
    const k = kundenMap.get(id);
    return k ? `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() : '—';
  }

  function getFahrzeugKennzeichen(auftrag: Auftraege): string {
    const id = extractRecordId(auftrag.fields.fahrzeug);
    if (!id) return '—';
    const f = fahrzeugeMap.get(id);
    return f?.fields.kennzeichen ?? '—';
  }

  // Auto-calculate brutto from netto
  function handleNettoChange(val: string) {
    setBetragNetto(val);
    const netto = parseFloat(val);
    if (!isNaN(netto)) {
      setBetragBrutto((Math.round(netto * 1.19 * 100) / 100).toFixed(2));
    }
  }

  async function handleStep2Submit() {
    if (!selectedAuftragId) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        fertigstellungsdatum,
        arbeitszeit_stunden: arbeitszeitStunden !== '' ? parseFloat(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
        status: selectedStatus,
      });
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern');
    } finally {
      setStep2Saving(false);
    }
  }

  async function handleStep3Submit() {
    if (!selectedAuftragId) return;
    if (!rechnungsnummer.trim()) { setStep3Error('Rechnungsnummer ist erforderlich.'); return; }
    if (!betragNetto || isNaN(parseFloat(betragNetto))) { setStep3Error('Bitte gib einen gültigen Nettobetrag ein.'); return; }
    if (!betragBrutto || isNaN(parseFloat(betragBrutto))) { setStep3Error('Bitte gib einen gültigen Bruttobetrag ein.'); return; }

    setStep3Saving(true);
    setStep3Error(null);
    try {
      const result = await LivingAppsService.createRechnungenEntry({
        rechnungsnummer: rechnungsnummer.trim(),
        rechnungsdatum,
        faelligkeitsdatum,
        betrag_netto: parseFloat(betragNetto),
        betrag_brutto: parseFloat(betragBrutto),
        zahlungsstatus,
        zahlungsart,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
        notizen: rechnungNotizen || undefined,
      });
      setCreatedRechnungId(result.record_id);
      setCreatedRechnungsnummer(rechnungsnummer.trim());
      setCreatedBetragBrutto(parseFloat(betragBrutto));
      setCreatedZahlungsstatus(zahlungsstatus);
      setCreatedZahlungsstatusLabel(
        zahlungsstatusOptions.find(o => o.key === zahlungsstatus)?.label ?? zahlungsstatus
      );
      setCreatedFaelligkeitsdatum(faelligkeitsdatum);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung');
    } finally {
      setStep3Saving(false);
    }
  }

  function handleReset() {
    setSelectedAuftragId(null);
    setFertigstellungsdatum(TODAY);
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setSelectedStatus(defaultFinalStatusKey);
    setRechnungsnummer(`R-${Date.now().toString().slice(-6)}`);
    setRechnungsdatum(TODAY);
    setFaelligkeitsdatum(FOURTEEN_DAYS);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatus(zahlungsstatusOptions[0]?.key ?? '');
    setZahlungsart(zahlungsartOptions[0]?.key ?? '');
    setRechnungNotizen('');
    setStep2Error(null);
    setStep3Error(null);
    setCreatedRechnungId(null);
    setStep(1);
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
      {/* Step 1: Auftrag auswählen */}
      {step === 1 && (
        <div className="space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Offenen Auftrag auswählen</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Wähle den Auftrag, den du abschließen möchtest.
            </p>
          </div>
          <EntitySelectStep
            items={offeneAuftraege.map(a => ({
              id: a.record_id,
              title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
              subtitle: `Fahrzeug: ${getFahrzeugKennzeichen(a)} | Kunde: ${getKundeName(a)}`,
              status: a.fields.status
                ? { key: a.fields.status.key, label: a.fields.status.label }
                : undefined,
              stats: [
                { label: 'Eingang', value: a.fields.eingangsdatum ?? '—' },
                { label: 'Stunden', value: a.fields.arbeitszeit_stunden != null ? String(a.fields.arbeitszeit_stunden) : '—' },
              ],
              icon: <IconCar size={20} className="text-primary" />,
            }))}
            onSelect={(id) => {
              setSelectedAuftragId(id);
              const auftrag = auftraege.find(a => a.record_id === id);
              if (auftrag) prefillStep2(auftrag);
              setStep(2);
            }}
            searchPlaceholder="Auftrag suchen..."
            emptyIcon={<IconCar size={32} />}
            emptyText="Keine offenen Aufträge gefunden."
          />
        </div>
      )}

      {/* Step 2: Auftrag finalisieren */}
      {step === 2 && selectedAuftrag && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Auftrag finalisieren</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Aktualisiere die Auftragsdaten vor dem Abschluss.
            </p>
          </div>

          {/* Context card */}
          <Card className="overflow-hidden border-primary/20 bg-primary/5">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 flex-wrap">
                <IconCar size={16} className="text-primary shrink-0" />
                <span className="text-sm font-medium text-foreground">
                  {selectedAuftrag.fields.auftragsnummer ?? '—'}
                </span>
                <span className="text-muted-foreground text-sm">·</span>
                <span className="text-sm text-muted-foreground">
                  Fahrzeug: {getFahrzeugKennzeichen(selectedAuftrag)}
                </span>
                <span className="text-muted-foreground text-sm">·</span>
                <span className="text-sm text-muted-foreground">
                  Kunde: {getKundeName(selectedAuftrag)}
                </span>
                {selectedAuftrag.fields.status && (
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status.key}
                    label={selectedAuftrag.fields.status.label}
                  />
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-xs text-muted-foreground mt-2 line-clamp-2">
                  {selectedAuftrag.fields.arbeitsbeschreibung}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Finalize form */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum *</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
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

            <div className="space-y-1.5">
              <Label htmlFor="ersatzteile">Ersatzteile</Label>
              <Textarea
                id="ersatzteile"
                value={ersatzteile}
                onChange={e => setErsatzteile(e.target.value)}
                placeholder="Verbaute Ersatzteile auflisten..."
                rows={3}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="interne-notizen">Interne Notizen (optional)</Label>
              <Textarea
                id="interne-notizen"
                value={interneNotizen}
                onChange={e => setInterneNotizen(e.target.value)}
                placeholder="Nur für interne Zwecke..."
                rows={2}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="status">Status</Label>
              <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                <SelectTrigger id="status" className="w-full">
                  <SelectValue placeholder="Status wählen" />
                </SelectTrigger>
                <SelectContent>
                  {statusOptions.map(o => (
                    <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {step2Error && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{step2Error}</p>
          )}

          <div className="flex gap-3 flex-wrap">
            <Button
              variant="outline"
              onClick={() => setStep(1)}
              className="gap-1.5"
            >
              <IconArrowLeft size={15} />
              Zurück
            </Button>
            <Button
              onClick={handleStep2Submit}
              disabled={step2Saving || !fertigstellungsdatum}
              className="gap-1.5"
            >
              {step2Saving ? 'Speichern...' : 'Weiter zur Rechnung'}
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && selectedAuftrag && (
        <div className="space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Rechnung erstellen</h2>
            <p className="text-sm text-muted-foreground mt-0.5">
              Erstelle die Rechnung für diesen Auftrag.
            </p>
          </div>

          {/* Context card */}
          <Card className="overflow-hidden border-primary/20 bg-primary/5">
            <CardContent className="p-4">
              <div className="flex items-center gap-2 flex-wrap text-sm">
                <IconFileInvoice size={16} className="text-primary shrink-0" />
                <span className="font-medium text-foreground">
                  Auftrag: {selectedAuftrag.fields.auftragsnummer ?? '—'}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  Kunde: {getKundeName(selectedAuftrag)}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  Fahrzeug: {getFahrzeugKennzeichen(selectedAuftrag)}
                </span>
              </div>
            </CardContent>
          </Card>

          {/* Invoice form */}
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="rechnungsnummer">Rechnungsnummer *</Label>
                <Input
                  id="rechnungsnummer"
                  value={rechnungsnummer}
                  onChange={e => setRechnungsnummer(e.target.value)}
                  placeholder="R-123456"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="rechnungsdatum">Rechnungsdatum *</Label>
                <Input
                  id="rechnungsdatum"
                  type="date"
                  value={rechnungsdatum}
                  onChange={e => setRechnungsdatum(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum *</Label>
              <Input
                id="faelligkeitsdatum"
                type="date"
                value={faelligkeitsdatum}
                onChange={e => setFaelligkeitsdatum(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="betrag-netto">Betrag Netto (€) *</Label>
                <Input
                  id="betrag-netto"
                  type="number"
                  min="0"
                  step="0.01"
                  value={betragNetto}
                  onChange={e => handleNettoChange(e.target.value)}
                  placeholder="0.00"
                />
                {betragNetto && !isNaN(parseFloat(betragNetto)) && (
                  <p className="text-xs text-muted-foreground">
                    inkl. 19% MwSt. = {formatCurrency(Math.round(parseFloat(betragNetto) * 1.19 * 100) / 100)}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="betrag-brutto">Betrag Brutto (€) *</Label>
                <Input
                  id="betrag-brutto"
                  type="number"
                  min="0"
                  step="0.01"
                  value={betragBrutto}
                  onChange={e => setBetragBrutto(e.target.value)}
                  placeholder="0.00"
                />
                <p className="text-xs text-muted-foreground">Kann manuell angepasst werden.</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="zahlungsstatus">Zahlungsstatus</Label>
                <Select value={zahlungsstatus} onValueChange={setZahlungsstatus}>
                  <SelectTrigger id="zahlungsstatus" className="w-full">
                    <SelectValue placeholder="Status wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {zahlungsstatusOptions.map(o => (
                      <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="zahlungsart">Zahlungsart</Label>
                <Select value={zahlungsart} onValueChange={setZahlungsart}>
                  <SelectTrigger id="zahlungsart" className="w-full">
                    <SelectValue placeholder="Art wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {zahlungsartOptions.map(o => (
                      <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="rechnung-notizen">Notizen (optional)</Label>
              <Textarea
                id="rechnung-notizen"
                value={rechnungNotizen}
                onChange={e => setRechnungNotizen(e.target.value)}
                placeholder="Zahlungshinweise, Rabatte, etc."
                rows={2}
              />
            </div>
          </div>

          {step3Error && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{step3Error}</p>
          )}

          <div className="flex gap-3 flex-wrap">
            <Button
              variant="outline"
              onClick={() => setStep(2)}
              className="gap-1.5"
            >
              <IconArrowLeft size={15} />
              Zurück
            </Button>
            <Button
              onClick={handleStep3Submit}
              disabled={step3Saving}
              className="gap-1.5"
            >
              {step3Saving ? 'Rechnung wird erstellt...' : 'Rechnung erstellen'}
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Bestätigung */}
      {step === 4 && (
        <div className="space-y-6">
          <div className="flex flex-col items-center justify-center py-8 gap-4">
            <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center">
              <IconCheck size={32} className="text-green-600" stroke={2.5} />
            </div>
            <div className="text-center">
              <h2 className="text-xl font-bold text-foreground">Auftrag erfolgreich abgeschlossen!</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Rechnung wurde erstellt und dem Auftrag zugeordnet.
              </p>
            </div>
          </div>

          <Card className="overflow-hidden">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Zusammenfassung</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl bg-secondary p-3">
                  <p className="text-xs text-muted-foreground mb-0.5">Auftragsnummer</p>
                  <p className="text-sm font-semibold text-foreground">
                    {selectedAuftrag?.fields.auftragsnummer ?? '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-secondary p-3">
                  <p className="text-xs text-muted-foreground mb-0.5">Rechnungsnummer</p>
                  <p className="text-sm font-semibold text-foreground">{createdRechnungsnummer || '—'}</p>
                </div>
                <div className="rounded-xl bg-secondary p-3">
                  <p className="text-xs text-muted-foreground mb-0.5">Betrag (Brutto)</p>
                  <p className="text-lg font-bold text-foreground">
                    {formatCurrency(createdBetragBrutto)}
                  </p>
                </div>
                <div className="rounded-xl bg-secondary p-3">
                  <p className="text-xs text-muted-foreground mb-1">Zahlungsstatus</p>
                  <StatusBadge statusKey={createdZahlungsstatus} label={createdZahlungsstatusLabel} />
                </div>
                <div className="rounded-xl bg-secondary p-3 sm:col-span-2">
                  <p className="text-xs text-muted-foreground mb-0.5">Fälligkeitsdatum</p>
                  <p className="text-sm font-semibold text-foreground">{createdFaelligkeitsdatum || '—'}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex gap-3 flex-wrap">
            <Button onClick={handleReset} variant="outline" className="gap-1.5">
              <IconCar size={15} />
              Weiteren Auftrag abschließen
            </Button>
            <a href="#/">
              <Button className="gap-1.5">
                Zurück zum Dashboard
              </Button>
            </a>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
