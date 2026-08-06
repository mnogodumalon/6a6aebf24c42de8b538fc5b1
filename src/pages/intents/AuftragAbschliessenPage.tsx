/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Auftrag abschließen (Status + Notizen) →
 *        3) Rechnung erfassen → 4) Bestätigung.
 * Reads: auftraege (EnrichedAuftraege). Writes: auftraege (updateAuftraegeEntry),
 *        rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { de } from 'date-fns/locale';
import {
  IconCheck,
  IconFileInvoice,
  IconCurrencyEuro,
  IconAlertCircle,
  IconClipboardList,
} from '@tabler/icons-react';

import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { useDashboardData } from '@/hooks/useDashboardData';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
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

const TODAY = format(new Date(), 'yyyy-MM-dd');

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll } = useDashboardData();

  // Wizard step state
  const [step, setStep] = useState(1);

  // Step 1 — Auftrag selection
  const [selectedAuftrag, setSelectedAuftrag] = useState<EnrichedAuftraege | null>(null);

  // Step 2 — Abschluss form
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [interneNotizen, setInterneNotizen] = useState('');
  const [abschlussLoading, setAbschlussLoading] = useState(false);
  const [abschlussError, setAbschlussError] = useState<string | null>(null);

  // Step 3 — Rechnung form
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [bruttoManuallyEdited, setBruttoManuallyEdited] = useState(false);
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState('offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [rechnungLoading, setRechnungLoading] = useState(false);
  const [rechnungError, setRechnungError] = useState<string | null>(null);

  // Step 4 — success state
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');
  const [createdBetragBrutto, setCreatedBetragBrutto] = useState('');

  // Filter eligible auftraege: offen, in_bearbeitung, warten_auf_teile
  const eligibleAuftraege = useMemo(
    () =>
      (auftraege as EnrichedAuftraege[]).filter((a) => {
        const key = a.fields.status?.key;
        return key === 'offen' || key === 'in_bearbeitung' || key === 'warten_auf_teile';
      }),
    [auftraege]
  );

  // Live brutto preview
  const bruttoVorschau = useMemo(() => {
    const netto = parseFloat(betragNetto);
    if (!isNaN(netto) && netto > 0) {
      return (netto * 1.19).toFixed(2);
    }
    return '';
  }, [betragNetto]);

  // Sync brutto suggestion when netto changes (unless user manually overrode)
  const handleNettoChange = (val: string) => {
    setBetragNetto(val);
    if (!bruttoManuallyEdited) {
      const netto = parseFloat(val);
      if (!isNaN(netto) && netto > 0) {
        setBetragBrutto((netto * 1.19).toFixed(2));
      } else {
        setBetragBrutto('');
      }
    }
  };

  const handleBruttoChange = (val: string) => {
    setBetragBrutto(val);
    setBruttoManuallyEdited(true);
  };

  // Step 1 → select auftrag and go to step 2
  const handleSelectAuftrag = (id: string) => {
    const found = eligibleAuftraege.find((a) => a.record_id === id) ?? null;
    setSelectedAuftrag(found);
    setStep(2);
  };

  // Step 2 → update auftrag status to abgeschlossen
  const handleAbschliessen = async () => {
    if (!selectedAuftrag) return;
    setAbschlussLoading(true);
    setAbschlussError(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      setStep(3);
    } catch {
      setAbschlussError('Fehler beim Abschließen des Auftrags. Bitte versuche es erneut.');
    } finally {
      setAbschlussLoading(false);
    }
  };

  // Step 3 → create rechnung
  const handleRechnungErstellen = async () => {
    if (!selectedAuftrag) return;
    if (!rechnungsnummer.trim()) {
      setRechnungError('Bitte gib eine Rechnungsnummer ein.');
      return;
    }
    if (!rechnungsdatum) {
      setRechnungError('Bitte gib ein Rechnungsdatum ein.');
      return;
    }
    const nettoNum = parseFloat(betragNetto);
    if (isNaN(nettoNum) || nettoNum <= 0) {
      setRechnungError('Bitte gib einen gültigen Nettobetrag ein.');
      return;
    }
    setRechnungLoading(true);
    setRechnungError(null);
    try {
      const bruttoNum = parseFloat(betragBrutto);
      await LivingAppsService.createRechnungenEntry({
        rechnungsnummer: rechnungsnummer.trim(),
        rechnungsdatum,
        betrag_netto: nettoNum,
        betrag_brutto: !isNaN(bruttoNum) && bruttoNum > 0 ? bruttoNum : undefined,
        zahlungsstatus: zahlungsstatusKey,
        zahlungsart: zahlungsartKey !== 'none' ? zahlungsartKey : undefined,
        faelligkeitsdatum: faelligkeitsdatum || undefined,
        notizen: rechnungNotizen || undefined,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      });
      setCreatedRechnungsnummer(rechnungsnummer.trim());
      setCreatedBetragBrutto(
        !isNaN(bruttoNum) && bruttoNum > 0
          ? bruttoNum.toFixed(2)
          : (nettoNum * 1.19).toFixed(2)
      );
      setStep(4);
    } catch {
      setRechnungError('Fehler beim Erstellen der Rechnung. Bitte versuche es erneut.');
    } finally {
      setRechnungLoading(false);
    }
  };

  // Reset wizard for a new flow
  const handleReset = () => {
    setSelectedAuftrag(null);
    setFertigstellungsdatum(TODAY);
    setInterneNotizen('');
    setAbschlussError(null);
    setRechnungsnummer('');
    setRechnungsdatum(TODAY);
    setBetragNetto('');
    setBetragBrutto('');
    setBruttoManuallyEdited(false);
    setZahlungsstatusKey('offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setRechnungError(null);
    setCreatedRechnungsnummer('');
    setCreatedBetragBrutto('');
    setStep(1);
  };

  // Context bar shown in steps 2–4
  const contextBar =
    selectedAuftrag ? (
      <div className="flex flex-wrap items-center gap-3 rounded-xl bg-secondary px-4 py-2 text-sm mb-4">
        <span className="font-medium text-foreground">
          {selectedAuftrag.fields.auftragsnummer ?? '—'}
        </span>
        <span className="text-muted-foreground">{selectedAuftrag.kundeName}</span>
        {selectedAuftrag.fields.fahrzeug && (
          <span className="text-muted-foreground">{selectedAuftrag.fahrzeugName}</span>
        )}
        {selectedAuftrag.fields.status && (
          <StatusBadge
            statusKey={selectedAuftrag.fields.status.key}
            label={selectedAuftrag.fields.status.label}
          />
        )}
      </div>
    ) : null;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Werkstattauftrag fertigstellen und Rechnung erstellen"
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
      {/* ───── Schritt 1: Auftrag wählen ───── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map((a) => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? '(kein Auftrag)',
            subtitle: [
              a.kundeName,
              a.fahrzeugName,
              a.fields.eingangsdatum
                ? format(new Date(a.fields.eingangsdatum), 'dd.MM.yyyy', { locale: de })
                : '',
            ]
              .filter(Boolean)
              .join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              {
                label: 'Arbeit',
                value: a.fields.arbeitszeit_stunden
                  ? `${a.fields.arbeitszeit_stunden} Std.`
                  : '—',
              },
            ],
            icon: <IconClipboardList size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden"
          emptyIcon={<IconClipboardList size={32} className="text-muted-foreground" />}
        />
      )}

      {/* ───── Schritt 2: Auftrag abschließen ───── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {contextBar}

            {/* Read-only Auftragszusammenfassung */}
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold text-foreground">Auftragszusammenfassung</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Auftragsnummer</p>
                  <p className="text-sm font-medium">
                    {selectedAuftrag.fields.auftragsnummer ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Eingangsdatum</p>
                  <p className="text-sm">
                    {selectedAuftrag.fields.eingangsdatum
                      ? format(new Date(selectedAuftrag.fields.eingangsdatum), 'dd.MM.yyyy', {
                          locale: de,
                        })
                      : '—'}
                  </p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-xs text-muted-foreground mb-1">Arbeitsbeschreibung</p>
                  <p className="text-sm whitespace-pre-wrap">
                    {selectedAuftrag.fields.arbeitsbeschreibung ?? '—'}
                  </p>
                </div>
                {selectedAuftrag.fields.ersatzteile && (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground mb-1">Ersatzteile</p>
                    <p className="text-sm whitespace-pre-wrap">
                      {selectedAuftrag.fields.ersatzteile}
                    </p>
                  </div>
                )}
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Arbeitszeit</p>
                  <p className="text-sm">
                    {selectedAuftrag.fields.arbeitszeit_stunden != null
                      ? `${selectedAuftrag.fields.arbeitszeit_stunden} Stunden`
                      : '—'}
                  </p>
                </div>
              </div>
            </div>

            {/* Abschluss-Mini-Formular */}
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold text-foreground">Abschluss bestätigen</h3>

              <div className="space-y-2">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={(e) => setFertigstellungsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="interne_notizen">Interne Notizen (optional)</Label>
                <Textarea
                  id="interne_notizen"
                  placeholder="Abschlussnotizen, Hinweise für den Kunden …"
                  value={interneNotizen}
                  onChange={(e) => setInterneNotizen(e.target.value)}
                  rows={3}
                />
              </div>

              {abschlussError && (
                <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <IconAlertCircle size={16} />
                  {abschlussError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => setStep(1)}
                >
                  Zurück
                </Button>
                <Button
                  className="w-full sm:w-auto"
                  disabled={abschlussLoading || !fertigstellungsdatum}
                  onClick={handleAbschliessen}
                >
                  <IconCheck size={16} className="mr-2" />
                  {abschlussLoading ? 'Wird gespeichert …' : 'Auftrag abschließen'}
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

      {/* ───── Schritt 3: Rechnung erfassen ───── */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {contextBar}

            <div className="rounded-2xl border bg-card p-5 space-y-5">
              <div className="flex items-center gap-2">
                <IconFileInvoice size={20} className="text-primary" />
                <h3 className="font-semibold text-foreground">Rechnung erstellen</h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Rechnungsnummer */}
                <div className="space-y-2">
                  <Label htmlFor="rechnungsnummer">
                    Rechnungsnummer <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsnummer"
                    placeholder="z. B. RE-2026-001"
                    value={rechnungsnummer}
                    onChange={(e) => setRechnungsnummer(e.target.value)}
                  />
                </div>

                {/* Rechnungsdatum */}
                <div className="space-y-2">
                  <Label htmlFor="rechnungsdatum">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="rechnungsdatum"
                    type="date"
                    value={rechnungsdatum}
                    onChange={(e) => setRechnungsdatum(e.target.value)}
                  />
                </div>

                {/* Betrag Netto */}
                <div className="space-y-2">
                  <Label htmlFor="betrag_netto">
                    Betrag Netto (€) <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="betrag_netto"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0,00"
                    value={betragNetto}
                    onChange={(e) => handleNettoChange(e.target.value)}
                  />
                </div>

                {/* Betrag Brutto */}
                <div className="space-y-2">
                  <Label htmlFor="betrag_brutto">Betrag Brutto (€)</Label>
                  <Input
                    id="betrag_brutto"
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0,00"
                    value={betragBrutto}
                    onChange={(e) => handleBruttoChange(e.target.value)}
                  />
                  {bruttoVorschau && !bruttoManuallyEdited && (
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                      <IconCurrencyEuro size={12} />
                      Vorschlag inkl. 19% MwSt.: {bruttoVorschau} €
                    </p>
                  )}
                </div>

                {/* Zahlungsstatus */}
                <div className="space-y-2">
                  <Label htmlFor="zahlungsstatus">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </Label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger id="zahlungsstatus" className="w-full">
                      <SelectValue placeholder="Status wählen …" />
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

                {/* Zahlungsart */}
                <div className="space-y-2">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart" className="w-full">
                      <SelectValue placeholder="Zahlungsart wählen …" />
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

                {/* Fälligkeitsdatum */}
                <div className="space-y-2">
                  <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                  <Input
                    id="faelligkeitsdatum"
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={(e) => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>

                {/* Notizen */}
                <div className="sm:col-span-2 space-y-2">
                  <Label htmlFor="rechnung_notizen">Notizen (optional)</Label>
                  <Textarea
                    id="rechnung_notizen"
                    placeholder="Hinweise zur Rechnung …"
                    value={rechnungNotizen}
                    onChange={(e) => setRechnungNotizen(e.target.value)}
                    rows={3}
                  />
                </div>
              </div>

              {/* Auftragsbezug (read-only info) */}
              <div className="rounded-lg bg-secondary px-4 py-3 text-sm text-muted-foreground">
                Rechnung wird automatisch mit Auftrag{' '}
                <span className="font-medium text-foreground">
                  {selectedAuftrag.fields.auftragsnummer ?? '—'}
                </span>{' '}
                verknüpft.
              </div>

              {rechnungError && (
                <div className="flex items-center gap-2 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  <IconAlertCircle size={16} />
                  {rechnungError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-2">
                <Button
                  variant="outline"
                  className="w-full sm:w-auto"
                  onClick={() => setStep(2)}
                >
                  Zurück
                </Button>
                <Button
                  className="w-full sm:w-auto"
                  disabled={rechnungLoading}
                  onClick={handleRechnungErstellen}
                >
                  <IconFileInvoice size={16} className="mr-2" />
                  {rechnungLoading ? 'Wird erstellt …' : 'Rechnung erstellen'}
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

      {/* ───── Schritt 4: Fertig ───── */}
      {step === 4 && (
        <div className="flex flex-col items-center text-center py-10 space-y-6">
          <div className="rounded-full bg-primary/10 p-5">
            <IconCheck size={40} className="text-primary" stroke={2} />
          </div>
          <div className="space-y-2 max-w-md">
            <h2 className="text-xl font-bold text-foreground">Auftrag abgeschlossen!</h2>
            <p className="text-muted-foreground text-sm">
              Der Auftrag wurde erfolgreich abgeschlossen und die Rechnung wurde erstellt.
            </p>
          </div>

          {/* Zusammenfassung */}
          <div className="w-full max-w-sm rounded-2xl border bg-card p-5 text-left space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Auftragsnummer</span>
              <span className="text-sm font-medium">
                {selectedAuftrag?.fields.auftragsnummer ?? '—'}
              </span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Rechnungsnummer</span>
              <span className="text-sm font-medium">{createdRechnungsnummer}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Betrag Brutto</span>
              <span className="text-sm font-semibold text-primary">
                {createdBetragBrutto} €
              </span>
            </div>
            {selectedAuftrag && (
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Kunde</span>
                <span className="text-sm">{selectedAuftrag.kundeName}</span>
              </div>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
            <Button variant="outline" className="w-full" onClick={handleReset}>
              Weiteren Auftrag abschließen
            </Button>
            <Button className="w-full" asChild>
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
