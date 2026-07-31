/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag auswählen (nur offen/in_bearbeitung/warten_auf_teile) →
 *        2) Auftrag finalisieren (Status, Fertigstellungsdatum, Zeiten, Teile) →
 *        3) Rechnung erstellen (oder vorhandene anzeigen) →
 *        4) Zusammenfassung.
 * Reads: auftraege, rechnungen, kunden. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Auftraege, Rechnungen } from '@/types/app';
import { IconCheckbox, IconFileInvoice, IconCircleCheck, IconAlertTriangle, IconClipboardList } from '@tabler/icons-react';

const AUFTRAG_STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNG_ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNG_ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ACTIVE_STATUS_KEYS = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

function getStatusKey(auftrag: Auftraege): string {
  const s = auftrag.fields.status;
  if (!s) return '';
  if (typeof s === 'string') return s;
  return s.key ?? '';
}

export default function AuftragAbschliessePage() {
  const { auftraege, rechnungen, kunden, loading, error, fetchAll, kundenMap } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1: selected Auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2: finalize fields
  const today = format(new Date(), 'yyyy-MM-dd');
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(today);
  const [statusKey, setStatusKey] = useState('abgeschlossen');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: Rechnung fields
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(today);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState('offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [skippedRechnung, setSkippedRechnung] = useState(false);

  // Summary state (persisted after step 3)
  const [summaryRechnungsnummer, setSummaryRechnungsnummer] = useState('');
  const [summaryBetragNetto, setSummaryBetragNetto] = useState('');
  const [summaryBetragBrutto, setSummaryBetragBrutto] = useState('');
  const [summaryZahlungsstatus, setSummaryZahlungsstatus] = useState('');
  const [summaryFertigstellungsdatum, setSummaryFertigstellungsdatum] = useState('');
  const [summaryStatus, setSummaryStatus] = useState('');

  // Filter eligible Aufträge
  const eligibleAuftraege = useMemo(
    () => auftraege.filter(a => ACTIVE_STATUS_KEYS.includes(getStatusKey(a))),
    [auftraege]
  );

  // Stats for info box
  const offenCount = useMemo(
    () => auftraege.filter(a => getStatusKey(a) === 'offen').length,
    [auftraege]
  );
  const inBearbeitungCount = useMemo(
    () => auftraege.filter(a => getStatusKey(a) === 'in_bearbeitung').length,
    [auftraege]
  );

  // Check existing Rechnung for selected Auftrag
  const existingRechnung = useMemo<Rechnungen | undefined>(() => {
    if (!selectedAuftragId) return undefined;
    return rechnungen.find(r => extractRecordId(r.fields.auftrag) === selectedAuftragId);
  }, [rechnungen, selectedAuftragId]);

  const selectedAuftrag = useMemo(
    () => auftraege.find(a => a.record_id === selectedAuftragId) ?? null,
    [auftraege, selectedAuftragId]
  );

  function handleSelectAuftrag(id: string) {
    const auftrag = auftraege.find(a => a.record_id === id);
    if (!auftrag) return;
    setSelectedAuftragId(id);
    // Pre-fill step 2 defaults from existing record
    setArbeitszeitStunden(auftrag.fields.arbeitszeit_stunden != null ? String(auftrag.fields.arbeitszeit_stunden) : '');
    setErsatzteile(auftrag.fields.ersatzteile ?? '');
    setInterneNotizen(auftrag.fields.interne_notizen ?? '');
    setStep(2);
  }

  async function handleStep2Submit() {
    if (!selectedAuftragId) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      const payload: Record<string, unknown> = {
        fertigstellungsdatum,
        status: statusKey,
      };
      if (arbeitszeitStunden !== '') payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (ersatzteile !== '') payload.ersatzteile = ersatzteile;
      if (interneNotizen !== '') payload.interne_notizen = interneNotizen;
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, payload);
      await fetchAll();
      setSummaryFertigstellungsdatum(fertigstellungsdatum);
      setSummaryStatus(statusKey);
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern');
    } finally {
      setStep2Saving(false);
    }
  }

  async function handleStep3Submit() {
    if (!selectedAuftragId) return;
    setStep3Saving(true);
    setStep3Error(null);
    try {
      // Idempotency: only create if not already created in this session
      let rId = createdRechnungId;
      if (!rId) {
        const payload: Record<string, unknown> = {
          rechnungsnummer,
          rechnungsdatum,
          betrag_netto: parseFloat(betragNetto),
          zahlungsstatus: zahlungsstatusKey,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
        };
        if (betragBrutto !== '') payload.betrag_brutto = parseFloat(betragBrutto);
        if (zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
        if (faelligkeitsdatum !== '') payload.faelligkeitsdatum = faelligkeitsdatum;
        if (rechnungNotizen !== '') payload.notizen = rechnungNotizen;
        const result = await LivingAppsService.createRechnungenEntry(payload);
        rId = result.record_id;
        setCreatedRechnungId(rId);
      }
      await fetchAll();
      setSummaryRechnungsnummer(rechnungsnummer);
      setSummaryBetragNetto(betragNetto);
      setSummaryBetragBrutto(betragBrutto);
      setSummaryZahlungsstatus(zahlungsstatusKey);
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung');
    } finally {
      setStep3Saving(false);
    }
  }

  function handleSkipRechnung() {
    setSkippedRechnung(true);
    setSummaryRechnungsnummer(existingRechnung?.fields.rechnungsnummer ?? '');
    setSummaryBetragNetto(existingRechnung?.fields.betrag_netto != null ? String(existingRechnung.fields.betrag_netto) : '');
    setSummaryBetragBrutto(existingRechnung?.fields.betrag_brutto != null ? String(existingRechnung.fields.betrag_brutto) : '');
    const zs = existingRechnung?.fields.zahlungsstatus;
    setSummaryZahlungsstatus(typeof zs === 'string' ? zs : zs?.key ?? '');
    setStep(4);
  }

  function handleReset() {
    setSelectedAuftragId(null);
    setFertigstellungsdatum(today);
    setStatusKey('abgeschlossen');
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(today);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey('offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
    setSkippedRechnung(false);
    setSummaryRechnungsnummer('');
    setSummaryBetragNetto('');
    setSummaryBetragBrutto('');
    setSummaryZahlungsstatus('');
    setSummaryFertigstellungsdatum('');
    setSummaryStatus('');
    setStep(1);
  }

  // Info box for live context
  const InfoBox = () => (
    <div className="rounded-2xl border bg-secondary/40 p-4 flex flex-wrap gap-6 text-sm mb-2">
      <div>
        <span className="text-muted-foreground">Offen</span>
        <span className="ml-2 font-semibold text-foreground">{offenCount}</span>
      </div>
      <div>
        <span className="text-muted-foreground">In Bearbeitung</span>
        <span className="ml-2 font-semibold text-foreground">{inBearbeitungCount}</span>
      </div>
      <div>
        <span className="text-muted-foreground">Abschließbar</span>
        <span className="ml-2 font-semibold text-foreground">{eligibleAuftraege.length}</span>
      </div>
    </div>
  );

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag finalisieren und Rechnung erstellen"
      steps={[
        { label: 'Auftrag' },
        { label: 'Finalisieren' },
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
        <div className="space-y-4">
          <InfoBox />
          <EntitySelectStep
            items={eligibleAuftraege.map(a => {
              const kundeId = extractRecordId(a.fields.kunde);
              const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
              const kundeName = kunde
                ? [kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ')
                : '—';
              const statusVal = a.fields.status;
              return {
                id: a.record_id,
                title: a.fields.auftragsnummer ?? a.record_id,
                subtitle: [
                  kundeName,
                  a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
                  a.fields.arbeitsbeschreibung ? a.fields.arbeitsbeschreibung.slice(0, 60) + (a.fields.arbeitsbeschreibung.length > 60 ? '…' : '') : null,
                ]
                  .filter(Boolean)
                  .join(' · '),
                status: statusVal
                  ? {
                      key: typeof statusVal === 'string' ? statusVal : statusVal.key,
                      label: typeof statusVal === 'string' ? statusVal : statusVal.label,
                    }
                  : undefined,
                icon: <IconClipboardList size={20} className="text-primary" />,
              };
            })}
            onSelect={handleSelectAuftrag}
            searchPlaceholder="Auftrag suchen …"
            emptyText="Keine offenen Aufträge gefunden"
            emptyIcon={<IconCheckbox size={32} className="text-muted-foreground" />}
          />
        </div>
      )}

      {/* Step 2: Auftrag finalisieren */}
      {step === 2 && (
        selectedAuftragId ? (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-2 mb-4">
                <IconCheckbox size={20} className="text-primary shrink-0" />
                <h2 className="font-semibold text-base">
                  Auftrag finalisieren: {selectedAuftrag?.fields.auftragsnummer ?? selectedAuftragId}
                </h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Fertigstellungsdatum</label>
                  <Input
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Neuer Status</label>
                  <Select value={statusKey} onValueChange={setStatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {AUFTRAG_STATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.25"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z.B. 2.5"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-sm font-medium">Verwendete Ersatzteile</label>
                  <textarea
                    className="w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={ersatzteile}
                    onChange={e => setErsatzteile(e.target.value)}
                    placeholder="Ersatzteile auflisten …"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <label className="text-sm font-medium">Interne Notizen</label>
                  <textarea
                    className="w-full min-h-[60px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    value={interneNotizen}
                    onChange={e => setInterneNotizen(e.target.value)}
                    placeholder="Interne Anmerkungen …"
                  />
                </div>
              </div>
              {step2Error && (
                <div className="mt-3 flex items-center gap-2 text-sm text-destructive">
                  <IconAlertTriangle size={16} className="shrink-0" />
                  {step2Error}
                </div>
              )}
              <div className="mt-5 flex gap-3">
                <Button variant="outline" onClick={() => setStep(1)} disabled={step2Saving}>
                  Zurück
                </Button>
                <Button
                  onClick={handleStep2Submit}
                  disabled={step2Saving || !fertigstellungsdatum || !statusKey}
                >
                  {step2Saving ? 'Speichern …' : 'Weiter zu Rechnung'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && (
        selectedAuftragId ? (
          <div className="space-y-4">
            {existingRechnung ? (
              /* Rechnung bereits vorhanden */
              <div className="rounded-2xl border bg-card p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <IconAlertTriangle size={20} className="text-amber-500 shrink-0" />
                  <h2 className="font-semibold text-base">Rechnung bereits vorhanden</h2>
                </div>
                <p className="text-sm text-muted-foreground">
                  Für diesen Auftrag existiert bereits die Rechnung{' '}
                  <span className="font-medium text-foreground">
                    {existingRechnung.fields.rechnungsnummer ?? '—'}
                  </span>
                  . Eine weitere Rechnung wird nicht angelegt.
                </p>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-muted-foreground">Betrag netto</span>
                    <div className="font-medium">
                      {existingRechnung.fields.betrag_netto != null
                        ? `${existingRechnung.fields.betrag_netto.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`
                        : '—'}
                    </div>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Zahlungsstatus</span>
                    <div>
                      <StatusBadge
                        statusKey={
                          typeof existingRechnung.fields.zahlungsstatus === 'string'
                            ? existingRechnung.fields.zahlungsstatus
                            : existingRechnung.fields.zahlungsstatus?.key
                        }
                        label={
                          typeof existingRechnung.fields.zahlungsstatus === 'object' && existingRechnung.fields.zahlungsstatus !== null
                            ? existingRechnung.fields.zahlungsstatus.label
                            : undefined
                        }
                      />
                    </div>
                  </div>
                </div>
                <div className="flex gap-3">
                  <Button variant="outline" onClick={() => setStep(2)}>Zurück</Button>
                  <Button onClick={handleSkipRechnung}>Weiter zur Zusammenfassung</Button>
                </div>
              </div>
            ) : (
              /* Neue Rechnung erstellen */
              <div className="rounded-2xl border bg-card p-5">
                <div className="flex items-center gap-2 mb-4">
                  <IconFileInvoice size={20} className="text-primary shrink-0" />
                  <h2 className="font-semibold text-base">Rechnung erstellen</h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Rechnungsnummer *</label>
                    <Input
                      value={rechnungsnummer}
                      onChange={e => setRechnungsnummer(e.target.value)}
                      placeholder="z.B. RE-2026-001"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Rechnungsdatum *</label>
                    <Input
                      type="date"
                      value={rechnungsdatum}
                      onChange={e => setRechnungsdatum(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Betrag netto (€) *</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Betrag brutto (€)</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Zahlungsstatus *</label>
                    <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Zahlungsstatus wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        {RECHNUNG_ZAHLUNGSSTATUS_OPTIONS.map(opt => (
                          <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Zahlungsart</label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="Zahlungsart wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Keine Angabe</SelectItem>
                        {RECHNUNG_ZAHLUNGSART_OPTIONS.map(opt => (
                          <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Fälligkeitsdatum</label>
                    <Input
                      type="date"
                      value={faelligkeitsdatum}
                      onChange={e => setFaelligkeitsdatum(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-sm font-medium">Notizen</label>
                    <textarea
                      className="w-full min-h-[60px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      value={rechnungNotizen}
                      onChange={e => setRechnungNotizen(e.target.value)}
                      placeholder="Ergänzende Hinweise …"
                    />
                  </div>
                </div>
                {step3Error && (
                  <div className="mt-3 flex items-center gap-2 text-sm text-destructive">
                    <IconAlertTriangle size={16} className="shrink-0" />
                    {step3Error}
                  </div>
                )}
                <div className="mt-5 flex gap-3">
                  <Button variant="outline" onClick={() => setStep(2)} disabled={step3Saving}>
                    Zurück
                  </Button>
                  <Button
                    onClick={handleStep3Submit}
                    disabled={step3Saving || !rechnungsnummer || !rechnungsdatum || !betragNetto || !zahlungsstatusKey}
                  >
                    {step3Saving ? 'Erstellen …' : 'Rechnung anlegen'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 4: Zusammenfassung */}
      {step === 4 && (
        selectedAuftragId ? (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-card p-5">
              <div className="flex items-center gap-3 mb-6">
                <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <IconCircleCheck size={22} className="text-primary" />
                </div>
                <div>
                  <h2 className="font-semibold text-base">Auftrag erfolgreich abgeschlossen</h2>
                  <p className="text-sm text-muted-foreground">Alle Änderungen wurden gespeichert.</p>
                </div>
              </div>

              <div className="space-y-4">
                {/* Auftrag */}
                <div className="rounded-xl border bg-secondary/30 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Auftrag</h3>
                  <div className="grid grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-muted-foreground">Auftragsnummer</span>
                      <div className="font-medium truncate">{selectedAuftrag?.fields.auftragsnummer ?? selectedAuftragId}</div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Status</span>
                      <div className="mt-0.5">
                        <StatusBadge
                          statusKey={summaryStatus || statusKey}
                          label={AUFTRAG_STATUS_OPTIONS.find(o => o.key === (summaryStatus || statusKey))?.label}
                        />
                      </div>
                    </div>
                    <div>
                      <span className="text-muted-foreground">Fertigstellung</span>
                      <div className="font-medium">{summaryFertigstellungsdatum || fertigstellungsdatum}</div>
                    </div>
                    {(arbeitszeitStunden !== '') && (
                      <div>
                        <span className="text-muted-foreground">Arbeitszeit</span>
                        <div className="font-medium">{arbeitszeitStunden} h</div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Rechnung */}
                <div className="rounded-xl border bg-secondary/30 p-4">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-3">Rechnung</h3>
                  {skippedRechnung && existingRechnung ? (
                    <p className="text-sm text-muted-foreground">
                      Vorhandene Rechnung verwendet:{' '}
                      <span className="font-medium text-foreground">{summaryRechnungsnummer || existingRechnung.fields.rechnungsnummer}</span>
                    </p>
                  ) : (
                    <div className="grid grid-cols-2 gap-3 text-sm">
                      <div>
                        <span className="text-muted-foreground">Rechnungsnummer</span>
                        <div className="font-medium truncate">{summaryRechnungsnummer}</div>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Zahlungsstatus</span>
                        <div className="mt-0.5">
                          <StatusBadge
                            statusKey={summaryZahlungsstatus}
                            label={RECHNUNG_ZAHLUNGSSTATUS_OPTIONS.find(o => o.key === summaryZahlungsstatus)?.label}
                          />
                        </div>
                      </div>
                      <div>
                        <span className="text-muted-foreground">Betrag netto</span>
                        <div className="font-medium">
                          {summaryBetragNetto !== ''
                            ? `${parseFloat(summaryBetragNetto).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`
                            : '—'}
                        </div>
                      </div>
                      {summaryBetragBrutto !== '' && (
                        <div>
                          <span className="text-muted-foreground">Betrag brutto</span>
                          <div className="font-medium">
                            {`${parseFloat(summaryBetragBrutto).toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 flex flex-wrap gap-3">
                <Button onClick={handleReset}>
                  Weiteren Auftrag abschließen
                </Button>
                <a href="#/">
                  <Button variant="outline">Zurück zum Dashboard</Button>
                </a>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Kein Auftrag ausgewählt.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
