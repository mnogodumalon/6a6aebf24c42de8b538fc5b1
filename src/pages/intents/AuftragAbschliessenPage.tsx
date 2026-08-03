/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag auswählen → 2) Auftrag finalisieren → 3) Rechnung erstellen → 4) Abschluss-Zusammenfassung.
 * Reads: auftraege, rechnungen, kunden, fahrzeuge. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Auftraege, Rechnungen, Kunden, Fahrzeuge } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  IconCheck,
  IconFileInvoice,
  IconAlertCircle,
  IconCircleCheck,
} from '@tabler/icons-react';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUS = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

function getStatusKey(statusField: Auftraege['fields']['status']): string {
  if (!statusField) return '';
  if (typeof statusField === 'string') return statusField;
  return statusField.key ?? '';
}

export default function AuftragAbschliessenPage() {
  const { auftraege, rechnungen, kunden, fahrzeuge, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2 state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 state
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState('offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);

  // Derive data
  const auftragArray = useMemo(
    () => Object.values(auftraege ?? {}) as Auftraege[],
    [auftraege]
  );

  const rechnungenArray = useMemo(
    () => Object.values(rechnungen ?? {}) as Rechnungen[],
    [rechnungen]
  );

  const eligibleAuftraege = useMemo(
    () => auftragArray.filter(a => ELIGIBLE_STATUS.includes(getStatusKey(a.fields.status))),
    [auftragArray]
  );

  const selectedAuftrag = useMemo(
    () => (selectedAuftragId ? (auftragArray.find(a => a.record_id === selectedAuftragId) ?? null) : null),
    [selectedAuftragId, auftragArray]
  );

  const existingRechnung = useMemo(() => {
    if (!selectedAuftragId) return null;
    return rechnungenArray.find(
      r => extractRecordId(r.fields.auftrag) === selectedAuftragId
    ) ?? null;
  }, [selectedAuftragId, rechnungenArray]);

  const kundenArray = useMemo(
    () => Object.values(kunden ?? {}) as Kunden[],
    [kunden]
  );

  const fahrzeugeArray = useMemo(
    () => Object.values(fahrzeuge ?? {}) as Fahrzeuge[],
    [fahrzeuge]
  );

  const kundeForAuftrag = useMemo(() => {
    if (!selectedAuftrag) return null;
    const kundeId = extractRecordId(selectedAuftrag.fields.kunde);
    return kundeId ? (kundenArray.find(k => k.record_id === kundeId) ?? null) : null;
  }, [selectedAuftrag, kundenArray]);

  const fahrzeugForAuftrag = useMemo(() => {
    if (!selectedAuftrag) return null;
    const fahrzeugId = extractRecordId(selectedAuftrag.fields.fahrzeug);
    return fahrzeugId ? (fahrzeugeArray.find(f => f.record_id === fahrzeugId) ?? null) : null;
  }, [selectedAuftrag, fahrzeugeArray]);

  const createdRechnungRecord = useMemo(
    () => (createdRechnungId ? (rechnungenArray.find(r => r.record_id === createdRechnungId) ?? null) : null),
    [createdRechnungId, rechnungenArray]
  );

  // Pre-fill step 2 when auftrag is selected
  function handleSelectAuftrag(id: string) {
    setSelectedAuftragId(id);
    const auftrag = auftragArray.find(a => a.record_id === id);
    if (auftrag) {
      setArbeitszeitStunden(auftrag.fields.arbeitszeit_stunden != null ? String(auftrag.fields.arbeitszeit_stunden) : '');
      setErsatzteile(auftrag.fields.ersatzteile ?? '');
      setInterneNotizen(auftrag.fields.interne_notizen ?? '');
    }
    setStep(2);
  }

  async function handleFinalizeAuftrag() {
    if (!selectedAuftragId) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        fertigstellungsdatum,
        arbeitszeit_stunden: arbeitszeitStunden ? Number(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
        status: 'abgeschlossen',
      });
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern des Auftrags.');
    } finally {
      setStep2Saving(false);
    }
  }

  async function handleCreateRechnung() {
    if (!selectedAuftragId) return;
    setStep3Saving(true);
    setStep3Error(null);
    try {
      // Idempotency: don't create a second invoice if already created
      let rId = createdRechnungId;
      if (!rId) {
        const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
          rechnungsnummer,
          rechnungsdatum,
          betrag_netto: betragNetto ? Number(betragNetto) : undefined,
          betrag_brutto: betragBrutto ? Number(betragBrutto) : undefined,
          faelligkeitsdatum: faelligkeitsdatum || undefined,
          zahlungsstatus: zahlungsstatusKey,
          notizen: rechnungNotizen || undefined,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
        };
        if (zahlungsartKey && zahlungsartKey !== 'none') {
          payload.zahlungsart = zahlungsartKey;
        }
        const created = await LivingAppsService.createRechnungenEntry(payload);
        rId = created.record_id;
        setCreatedRechnungId(rId);
      }
      await fetchAll();
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  }

  function handleReset() {
    setStep(1);
    setSelectedAuftragId(null);
    setFertigstellungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setStep2Error(null);
    setStep2Saving(false);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setFaelligkeitsdatum('');
    setZahlungsstatusKey('offen');
    setZahlungsartKey('none');
    setRechnungNotizen('');
    setStep3Error(null);
    setStep3Saving(false);
    setCreatedRechnungId(null);
  }

  const wizardSteps = [
    { label: 'Auftrag' },
    { label: 'Finalisieren' },
    { label: 'Rechnung' },
    { label: 'Fertig' },
  ];

  const kundeName = kundeForAuftrag
    ? `${kundeForAuftrag.fields?.vorname ?? ''} ${kundeForAuftrag.fields?.nachname ?? ''}`.trim()
    : '—';
  const kennzeichen = fahrzeugForAuftrag?.fields?.kennzeichen ?? '—';

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag finalisieren und Rechnung erstellen"
      steps={wizardSteps}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ───── Schritt 1: Auftrag auswählen ───── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer
              ? `${a.fields.auftragsnummer} — ${a.fields.arbeitsbeschreibung ?? ''}`
              : (a.fields.arbeitsbeschreibung ?? a.record_id),
            subtitle: a.fields.eingangsdatum
              ? `Eingegangen: ${a.fields.eingangsdatum}`
              : undefined,
            status: a.fields.status
              ? { key: getStatusKey(a.fields.status), label: typeof a.fields.status === 'object' ? (a.fields.status as {label?: string}).label ?? getStatusKey(a.fields.status) : getStatusKey(a.fields.status) }
              : undefined,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftragsnummer oder Beschreibung suchen …"
          emptyText="Keine offenen Aufträge gefunden."
          emptyIcon={<IconCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* ───── Schritt 2: Auftrag finalisieren ───── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Kontext-Karte */}
            <div className="rounded-2xl border bg-card p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-foreground">
                  {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </span>
                <StatusBadge
                  statusKey={getStatusKey(selectedAuftrag.fields.status)}
                  label={typeof selectedAuftrag.fields.status === 'object' ? (selectedAuftrag.fields.status as {label?: string}).label : undefined}
                />
              </div>
              <p className="text-sm text-muted-foreground">
                {selectedAuftrag.fields.arbeitsbeschreibung ?? '—'}
              </p>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground mt-1">
                <span>Kunde: <span className="text-foreground font-medium">{kundeName}</span></span>
                <span>Kennzeichen: <span className="text-foreground font-medium">{kennzeichen}</span></span>
              </div>
            </div>

            {/* Status-Hinweis */}
            <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 flex items-center gap-2">
              <IconCheck size={18} className="text-primary shrink-0" />
              <p className="text-sm text-foreground">
                Der Status wird auf <strong>Abgeschlossen</strong> gesetzt.
              </p>
            </div>

            {/* Formular */}
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 3.5"
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Ersatzteile</label>
                <Textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Verwendete Ersatzteile auflisten …"
                  rows={3}
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium text-foreground">Interne Notizen</label>
                <Textarea
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Anmerkungen …"
                  rows={3}
                  className="w-full"
                />
              </div>
            </div>

            {step2Error && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 flex items-center gap-2">
                <IconAlertCircle size={18} className="text-destructive shrink-0" />
                <p className="text-sm text-destructive">{step2Error}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="outline" onClick={() => setStep(1)} className="w-full sm:w-auto">
                Zurück
              </Button>
              <Button
                onClick={handleFinalizeAuftrag}
                disabled={!fertigstellungsdatum || step2Saving}
                className="w-full sm:w-auto"
              >
                {step2Saving ? 'Wird gespeichert …' : 'Auftrag abschließen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ───── Schritt 3: Rechnung erstellen ───── */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Kontext-Karte */}
            <div className="rounded-2xl border bg-card p-4 space-y-1">
              <div className="flex items-center gap-2">
                <IconFileInvoice size={18} className="text-primary" />
                <span className="font-semibold text-foreground">
                  Rechnung für {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </span>
              </div>
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                <span>Kunde: <span className="text-foreground font-medium">{kundeName}</span></span>
                <span>Kennzeichen: <span className="text-foreground font-medium">{kennzeichen}</span></span>
              </div>
            </div>

            {/* Bereits vorhandene Rechnung */}
            {existingRechnung && !createdRechnungId && (
              <div className="rounded-xl border border-amber-400/40 bg-amber-50 p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <IconAlertCircle size={18} className="text-amber-600 shrink-0" />
                  <p className="text-sm font-medium text-amber-800">
                    Es existiert bereits eine Rechnung für diesen Auftrag.
                  </p>
                </div>
                <p className="text-sm text-amber-700">
                  Rechnungsnummer: <strong>{existingRechnung.fields.rechnungsnummer ?? '—'}</strong>
                  {existingRechnung.fields.betrag_netto != null && (
                    <> · Betrag (netto): <strong>{existingRechnung.fields.betrag_netto.toFixed(2)} €</strong></>
                  )}
                </p>
                <Button
                  variant="outline"
                  onClick={() => setStep(4)}
                  className="w-full sm:w-auto mt-2"
                >
                  Schritt überspringen
                </Button>
              </div>
            )}

            {/* Rechnungsformular */}
            {(!existingRechnung || createdRechnungId) && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">
                      Rechnungsnummer <span className="text-destructive">*</span>
                    </label>
                    <Input
                      value={rechnungsnummer}
                      onChange={e => setRechnungsnummer(e.target.value)}
                      placeholder="z. B. RE-2026-001"
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">
                      Rechnungsdatum <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="date"
                      value={rechnungsdatum}
                      onChange={e => setRechnungsdatum(e.target.value)}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">
                      Betrag Netto (€) <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">Betrag Brutto (€)</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">Fälligkeitsdatum</label>
                    <Input
                      type="date"
                      value={faelligkeitsdatum}
                      onChange={e => setFaelligkeitsdatum(e.target.value)}
                      className="w-full"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-sm font-medium text-foreground">
                      Zahlungsstatus <span className="text-destructive">*</span>
                    </label>
                    <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                      <SelectTrigger className="w-full">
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
                    <label className="text-sm font-medium text-foreground">Zahlungsart</label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger className="w-full">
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
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium text-foreground">Notizen</label>
                  <Textarea
                    value={rechnungNotizen}
                    onChange={e => setRechnungNotizen(e.target.value)}
                    placeholder="Anmerkungen zur Rechnung …"
                    rows={3}
                    className="w-full"
                  />
                </div>

                {step3Error && (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 flex items-center gap-2">
                    <IconAlertCircle size={18} className="text-destructive shrink-0" />
                    <p className="text-sm text-destructive">{step3Error}</p>
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3">
                  <Button variant="outline" onClick={() => setStep(2)} className="w-full sm:w-auto">
                    Zurück
                  </Button>
                  <Button
                    onClick={handleCreateRechnung}
                    disabled={!rechnungsnummer || !rechnungsdatum || !betragNetto || step3Saving}
                    className="w-full sm:w-auto"
                  >
                    {step3Saving ? 'Wird erstellt …' : 'Rechnung erstellen'}
                  </Button>
                </div>
              </div>
            )}

            {/* Schritt-Überspringen (wenn Rechnung existiert und bereits Schritt übersprungen werden kann) */}
            {existingRechnung && !createdRechnungId && (
              <Button variant="outline" onClick={() => setStep(2)} className="w-full sm:w-auto">
                Zurück
              </Button>
            )}
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ───── Schritt 4: Abschluss-Zusammenfassung ───── */}
      {step === 4 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Erfolgs-Banner */}
            <div className="rounded-2xl border border-green-400/40 bg-green-50 p-6 flex flex-col items-center gap-3 text-center">
              <IconCircleCheck size={48} className="text-green-600" />
              <h2 className="text-xl font-bold text-green-900">Auftrag erfolgreich abgeschlossen!</h2>
              <p className="text-sm text-green-700">Der Auftrag wurde finalisiert und die Rechnung wurde erstellt.</p>
            </div>

            {/* Zusammenfassung */}
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <h3 className="font-semibold text-foreground">Zusammenfassung</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div className="space-y-1">
                  <p className="text-muted-foreground">Auftragsnummer</p>
                  <p className="font-medium text-foreground">{selectedAuftrag.fields.auftragsnummer ?? '—'}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Status</p>
                  <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Kunde</p>
                  <p className="font-medium text-foreground">{kundeName}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Fahrzeug (Kennzeichen)</p>
                  <p className="font-medium text-foreground">{kennzeichen}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground">Fertigstellungsdatum</p>
                  <p className="font-medium text-foreground">{fertigstellungsdatum || '—'}</p>
                </div>
                {(() => {
                  const rechnung = createdRechnungRecord ?? existingRechnung;
                  return rechnung ? (
                    <>
                      <div className="space-y-1">
                        <p className="text-muted-foreground">Rechnungsnummer</p>
                        <p className="font-medium text-foreground">{rechnung.fields.rechnungsnummer ?? rechnungsnummer}</p>
                      </div>
                      <div className="space-y-1">
                        <p className="text-muted-foreground">Betrag (netto)</p>
                        <p className="font-medium text-foreground">
                          {rechnung.fields.betrag_netto != null
                            ? `${rechnung.fields.betrag_netto.toFixed(2)} €`
                            : betragNetto ? `${Number(betragNetto).toFixed(2)} €` : '—'}
                        </p>
                      </div>
                    </>
                  ) : null;
                })()}
              </div>
            </div>

            {/* Aktionen */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button onClick={handleReset} variant="outline" className="w-full sm:w-auto">
                Weiteren Auftrag abschließen
              </Button>
              <a href="#/" className="w-full sm:w-auto">
                <Button className="w-full">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
