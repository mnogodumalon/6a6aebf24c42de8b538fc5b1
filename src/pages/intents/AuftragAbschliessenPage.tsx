/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag auswählen → 2) Auftrag abschließen → 3) Rechnung erstellen → 4) Zusammenfassung.
 * Reads: auftraege (EnrichedAuftraege). Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import { IconCheck, IconFileInvoice, IconAlertCircle, IconCircleCheck } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUSES = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1: Selected auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2: Abschließen form
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [abschliessenLoading, setAbschliessenLoading] = useState(false);
  const [abschliessenError, setAbschliessenError] = useState<string | null>(null);

  // Step 3: Rechnung form
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [rechnungLoading, setRechnungLoading] = useState(false);
  const [rechnungError, setRechnungError] = useState<string | null>(null);

  // Step 4: result ids for retry guard
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState<string | null>(null);
  const [createdBetragBrutto, setCreatedBetragBrutto] = useState<string | null>(null);

  const eligibleAuftraege = (auftraege as EnrichedAuftraege[]).filter(
    a => ELIGIBLE_STATUSES.has(a.fields.status?.key ?? '')
  );

  const selectedAuftrag = selectedAuftragId
    ? (auftraege as EnrichedAuftraege[]).find(a => a.record_id === selectedAuftragId) ?? null
    : null;

  const handleSelectAuftrag = (id: string) => {
    setSelectedAuftragId(id);
    setStep(2);
  };

  const handleAbschliessen = async () => {
    if (!selectedAuftragId) return;
    setAbschliessenLoading(true);
    setAbschliessenError(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        arbeitszeit_stunden: arbeitszeitStunden ? Number(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      setStep(3);
    } catch (e) {
      setAbschliessenError(e instanceof Error ? e.message : 'Fehler beim Abschließen des Auftrags.');
    } finally {
      setAbschliessenLoading(false);
    }
  };

  const handleRechnungErstellen = async () => {
    if (!selectedAuftragId) return;
    setRechnungLoading(true);
    setRechnungError(null);
    try {
      // Retry guard: only create if not already done
      let rId = createdRechnungId;
      if (!rId) {
        const rechnung = await LivingAppsService.createRechnungenEntry({
          rechnungsnummer,
          rechnungsdatum,
          betrag_netto: betragNetto ? Number(betragNetto) : undefined,
          betrag_brutto: betragBrutto ? Number(betragBrutto) : undefined,
          zahlungsstatus: zahlungsstatusKey,
          zahlungsart: zahlungsartKey !== 'none' ? zahlungsartKey : undefined,
          faelligkeitsdatum: faelligkeitsdatum || undefined,
          notizen: rechnungNotizen || undefined,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
        });
        rId = rechnung.record_id;
        setCreatedRechnungId(rId);
        setCreatedRechnungsnummer(rechnungsnummer);
        setCreatedBetragBrutto(betragBrutto);
      }
      await fetchAll();
      setStep(4);
    } catch (e) {
      setRechnungError(e instanceof Error ? e.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setRechnungLoading(false);
    }
  };

  const handleReset = () => {
    setSelectedAuftragId(null);
    setFertigstellungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setAbschliessenError(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setRechnungError(null);
    setCreatedRechnungId(null);
    setCreatedRechnungsnummer(null);
    setCreatedBetragBrutto(null);
    setStep(1);
  };

  const rechnungCanSubmit =
    rechnungsnummer.trim() !== '' &&
    rechnungsdatum !== '' &&
    betragNetto !== '' &&
    zahlungsstatusKey !== '';

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={[
        { label: 'Auftrag' },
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
      {/* Step 1: Auftrag auswählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? a.record_id,
            subtitle: [
              a.kundeName,
              a.fahrzeugName,
              a.fields.arbeitsbeschreibung
                ? a.fields.arbeitsbeschreibung.length > 60
                  ? a.fields.arbeitsbeschreibung.slice(0, 60) + '…'
                  : a.fields.arbeitsbeschreibung
                : null,
            ]
              .filter(Boolean)
              .join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: a.fields.eingangsdatum
              ? [{ label: 'Eingang', value: a.fields.eingangsdatum }]
              : [],
            icon: <IconFileInvoice size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftragsnummer, Kunde oder Kennzeichen …"
          emptyText="Keine offenen Aufträge gefunden"
          emptyIcon={<IconAlertCircle size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2: Auftrag abschließen */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6 max-w-xl">
            {/* Auftrag-Kontext */}
            <div className="rounded-2xl border bg-card p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-base truncate">
                  {selectedAuftrag.fields.auftragsnummer ?? selectedAuftrag.record_id}
                </span>
                {selectedAuftrag.fields.status && (
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status.key}
                    label={selectedAuftrag.fields.status.label}
                  />
                )}
              </div>
              <div className="text-sm text-muted-foreground">
                {selectedAuftrag.kundeName && <span>{selectedAuftrag.kundeName}</span>}
                {selectedAuftrag.fahrzeugName && (
                  <span> · {selectedAuftrag.fahrzeugName}</span>
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {selectedAuftrag.fields.arbeitsbeschreibung}
                </p>
              )}
            </div>

            {/* Formular */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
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

              <div className="space-y-1.5">
                <Label htmlFor="ersatzteile">Verwendete Ersatzteile</Label>
                <Textarea
                  id="ersatzteile"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Ersatzteile auflisten …"
                  rows={3}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="interne_notizen">Interne Notizen</Label>
                <Textarea
                  id="interne_notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Hinweise …"
                  rows={3}
                />
              </div>
            </div>

            {abschliessenError && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive flex items-start gap-2">
                <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
                {abschliessenError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(1)} className="w-full">
                Zurück
              </Button>
              <Button
                onClick={handleAbschliessen}
                disabled={abschliessenLoading || !fertigstellungsdatum}
                className="w-full"
              >
                {abschliessenLoading ? 'Wird gespeichert …' : 'Auftrag abschließen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht einen ausgewählten Auftrag aus Schritt 1.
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
          <div className="space-y-6 max-w-xl">
            {/* Auftrag-Kontext */}
            <div className="rounded-2xl border bg-card p-4 space-y-1">
              <div className="flex items-center gap-2">
                <IconCheck size={16} className="text-green-600 shrink-0" />
                <span className="text-sm font-medium">
                  Auftrag {selectedAuftrag.fields.auftragsnummer ?? selectedAuftrag.record_id} abgeschlossen
                </span>
              </div>
              <div className="text-sm text-muted-foreground pl-6">
                {selectedAuftrag.kundeName}
                {selectedAuftrag.fahrzeugName ? ` · ${selectedAuftrag.fahrzeugName}` : ''}
              </div>
            </div>

            {/* Rechnungsformular */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="rechnungsnummer">
                  Rechnungsnummer <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rechnungsnummer"
                  value={rechnungsnummer}
                  onChange={e => setRechnungsnummer(e.target.value)}
                  placeholder="z. B. RE-2026-001"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rechnungsdatum">
                  Rechnungsdatum <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="rechnungsdatum"
                  type="date"
                  value={rechnungsdatum}
                  onChange={e => setRechnungsdatum(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="betrag_netto">
                    Betrag Netto (€) <span className="text-destructive">*</span>
                  </Label>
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

                <div className="space-y-1.5">
                  <Label htmlFor="betrag_brutto">Betrag Brutto (€)</Label>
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="zahlungsstatus">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </Label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger id="zahlungsstatus">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart">
                      <SelectValue placeholder="Keine Angabe" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                <Input
                  id="faelligkeitsdatum"
                  type="date"
                  value={faelligkeitsdatum}
                  onChange={e => setFaelligkeitsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="rechnung_notizen">Notizen</Label>
                <Textarea
                  id="rechnung_notizen"
                  value={rechnungNotizen}
                  onChange={e => setRechnungNotizen(e.target.value)}
                  placeholder="Hinweise zur Rechnung …"
                  rows={3}
                />
              </div>
            </div>

            {rechnungError && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive flex items-start gap-2">
                <IconAlertCircle size={16} className="mt-0.5 shrink-0" />
                {rechnungError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(2)} className="w-full">
                Zurück
              </Button>
              <Button
                onClick={handleRechnungErstellen}
                disabled={rechnungLoading || !rechnungCanSubmit}
                className="w-full"
              >
                {rechnungLoading ? 'Wird erstellt …' : 'Rechnung erstellen'}
              </Button>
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

      {/* Step 4: Zusammenfassung */}
      {step === 4 && (
        selectedAuftrag ? (
          <div className="space-y-6 max-w-xl">
            <div className="rounded-2xl border bg-card p-6 space-y-4 text-center">
              <div className="flex justify-center">
                <div className="rounded-full bg-green-100 p-3">
                  <IconCircleCheck size={40} className="text-green-600" />
                </div>
              </div>
              <div>
                <h2 className="text-xl font-semibold">Erfolgreich abgeschlossen!</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Auftrag und Rechnung wurden gespeichert.
                </p>
              </div>

              <div className="rounded-xl bg-secondary p-4 space-y-2 text-left">
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm text-muted-foreground">Auftrag</span>
                  <span className="font-medium truncate">
                    {selectedAuftrag.fields.auftragsnummer ?? selectedAuftrag.record_id}
                  </span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm text-muted-foreground">Fahrzeug</span>
                  <span className="font-medium truncate">{selectedAuftrag.fahrzeugName || '–'}</span>
                </div>
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm text-muted-foreground">Kunde</span>
                  <span className="font-medium truncate">{selectedAuftrag.kundeName || '–'}</span>
                </div>
                <hr className="border-border" />
                <div className="flex justify-between items-center gap-2">
                  <span className="text-sm text-muted-foreground">Rechnungsnummer</span>
                  <span className="font-medium">{createdRechnungsnummer ?? '–'}</span>
                </div>
                {createdBetragBrutto && (
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-sm text-muted-foreground">Betrag Brutto</span>
                    <span className="font-semibold">
                      {Number(createdBetragBrutto).toLocaleString('de-DE', {
                        style: 'currency',
                        currency: 'EUR',
                      })}
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="outline" onClick={handleReset} className="w-full">
                Weiteren Auftrag abschließen
              </Button>
              <a href="#/" className="w-full">
                <Button className="w-full">Zurück zum Dashboard</Button>
              </a>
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
    </IntentWizardShell>
  );
}
