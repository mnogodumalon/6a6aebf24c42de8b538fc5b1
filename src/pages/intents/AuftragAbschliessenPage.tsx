/**
 * Auftrag abschließen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Arbeitsdetails finalisieren & Status setzen →
 *        3) Rechnung ausstellen oder bestehende aktualisieren.
 * Reads: auftraege, rechnungen, kunden. Writes: auftraege (updateAuftraegeEntry),
 *        rechnungen (createRechnungenEntry, updateRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  IconTools,
  IconFileInvoice,
  IconCircleCheck,
  IconAlertTriangle,
  IconClipboardList,
} from '@tabler/icons-react';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Auftraege, Rechnungen } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const AUFTRAEGE_STATUS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNGEN_ZAHLUNGSSTATUS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNGEN_ZAHLUNGSART = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_AUFTRAG_STATUSES = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

export default function AuftragAbschliessenPage() {
  const { auftraege, rechnungen, kundenMap, loading, error, fetchAll } = useDashboardData();
  const [searchParams] = useSearchParams();

  const initialStep = parseInt(searchParams.get('step') ?? '1', 10);
  const [step, setStep] = useState(isNaN(initialStep) || initialStep < 1 || initialStep > 4 ? 1 : initialStep);

  // Step 1 — selected Auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2 — finalize fields (pre-filled from selected Auftrag)
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 — Rechnung
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4 — completion state
  const [completedAuftragId, setCompletedAuftragId] = useState<string | null>(null);
  const [completedRechnungId, setCompletedRechnungId] = useState<string | null>(null);
  const [completedRechnungsnummer, setCompletedRechnungsnummer] = useState<string | null>(null);

  // Filter eligible Aufträge
  const eligibleAuftraege = auftraege.filter(a =>
    ELIGIBLE_AUFTRAG_STATUSES.includes(a.fields.status?.key ?? '')
  );

  // Resolve the selected Auftrag record
  const selectedAuftrag: Auftraege | undefined = selectedAuftragId
    ? auftraege.find(a => a.record_id === selectedAuftragId)
    : undefined;

  const selectedKundeName = selectedAuftrag
    ? (() => {
        const kundeId = extractRecordId(selectedAuftrag.fields.kunde ?? null);
        const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
        return kunde
          ? `${kunde.fields.vorname ?? ''} ${kunde.fields.nachname ?? ''}`.trim() || 'Unbekannter Kunde'
          : 'Kein Kunde';
      })()
    : '';

  // Find existing Rechnung for the selected Auftrag
  const existingRechnung: Rechnungen | undefined = selectedAuftragId
    ? rechnungen.find(r => {
        const rAuftragId = extractRecordId(r.fields.auftrag ?? null);
        return rAuftragId === selectedAuftragId;
      })
    : undefined;

  // Prefill step 2 from selected Auftrag
  const handleSelectAuftrag = useCallback((id: string) => {
    const auftrag = auftraege.find(a => a.record_id === id);
    if (!auftrag) return;
    setSelectedAuftragId(id);
    setFertigstellungsdatum(auftrag.fields.fertigstellungsdatum ?? '');
    setArbeitsbeschreibung(auftrag.fields.arbeitsbeschreibung ?? '');
    setErsatzteile(auftrag.fields.ersatzteile ?? '');
    setArbeitszeitStunden(auftrag.fields.arbeitszeit_stunden != null ? String(auftrag.fields.arbeitszeit_stunden) : '');
    setInterneNotizen(auftrag.fields.interne_notizen ?? '');
    setStep(2);
  }, [auftraege]);

  // Step 2 submit — finalize and set to abgeschlossen
  const handleFinalizeAuftrag = async () => {
    if (!selectedAuftragId) return;
    if (!arbeitsbeschreibung.trim()) {
      setStep2Error('Arbeitsbeschreibung ist ein Pflichtfeld.');
      return;
    }
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        status: 'abgeschlossen',
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        arbeitsbeschreibung,
        ersatzteile: ersatzteile || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      // Pre-fill Rechnung fields from existing if present
      if (existingRechnung) {
        setZahlungsstatusKey(existingRechnung.fields.zahlungsstatus?.key ?? RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
        setZahlungsartKey(existingRechnung.fields.zahlungsart?.key ?? 'none');
      }
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern');
    } finally {
      setStep2Saving(false);
    }
  };

  // Step 3 — update existing Rechnung
  const handleUpdateRechnung = async () => {
    if (!existingRechnung) return;
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        zahlungsstatus: zahlungsstatusKey,
      };
      if (zahlungsartKey && zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      await LivingAppsService.updateRechnungenEntry(existingRechnung.record_id, payload);
      await fetchAll();
      setCompletedAuftragId(selectedAuftragId);
      setCompletedRechnungId(existingRechnung.record_id);
      setCompletedRechnungsnummer(existingRechnung.fields.rechnungsnummer ?? null);
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren');
    } finally {
      setStep3Saving(false);
    }
  };

  // Step 3 — create new Rechnung
  const handleCreateRechnung = async () => {
    if (!selectedAuftragId) return;
    if (!rechnungsnummer.trim()) {
      setStep3Error('Rechnungsnummer ist ein Pflichtfeld.');
      return;
    }
    if (!rechnungsdatum) {
      setStep3Error('Rechnungsdatum ist ein Pflichtfeld.');
      return;
    }
    if (!betragNetto) {
      setStep3Error('Nettobetrag ist ein Pflichtfeld.');
      return;
    }
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: parseFloat(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
      };
      if (betragBrutto) payload.betrag_brutto = parseFloat(betragBrutto);
      if (zahlungsartKey && zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
      if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
      if (rechnungNotizen.trim()) payload.notizen = rechnungNotizen;

      const created = await LivingAppsService.createRechnungenEntry(payload);
      await fetchAll();
      setCompletedAuftragId(selectedAuftragId);
      setCompletedRechnungId(created.record_id);
      setCompletedRechnungsnummer(rechnungsnummer);
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung');
    } finally {
      setStep3Saving(false);
    }
  };

  // Step 3 — skip without creating/updating invoice
  const handleSkipRechnung = () => {
    setCompletedAuftragId(selectedAuftragId);
    setCompletedRechnungId(null);
    setCompletedRechnungsnummer(null);
    setStep(4);
  };

  // Reset wizard
  const handleReset = () => {
    setSelectedAuftragId(null);
    setFertigstellungsdatum('');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setStep2Error(null);
    setStep3Error(null);
    setCompletedAuftragId(null);
    setCompletedRechnungId(null);
    setCompletedRechnungsnummer(null);
    setStep(1);
  };

  // Subtitle with selected Auftrag context
  const contextSubtitle =
    selectedAuftrag && selectedKundeName
      ? `${selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'} · ${selectedKundeName}`
      : 'Werkstattauftrag in 3 Schritten abschließen';

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle={contextSubtitle}
      steps={[
        { label: 'Auftrag wählen' },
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
      {/* ── Step 1: Auftrag wählen ──────────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => {
            const kundeId = extractRecordId(a.fields.kunde ?? null);
            const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
            const kundeName = kunde
              ? `${kunde.fields.vorname ?? ''} ${kunde.fields.nachname ?? ''}`.trim()
              : 'Kein Kunde';
            return {
              id: a.record_id,
              title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
              subtitle: kundeName,
              status: a.fields.status
                ? { key: a.fields.status.key, label: a.fields.status.label }
                : undefined,
              stats: [
                { label: 'Eingang', value: a.fields.eingangsdatum ?? '–' },
                {
                  label: 'Arbeitszeit',
                  value: a.fields.arbeitszeit_stunden != null
                    ? `${a.fields.arbeitszeit_stunden} Std.`
                    : '–',
                },
              ],
              icon: <IconTools size={20} className="text-primary" />,
            };
          })}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftragsnummer oder Kunde suchen…"
          emptyIcon={<IconClipboardList size={32} className="text-muted-foreground" />}
          emptyText="Keine offenen Aufträge gefunden."
        />
      )}

      {/* ── Step 2: Finalisieren ────────────────────────────────────── */}
      {step === 2 && (
        selectedAuftragId && selectedAuftrag ? (
          <div className="space-y-6 max-w-2xl">
            {/* Context header */}
            <div className="rounded-2xl border bg-card p-4 flex items-center gap-3">
              <IconTools size={22} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </p>
                <p className="text-sm text-muted-foreground truncate">{selectedKundeName}</p>
              </div>
              <div className="ml-auto shrink-0">
                <StatusBadge
                  statusKey={selectedAuftrag.fields.status?.key}
                  label={selectedAuftrag.fields.status?.label}
                />
              </div>
            </div>

            <p className="text-sm text-muted-foreground">
              Der Auftrag wird nach dem Speichern automatisch auf{' '}
              <strong>Abgeschlossen</strong> gesetzt.
            </p>

            {/* Fertigstellungsdatum */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Fertigstellungsdatum</label>
              <Input
                type="date"
                value={fertigstellungsdatum}
                onChange={e => setFertigstellungsdatum(e.target.value)}
              />
            </div>

            {/* Arbeitsbeschreibung (required) */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">
                Arbeitsbeschreibung <span className="text-destructive">*</span>
              </label>
              <textarea
                className="w-full min-h-[120px] rounded-xl border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="Durchgeführte Arbeiten beschreiben…"
                value={arbeitsbeschreibung}
                onChange={e => setArbeitsbeschreibung(e.target.value)}
              />
            </div>

            {/* Ersatzteile */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Verwendete Ersatzteile</label>
              <textarea
                className="w-full min-h-[80px] rounded-xl border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="Ersatzteile auflisten…"
                value={ersatzteile}
                onChange={e => setErsatzteile(e.target.value)}
              />
            </div>

            {/* Arbeitszeit */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
              <Input
                type="number"
                min="0"
                step="0.5"
                placeholder="z.B. 2.5"
                value={arbeitszeitStunden}
                onChange={e => setArbeitszeitStunden(e.target.value)}
              />
            </div>

            {/* Interne Notizen */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium">Interne Notizen</label>
              <textarea
                className="w-full min-h-[80px] rounded-xl border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                placeholder="Interne Anmerkungen…"
                value={interneNotizen}
                onChange={e => setInterneNotizen(e.target.value)}
              />
            </div>

            {step2Error && (
              <div className="flex items-center gap-2 rounded-xl bg-destructive/10 border border-destructive/30 px-4 py-3 text-sm text-destructive">
                <IconAlertTriangle size={16} className="shrink-0" />
                {step2Error}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(1)} disabled={step2Saving}>
                Zurück
              </Button>
              <Button
                onClick={handleFinalizeAuftrag}
                disabled={step2Saving || !arbeitsbeschreibung.trim()}
                className="sm:ml-auto"
              >
                {step2Saving ? 'Speichern…' : 'Abschließen & Weiter zur Rechnung'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt benötigt einen ausgewählten Auftrag aus Schritt 1.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* ── Step 3: Rechnung ────────────────────────────────────────── */}
      {step === 3 && (
        selectedAuftragId && selectedAuftrag ? (
          <div className="space-y-6 max-w-2xl">
            {/* Context header */}
            <div className="rounded-2xl border bg-card p-4 flex items-center gap-3">
              <IconFileInvoice size={22} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="font-semibold truncate">
                  {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                </p>
                <p className="text-sm text-muted-foreground truncate">{selectedKundeName}</p>
              </div>
              <div className="ml-auto shrink-0">
                <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
              </div>
            </div>

            {existingRechnung ? (
              /* ── Existing Rechnung found: update Zahlungsstatus only ── */
              <div className="space-y-5">
                <div className="rounded-2xl border bg-secondary/40 px-4 py-3 text-sm">
                  <p className="font-medium mb-1">Bestehende Rechnung gefunden</p>
                  <p className="text-muted-foreground">
                    Rechnungsnummer:{' '}
                    <strong>{existingRechnung.fields.rechnungsnummer ?? '–'}</strong>
                    {existingRechnung.fields.betrag_brutto != null && (
                      <span>
                        {' '}· Brutto:{' '}
                        <strong>
                          {existingRechnung.fields.betrag_brutto.toLocaleString('de-DE', {
                            style: 'currency',
                            currency: 'EUR',
                          })}
                        </strong>
                      </span>
                    )}
                  </p>
                </div>

                {/* Zahlungsstatus */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {RECHNUNGEN_ZAHLUNGSSTATUS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Zahlungsart */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Zahlungsart</label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Art wählen (optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {RECHNUNGEN_ZAHLUNGSART.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {step3Error && (
                  <div className="flex items-center gap-2 rounded-xl bg-destructive/10 border border-destructive/30 px-4 py-3 text-sm text-destructive">
                    <IconAlertTriangle size={16} className="shrink-0" />
                    {step3Error}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button variant="outline" onClick={() => setStep(2)} disabled={step3Saving}>
                    Zurück
                  </Button>
                  <Button variant="ghost" onClick={handleSkipRechnung} disabled={step3Saving}>
                    Überspringen
                  </Button>
                  <Button
                    onClick={handleUpdateRechnung}
                    disabled={step3Saving}
                    className="sm:ml-auto"
                  >
                    {step3Saving ? 'Speichern…' : 'Rechnung aktualisieren'}
                  </Button>
                </div>
              </div>
            ) : (
              /* ── No existing Rechnung: create new ── */
              <div className="space-y-5">
                <p className="text-sm text-muted-foreground">
                  Noch keine Rechnung für diesen Auftrag vorhanden. Jetzt eine ausstellen oder
                  überspringen.
                </p>

                {/* Rechnungsnummer (required) */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Rechnungsnummer <span className="text-destructive">*</span>
                  </label>
                  <Input
                    placeholder="z.B. RE-2026-001"
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                  />
                </div>

                {/* Rechnungsdatum (required) */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="date"
                    value={rechnungsdatum}
                    onChange={e => setRechnungsdatum(e.target.value)}
                  />
                </div>

                {/* Beträge */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">
                      Betrag Netto (€) <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium">Betrag Brutto (€)</label>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="0.00"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                    />
                  </div>
                </div>

                {/* Zahlungsstatus (required) */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {RECHNUNGEN_ZAHLUNGSSTATUS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Zahlungsart */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Zahlungsart</label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Art wählen (optional)" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {RECHNUNGEN_ZAHLUNGSART.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Fälligkeitsdatum */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Fälligkeitsdatum</label>
                  <Input
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={e => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>

                {/* Notizen */}
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Notizen</label>
                  <textarea
                    className="w-full min-h-[80px] rounded-xl border border-input bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                    placeholder="Anmerkungen zur Rechnung…"
                    value={rechnungNotizen}
                    onChange={e => setRechnungNotizen(e.target.value)}
                  />
                </div>

                {step3Error && (
                  <div className="flex items-center gap-2 rounded-xl bg-destructive/10 border border-destructive/30 px-4 py-3 text-sm text-destructive">
                    <IconAlertTriangle size={16} className="shrink-0" />
                    {step3Error}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button variant="outline" onClick={() => setStep(2)} disabled={step3Saving}>
                    Zurück
                  </Button>
                  <Button variant="ghost" onClick={handleSkipRechnung} disabled={step3Saving}>
                    Überspringen
                  </Button>
                  <Button
                    onClick={handleCreateRechnung}
                    disabled={step3Saving || !rechnungsnummer.trim() || !rechnungsdatum || !betragNetto}
                    className="sm:ml-auto"
                  >
                    {step3Saving ? 'Erstellen…' : 'Rechnung ausstellen'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt benötigt einen abgeschlossenen Auftrag aus Schritt 2.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* ── Step 4: Fertig ──────────────────────────────────────────── */}
      {step === 4 && (
        completedAuftragId ? (
          <div className="flex flex-col items-center text-center gap-6 py-8 max-w-md mx-auto">
            <div className="flex items-center justify-center w-16 h-16 rounded-full bg-primary/10">
              <IconCircleCheck size={40} className="text-primary" />
            </div>

            <div className="space-y-2">
              <h2 className="text-xl font-bold">Auftrag abgeschlossen!</h2>
              <p className="text-sm text-muted-foreground">
                Der Auftrag wurde erfolgreich finalisiert.
              </p>
            </div>

            {/* Summary */}
            <div className="w-full rounded-2xl border bg-card p-5 text-left space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm text-muted-foreground">Auftrag</span>
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-medium truncate">
                    {auftraege.find(a => a.record_id === completedAuftragId)?.fields.auftragsnummer
                      ?? completedAuftragId.slice(-6)}
                  </span>
                  <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
                </div>
              </div>

              {completedRechnungsnummer && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">Rechnung</span>
                  <span className="font-medium">{completedRechnungsnummer}</span>
                </div>
              )}

              {!completedRechnungId && (
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm text-muted-foreground">Rechnung</span>
                  <span className="text-sm text-muted-foreground italic">Übersprungen</span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 w-full">
              <Button variant="outline" onClick={handleReset} className="flex-1">
                Weiteren Auftrag abschließen
              </Button>
              <a href="#/" className="flex-1">
                <Button className="w-full">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Kein abgeschlossener Auftrag gefunden. Bitte starte den Ablauf neu.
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
