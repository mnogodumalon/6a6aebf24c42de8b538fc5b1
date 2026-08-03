/**
 * Auftrag abschließen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Auftrag abschließen (Status + Notizen) → 3) Rechnung erstellen.
 * Reads: auftraege, kunden. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IconClipboardCheck, IconFileInvoice, IconCheck } from '@tabler/icons-react';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Auftraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const TODAY = format(new Date(), 'yyyy-MM-dd');

export default function AuftragAbschliessenPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStep = parseInt(searchParams.get('step') ?? '1', 10);
  const initialAuftragId = searchParams.get('auftragId') ?? null;

  const { auftraege, kunden, loading, error, fetchAll, kundenMap } = useDashboardData();

  const [step, setStep] = useState<number>(() => {
    if (initialAuftragId && initialStep >= 2) return initialStep;
    return 1;
  });
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(initialAuftragId);

  // Step 2 form state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [interneNotizen, setInterneNotizen] = useState('');
  const [savingStep2, setSavingStep2] = useState(false);
  const [errorStep2, setErrorStep2] = useState<string | null>(null);

  // Step 3 form state
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungsNotizen, setRechnungsNotizen] = useState('');
  const [savingStep3, setSavingStep3] = useState(false);
  const [errorStep3, setErrorStep3] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');
  const [createdBetrag, setCreatedBetrag] = useState('');

  const handleStepChange = useCallback((s: number) => {
    setStep(s);
    const params = new URLSearchParams(searchParams);
    params.set('step', String(s));
    if (selectedAuftragId) params.set('auftragId', selectedAuftragId);
    setSearchParams(params, { replace: true });
  }, [searchParams, setSearchParams, selectedAuftragId]);

  const handleSelectAuftrag = useCallback((id: string) => {
    setSelectedAuftragId(id);
    const params = new URLSearchParams(searchParams);
    params.set('auftragId', id);
    params.set('step', '2');
    setSearchParams(params, { replace: true });
    setStep(2);
  }, [searchParams, setSearchParams]);

  const handleReset = useCallback(() => {
    setSelectedAuftragId(null);
    setFertigstellungsdatum(TODAY);
    setInterneNotizen('');
    setErrorStep2(null);
    setRechnungsnummer('');
    setRechnungsdatum(TODAY);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungsNotizen('');
    setErrorStep3(null);
    setCreatedRechnungId(null);
    setCreatedRechnungsnummer('');
    setCreatedBetrag('');
    setSearchParams({}, { replace: true });
    setStep(1);
  }, [setSearchParams]);

  // Filter: only open or in-progress orders
  const eligibleAuftraege = auftraege.filter(a =>
    a.fields.status?.key === 'offen' || a.fields.status?.key === 'in_bearbeitung'
  );

  const selectedAuftrag: Auftraege | undefined = selectedAuftragId
    ? auftraege.find(a => a.record_id === selectedAuftragId)
    : undefined;

  const getKundeName = (auftrag: Auftraege): string => {
    if (!auftrag.fields.kunde) return '—';
    const kundeId = extractRecordId(auftrag.fields.kunde);
    if (!kundeId) return '—';
    const kunde = kundenMap.get(kundeId);
    if (!kunde) return '—';
    return [kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ') || '—';
  };

  const handleAbschliessen = async () => {
    if (!selectedAuftragId) return;
    setSavingStep2(true);
    setErrorStep2(null);
    try {
      const payload: Parameters<typeof LivingAppsService.updateAuftraegeEntry>[1] = {
        status: 'abgeschlossen',
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        interne_notizen: interneNotizen || undefined,
      };
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, payload);
      await fetchAll();
      handleStepChange(3);
    } catch (err) {
      setErrorStep2(err instanceof Error ? err.message : 'Fehler beim Abschließen des Auftrags');
    } finally {
      setSavingStep2(false);
    }
  };

  const handleRechnungErstellen = async () => {
    if (!selectedAuftragId) return;
    // Idempotency guard: if already created, skip
    let rid = createdRechnungId;
    if (rid) return;

    setSavingStep3(true);
    setErrorStep3(null);
    try {
      const netto = parseFloat(betragNetto);
      const brutto = betragBrutto ? parseFloat(betragBrutto) : undefined;

      const result = await LivingAppsService.createRechnungenEntry({
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: netto,
        betrag_brutto: brutto,
        zahlungsstatus: zahlungsstatusKey,
        zahlungsart: zahlungsartKey !== 'none' ? zahlungsartKey : undefined,
        faelligkeitsdatum: faelligkeitsdatum || undefined,
        notizen: rechnungsNotizen || undefined,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
      });

      rid = result.record_id;
      setCreatedRechnungId(rid);
      setCreatedRechnungsnummer(rechnungsnummer);
      setCreatedBetrag(
        netto.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })
      );
      handleStepChange(4);
    } catch (err) {
      setErrorStep3(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung');
    } finally {
      setSavingStep3(false);
    }
  };

  const isStep3Valid = rechnungsnummer.trim() !== '' && rechnungsdatum !== '' && betragNetto !== '' && !isNaN(parseFloat(betragNetto));

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung anlegen"
      steps={[
        { label: 'Auftrag wählen' },
        { label: 'Abschließen' },
        { label: 'Rechnung' },
        { label: 'Fertig' },
      ]}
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
            title: a.fields.auftragsnummer ?? a.record_id,
            subtitle: [
              a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
              getKundeName(a),
            ].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              ...(a.fields.arbeitszeit_stunden != null
                ? [{ label: 'Stunden', value: String(a.fields.arbeitszeit_stunden) }]
                : []),
              ...(a.fields.arbeitsbeschreibung
                ? [{ label: 'Beschreibung', value: a.fields.arbeitsbeschreibung.slice(0, 50) + (a.fields.arbeitsbeschreibung.length > 50 ? '…' : '') }]
                : []),
            ],
            icon: <IconClipboardCheck size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen oder in Bearbeitung befindlichen Aufträge"
        />
      )}

      {/* Step 2: Auftrag abschließen */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Zusammenfassung */}
            <div className="rounded-2xl border bg-card p-5 space-y-3 overflow-hidden">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Auftragsnummer</p>
                  <p className="font-semibold text-lg truncate">{selectedAuftrag.fields.auftragsnummer ?? '—'}</p>
                </div>
                {selectedAuftrag.fields.status && (
                  <StatusBadge statusKey={selectedAuftrag.fields.status.key} label={selectedAuftrag.fields.status.label} />
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-xs text-muted-foreground">Kunde</p>
                  <p className="truncate">{getKundeName(selectedAuftrag)}</p>
                </div>
                {selectedAuftrag.fields.eingangsdatum && (
                  <div>
                    <p className="text-xs text-muted-foreground">Eingang</p>
                    <p>{selectedAuftrag.fields.eingangsdatum}</p>
                  </div>
                )}
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <div>
                    <p className="text-xs text-muted-foreground">Arbeitszeit</p>
                    <p>{selectedAuftrag.fields.arbeitszeit_stunden} Std.</p>
                  </div>
                )}
                {selectedAuftrag.fields.ersatzteile && (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">Ersatzteile</p>
                    <p className="line-clamp-2">{selectedAuftrag.fields.ersatzteile}</p>
                  </div>
                )}
                {selectedAuftrag.fields.arbeitsbeschreibung && (
                  <div className="sm:col-span-2">
                    <p className="text-xs text-muted-foreground">Arbeitsbeschreibung</p>
                    <p className="line-clamp-3">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Inline-Formular */}
            <div className="rounded-2xl border bg-card p-5 space-y-4 overflow-hidden">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">Abschlussdetails</h3>
              <div className="space-y-4">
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
                    placeholder="Interne Anmerkungen zum Auftrag …"
                    rows={3}
                  />
                </div>
              </div>
              {errorStep2 && (
                <p className="text-sm text-destructive">{errorStep2}</p>
              )}
              <div className="flex gap-3 flex-wrap">
                <Button
                  variant="outline"
                  onClick={() => handleStepChange(1)}
                  disabled={savingStep2}
                >
                  Zurück
                </Button>
                <Button
                  onClick={handleAbschliessen}
                  disabled={savingStep2}
                  className="flex-1 sm:flex-none"
                >
                  {savingStep2 ? 'Wird gespeichert …' : 'Auftrag abschließen'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => handleStepChange(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && (
        selectedAuftragId ? (
          <div className="space-y-6">
            <div className="rounded-2xl border bg-secondary/30 p-4 flex items-center gap-3 overflow-hidden">
              <IconFileInvoice size={20} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  Auftrag {selectedAuftrag?.fields.auftragsnummer ?? selectedAuftragId} wurde abgeschlossen
                </p>
                <p className="text-xs text-muted-foreground">Jetzt Rechnung anlegen</p>
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-5 space-y-4 overflow-hidden">
              <h3 className="font-medium text-sm text-muted-foreground uppercase tracking-wide">Rechnungsdaten</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="rechnungsnummer">Rechnungsnummer <span className="text-destructive">*</span></Label>
                  <Input
                    id="rechnungsnummer"
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                    placeholder="z. B. RE-2026-001"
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
                    placeholder="0,00"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="betrag_brutto">Betrag brutto (€) <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Input
                    id="betrag_brutto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragBrutto}
                    onChange={e => setBetragBrutto(e.target.value)}
                    placeholder="0,00"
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
                  <Label htmlFor="zahlungsart">Zahlungsart <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart" className="w-full">
                      <SelectValue placeholder="Zahlungsart wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Input
                    id="faelligkeitsdatum"
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={e => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="rechnungs_notizen">Notizen <span className="text-muted-foreground text-xs">(optional)</span></Label>
                  <Textarea
                    id="rechnungs_notizen"
                    value={rechnungsNotizen}
                    onChange={e => setRechnungsNotizen(e.target.value)}
                    placeholder="Zusätzliche Hinweise zur Rechnung …"
                    rows={3}
                  />
                </div>
              </div>
              {errorStep3 && (
                <p className="text-sm text-destructive">{errorStep3}</p>
              )}
              <div className="flex gap-3 flex-wrap">
                <Button
                  variant="outline"
                  onClick={() => handleStepChange(2)}
                  disabled={savingStep3}
                >
                  Zurück
                </Button>
                <Button
                  onClick={handleRechnungErstellen}
                  disabled={savingStep3 || !isStep3Valid}
                  className="flex-1 sm:flex-none"
                >
                  {savingStep3 ? 'Wird erstellt …' : 'Rechnung erstellen'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => handleStepChange(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 4: Fertig */}
      {step === 4 && (
        createdRechnungId ? (
          <div className="text-center space-y-6 py-6">
            <div className="flex justify-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <IconCheck size={32} className="text-primary" stroke={2} />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold">Auftrag abgeschlossen!</h2>
              <p className="text-muted-foreground text-sm max-w-sm mx-auto">
                Rechnung <strong>{createdRechnungsnummer}</strong> über <strong>{createdBetrag}</strong> wurde erfolgreich angelegt.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={handleReset} variant="outline">
                Neuen Auftrag abschließen
              </Button>
              <a href="#/">
                <Button className="w-full sm:w-auto">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Daten aus Schritt 3.</p>
            <Button variant="outline" onClick={() => handleStepChange(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
