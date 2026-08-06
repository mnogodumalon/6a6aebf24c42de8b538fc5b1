/**
 * Auftrag abschließen & Rechnung erstellen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Auftrag abschließen (status + fertigstellungsdatum) →
 *        3) Rechnung erstellen (rechnungsnummer, betrag, zahlungsstatus, …)
 * Reads: auftraege. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Auftraege } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { IconClipboardCheck, IconReceipt, IconAlertCircle } from '@tabler/icons-react';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUS_KEYS = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedAuftrag, setSelectedAuftrag] = useState<Auftraege | null>(null);

  // Step 2 state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(
    format(new Date(), 'yyyy-MM-dd')
  );
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 state
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState('offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [notizen, setNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);

  const eligibleAuftraege = auftraege.filter(
    (a) => a.fields.status && ELIGIBLE_STATUS_KEYS.has(a.fields.status.key)
  );

  const handleSelectAuftrag = (id: string) => {
    const found = auftraege.find((a) => a.record_id === id) ?? null;
    setSelectedAuftrag(found);
    setStep(2);
  };

  const handleAbschliessen = async () => {
    if (!selectedAuftrag) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
      });
      await fetchAll();
      setStep(3);
    } catch (e) {
      setStep2Error(e instanceof Error ? e.message : 'Fehler beim Abschließen des Auftrags.');
    } finally {
      setStep2Saving(false);
    }
  };

  const handleRechnungErstellen = async () => {
    if (!selectedAuftrag) return;
    if (createdRechnungId) {
      // Already created — idempotency guard
      setStep(4);
      return;
    }
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const netto = betragNetto ? parseFloat(betragNetto) : undefined;
      const brutto = betragBrutto ? parseFloat(betragBrutto) : undefined;

      const result = await LivingAppsService.createRechnungenEntry({
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: netto,
        betrag_brutto: brutto,
        zahlungsstatus: zahlungsstatusKey,
        zahlungsart: zahlungsartKey !== 'none' ? zahlungsartKey : undefined,
        faelligkeitsdatum: faelligkeitsdatum || undefined,
        notizen: notizen || undefined,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      });
      setCreatedRechnungId(result.record_id);
      setStep(4);
    } catch (e) {
      setStep3Error(e instanceof Error ? e.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedAuftrag(null);
    setFertigstellungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey('offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
  };

  const mwstBetrag =
    betragBrutto && betragNetto
      ? (parseFloat(betragBrutto) - parseFloat(betragNetto)).toFixed(2)
      : null;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung direkt erstellen"
      steps={[
        { label: 'Auftrag wählen' },
        { label: 'Abschließen' },
        { label: 'Rechnung' },
        { label: 'Fertig' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map((a) => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
            subtitle: a.fields.arbeitsbeschreibung
              ? a.fields.arbeitsbeschreibung.slice(0, 80) +
                (a.fields.arbeitsbeschreibung.length > 80 ? '…' : '')
              : a.fields.eingangsdatum ?? '–',
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              {
                label: 'Eingang',
                value: a.fields.eingangsdatum ?? '–',
              },
              {
                label: 'Stunden',
                value: a.fields.arbeitszeit_stunden != null
                  ? String(a.fields.arbeitszeit_stunden)
                  : '–',
              },
            ],
            icon: <IconClipboardCheck size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftragsnummer oder Beschreibung suchen …"
          emptyText="Keine offenen Aufträge gefunden."
        />
      )}

      {/* Step 2: Auftrag abschließen */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Auftragszusammenfassung */}
            <div className="rounded-2xl border bg-card p-5 space-y-4 overflow-hidden">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="font-semibold text-lg truncate min-w-0">
                  {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </h3>
                {selectedAuftrag.fields.status && (
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status.key}
                    label={selectedAuftrag.fields.status.label}
                  />
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {selectedAuftrag.fields.arbeitsbeschreibung}
                </p>
              )}
              <div className="grid grid-cols-2 gap-3 text-sm">
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <div>
                    <span className="text-muted-foreground">Arbeitszeit:</span>{' '}
                    <span className="font-medium">{selectedAuftrag.fields.arbeitszeit_stunden} Std.</span>
                  </div>
                )}
                {selectedAuftrag.fields.ersatzteile && (
                  <div className="col-span-2">
                    <span className="text-muted-foreground">Ersatzteile:</span>{' '}
                    <span className="font-medium line-clamp-2">{selectedAuftrag.fields.ersatzteile}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Mini-Formular */}
            <div className="rounded-2xl border p-5 space-y-4 overflow-hidden">
              <h4 className="font-medium text-base">Auftrag abschließen</h4>
              <div className="space-y-2">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={(e) => setFertigstellungsdatum(e.target.value)}
                  className="w-full"
                />
              </div>

              {step2Error && (
                <div className="flex items-center gap-2 text-destructive text-sm rounded-lg bg-destructive/10 p-3">
                  <IconAlertCircle size={16} stroke={2} />
                  {step2Error}
                </div>
              )}

              <div className="flex gap-3 flex-wrap">
                <Button
                  onClick={handleAbschliessen}
                  disabled={step2Saving || !fertigstellungsdatum}
                  className="flex-1 min-w-0"
                >
                  {step2Saving ? 'Wird abgeschlossen …' : 'Auftrag abschließen'}
                </Button>
                <Button variant="outline" onClick={() => setStep(1)}>
                  Zurück
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht die Auswahl aus Schritt 1.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Live-Feedback Karte */}
            <div className="rounded-2xl border bg-secondary p-4 space-y-2 overflow-hidden">
              <div className="flex items-center gap-2">
                <IconReceipt size={18} className="text-primary" stroke={2} />
                <span className="font-medium text-sm">
                  Rechnung für {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </span>
              </div>
              {mwstBetrag !== null && (
                <p className="text-sm text-muted-foreground">
                  MwSt.-Betrag:{' '}
                  <span className="font-semibold text-foreground">
                    {parseFloat(mwstBetrag).toLocaleString('de-DE', {
                      style: 'currency',
                      currency: 'EUR',
                    })}
                  </span>
                </p>
              )}
            </div>

            {/* Rechnungsformular */}
            <div className="rounded-2xl border p-5 space-y-4 overflow-hidden">
              <h4 className="font-medium text-base">Rechnungsdaten</h4>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="rechnungsnummer">
                    Rechnungsnummer <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsnummer"
                    value={rechnungsnummer}
                    onChange={(e) => setRechnungsnummer(e.target.value)}
                    placeholder="z. B. RE-2026-001"
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="rechnungsdatum">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsdatum"
                    type="date"
                    value={rechnungsdatum}
                    onChange={(e) => setRechnungsdatum(e.target.value)}
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="betrag-netto">
                    Betrag Netto (€) <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="betrag-netto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragNetto}
                    onChange={(e) => setBetragNetto(e.target.value)}
                    placeholder="0,00"
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="betrag-brutto">Betrag Brutto (€)</Label>
                  <Input
                    id="betrag-brutto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragBrutto}
                    onChange={(e) => setBetragBrutto(e.target.value)}
                    placeholder="0,00"
                    className="w-full"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="zahlungsstatus">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </Label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger id="zahlungsstatus" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map((o) => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart" className="w-full">
                      <SelectValue placeholder="Keine Angabe" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map((o) => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                  <Input
                    id="faelligkeitsdatum"
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={(e) => setFaelligkeitsdatum(e.target.value)}
                    className="w-full"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="notizen">Notizen</Label>
                <Textarea
                  id="notizen"
                  value={notizen}
                  onChange={(e) => setNotizen(e.target.value)}
                  placeholder="Interne Notizen zur Rechnung …"
                  rows={3}
                  className="w-full"
                />
              </div>

              {step3Error && (
                <div className="flex items-center gap-2 text-destructive text-sm rounded-lg bg-destructive/10 p-3">
                  <IconAlertCircle size={16} stroke={2} />
                  {step3Error}
                </div>
              )}

              <div className="flex gap-3 flex-wrap">
                <Button
                  onClick={handleRechnungErstellen}
                  disabled={step3Saving || !rechnungsnummer || !rechnungsdatum || !betragNetto || !zahlungsstatusKey}
                  className="flex-1 min-w-0"
                >
                  {step3Saving ? 'Rechnung wird erstellt …' : 'Rechnung erstellen'}
                </Button>
                <Button variant="outline" onClick={() => setStep(2)}>
                  Zurück
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht die Auswahl aus Schritt 1.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* Step 4: Fertig */}
      {step === 4 && (
        <div className="text-center py-12 space-y-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/10 text-primary">
            <IconReceipt size={32} stroke={1.5} />
          </div>
          <div className="space-y-2">
            <h3 className="text-xl font-semibold">Auftrag abgeschlossen!</h3>
            <p className="text-muted-foreground text-sm max-w-sm mx-auto">
              {selectedAuftrag?.fields.auftragsnummer
                ? `Auftrag ${selectedAuftrag.fields.auftragsnummer} wurde`
                : 'Der Auftrag wurde'}{' '}
              erfolgreich abgeschlossen und die Rechnung wurde angelegt.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button onClick={handleReset} variant="outline">
              Weiteren Auftrag abschließen
            </Button>
            <a href="#/">
              <Button className="w-full">Zurück zum Dashboard</Button>
            </a>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
