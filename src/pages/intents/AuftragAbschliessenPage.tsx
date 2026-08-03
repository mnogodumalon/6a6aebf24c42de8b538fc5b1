/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (nur offen|in_bearbeitung|warten_auf_teile) →
 *        2) Abschluss bestätigen & Details bearbeiten (setzt status=abgeschlossen) →
 *        3) Rechnung erstellen (createRechnungenEntry, verknüpft per auftrag-URL) →
 *        4) Zusammenfassung.
 * Reads: auftraege. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { EnrichedAuftraege } from '@/types/enriched';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';
import { IconClipboardCheck, IconFileInvoice, IconCircleCheck, IconAlertCircle } from '@tabler/icons-react';

const AUFTRAEGE_STATUS_OPTS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNGEN_ZAHLUNGSSTATUS_OPTS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNGEN_ZAHLUNGSART_OPTS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUS_KEYS = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll } = useDashboardData();

  // Step state — driven by IntentWizardShell (deep-links via ?step=N)
  const [step, setStep] = useState(1);

  // Step 1: selected Auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.hash.includes('?') ? window.location.hash.split('?')[1] : '');
    return params.get('auftragId') ?? null;
  });

  // Step 2: editable completion fields
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3: Rechnung form
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(() => format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(
    RECHNUNGEN_ZAHLUNGSSTATUS_OPTS[0]?.key ?? 'offen'
  );
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Created Rechnung for step 4 summary
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungData, setCreatedRechnungData] = useState<{
    rechnungsnummer: string;
    betragBrutto: string;
    zahlungsstatusLabel: string;
  } | null>(null);

  // Auto-initialize step 2 fields when Auftrag is pre-selected via URL param
  const auftragList = useMemo(() => (auftraege as unknown as EnrichedAuftraege[]) ?? [], [auftraege]);

  const eligibleAuftraege = useMemo(
    () => auftragList.filter((a) => ELIGIBLE_STATUS_KEYS.has(a.fields.status?.key ?? '')),
    [auftragList]
  );

  const selectedAuftrag: EnrichedAuftraege | null = useMemo(() => {
    if (!selectedAuftragId) return null;
    return auftragList.find((a) => a.record_id === selectedAuftragId) ?? null;
  }, [selectedAuftragId, auftragList]);

  // Auto-jump to step 2 when auftragId param is set and data is loaded
  const [didAutoJump, setDidAutoJump] = useState(false);
  if (!loading && !didAutoJump && selectedAuftragId && selectedAuftrag && step === 1) {
    setDidAutoJump(true);
    setFertigstellungsdatum(selectedAuftrag.fields.fertigstellungsdatum ?? '');
    setArbeitszeitStunden(
      selectedAuftrag.fields.arbeitszeit_stunden != null
        ? String(selectedAuftrag.fields.arbeitszeit_stunden)
        : ''
    );
    setErsatzteile(selectedAuftrag.fields.ersatzteile ?? '');
    setInterneNotizen(selectedAuftrag.fields.interne_notizen ?? '');
    setStep(2);
  }

  const handleAuftragSelect = (id: string) => {
    setSelectedAuftragId(id);
    const auftrag = auftragList.find((a) => a.record_id === id);
    if (auftrag) {
      setFertigstellungsdatum(auftrag.fields.fertigstellungsdatum ?? '');
      setArbeitszeitStunden(
        auftrag.fields.arbeitszeit_stunden != null
          ? String(auftrag.fields.arbeitszeit_stunden)
          : ''
      );
      setErsatzteile(auftrag.fields.ersatzteile ?? '');
      setInterneNotizen(auftrag.fields.interne_notizen ?? '');
    }
    setStep(2);
  };

  const handleStep2Submit = async () => {
    if (!selectedAuftragId) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        status: 'abgeschlossen',
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? Number(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren des Auftrags.');
    } finally {
      setStep2Saving(false);
    }
  };

  const handleNettoChange = (val: string) => {
    setBetragNetto(val);
    if (val && !isNaN(Number(val))) {
      setBetragBrutto(String(Math.round(Number(val) * 1.19 * 100) / 100));
    }
  };

  const handleStep3Submit = async () => {
    if (!selectedAuftragId || !rechnungsnummer) return;
    // Guard against duplicate create on retry
    if (createdRechnungId) {
      setStep(4);
      return;
    }
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: betragNetto ? Number(betragNetto) : undefined,
        betrag_brutto: betragBrutto ? Number(betragBrutto) : undefined,
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
      };
      if (zahlungsartKey && zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      if (faelligkeitsdatum) {
        payload.faelligkeitsdatum = faelligkeitsdatum;
      }
      if (rechnungNotizen) {
        payload.notizen = rechnungNotizen;
      }
      const created = await LivingAppsService.createRechnungenEntry(payload);
      const statusLabel =
        RECHNUNGEN_ZAHLUNGSSTATUS_OPTS.find((o) => o.key === zahlungsstatusKey)?.label ??
        zahlungsstatusKey;
      setCreatedRechnungId(created.record_id);
      setCreatedRechnungData({
        rechnungsnummer,
        betragBrutto: betragBrutto || betragNetto || '–',
        zahlungsstatusLabel: statusLabel,
      });
      await fetchAll();
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleReset = () => {
    setSelectedAuftragId(null);
    setFertigstellungsdatum('');
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(RECHNUNGEN_ZAHLUNGSSTATUS_OPTS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setStep2Error(null);
    setStep3Error(null);
    setCreatedRechnungId(null);
    setCreatedRechnungData(null);
    setDidAutoJump(false);
    setStep(1);
  };

  const wizardSteps = [
    { label: 'Auftrag' },
    { label: 'Abschluss' },
    { label: 'Rechnung' },
    { label: 'Fertig' },
  ];

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={wizardSteps}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Auftrag wählen ─────────────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map((a) => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
            subtitle: [
              a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
              a.fields.arbeitsbeschreibung
                ? a.fields.arbeitsbeschreibung.slice(0, 80) + (a.fields.arbeitsbeschreibung.length > 80 ? '…' : '')
                : null,
            ]
              .filter(Boolean)
              .join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            icon: <IconClipboardCheck size={20} className="text-primary" />,
          }))}
          onSelect={handleAuftragSelect}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden."
        />
      )}

      {/* ── Step 2: Abschluss bestätigen ──────────────────────────────── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6 max-w-2xl mx-auto">
            {/* Auftrag Details (readonly) */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b bg-secondary/40">
                <div className="flex items-center gap-2">
                  <IconClipboardCheck size={18} className="text-primary" />
                  <span className="font-semibold text-foreground">
                    {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
                  </span>
                  {selectedAuftrag.fields.status && (
                    <StatusBadge
                      statusKey={selectedAuftrag.fields.status.key}
                      label={selectedAuftrag.fields.status.label}
                    />
                  )}
                </div>
                {selectedAuftrag.fields.eingangsdatum && (
                  <p className="text-xs text-muted-foreground mt-1">
                    Eingang: {selectedAuftrag.fields.eingangsdatum}
                  </p>
                )}
              </div>
              <div className="px-5 py-4 space-y-2">
                {selectedAuftrag.fields.arbeitsbeschreibung && (
                  <div>
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                      Arbeitsbeschreibung
                    </span>
                    <p className="text-sm text-foreground mt-0.5 whitespace-pre-wrap">
                      {selectedAuftrag.fields.arbeitsbeschreibung}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Editable Abschluss fields */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b">
                <h3 className="font-semibold text-foreground">Abschlussdetails</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Der Status wird auf <strong>Abgeschlossen</strong> gesetzt.
                </p>
              </div>
              <div className="px-5 py-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                    <Input
                      id="fertigstellungsdatum"
                      type="date"
                      value={fertigstellungsdatum}
                      onChange={(e) => setFertigstellungsdatum(e.target.value)}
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
                      onChange={(e) => setArbeitszeitStunden(e.target.value)}
                      placeholder="z. B. 2.5"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ersatzteile">Ersatzteile</Label>
                  <Textarea
                    id="ersatzteile"
                    value={ersatzteile}
                    onChange={(e) => setErsatzteile(e.target.value)}
                    placeholder="Verwendete Ersatzteile …"
                    rows={3}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="interneNotizen">Interne Notizen</Label>
                  <Textarea
                    id="interneNotizen"
                    value={interneNotizen}
                    onChange={(e) => setInterneNotizen(e.target.value)}
                    placeholder="Nur für interne Zwecke …"
                    rows={3}
                  />
                </div>
              </div>
            </div>

            {step2Error && (
              <div className="flex items-center gap-2 text-destructive text-sm rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
                <IconAlertCircle size={16} />
                <span>{step2Error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setStep(1)}
                disabled={step2Saving}
              >
                Zurück
              </Button>
              <Button
                className="w-full sm:flex-1"
                onClick={handleStep2Submit}
                disabled={step2Saving}
              >
                {step2Saving ? 'Wird gespeichert …' : 'Auftrag abschließen & weiter zur Rechnung'}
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

      {/* ── Step 3: Rechnung erstellen ─────────────────────────────────── */}
      {step === 3 && (
        selectedAuftragId ? (
          <div className="space-y-6 max-w-2xl mx-auto">
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b">
                <div className="flex items-center gap-2">
                  <IconFileInvoice size={18} className="text-primary" />
                  <h3 className="font-semibold text-foreground">Rechnung erstellen</h3>
                </div>
                {selectedAuftrag && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Für Auftrag: {selectedAuftrag.fields.auftragsnummer ?? selectedAuftragId}
                  </p>
                )}
              </div>
              <div className="px-5 py-4 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="rechnungsnummer">
                      Rechnungsnummer <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="rechnungsnummer"
                      value={rechnungsnummer}
                      onChange={(e) => setRechnungsnummer(e.target.value)}
                      placeholder="z. B. RE-2026-001"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="rechnungsdatum">Rechnungsdatum</Label>
                    <Input
                      id="rechnungsdatum"
                      type="date"
                      value={rechnungsdatum}
                      onChange={(e) => setRechnungsdatum(e.target.value)}
                    />
                  </div>
                </div>

                {/* Netto / Brutto mit Live-Hinweis */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="betragNetto">Betrag Netto (€)</Label>
                    <Input
                      id="betragNetto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragNetto}
                      onChange={(e) => handleNettoChange(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="betragBrutto">
                      Betrag Brutto (€)
                      {betragNetto && !isNaN(Number(betragNetto)) && (
                        <span className="ml-1.5 text-xs text-muted-foreground font-normal">
                          (Vorschlag: {String(Math.round(Number(betragNetto) * 1.19 * 100) / 100)} € inkl. 19% USt.)
                        </span>
                      )}
                    </Label>
                    <Input
                      id="betragBrutto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragBrutto}
                      onChange={(e) => setBetragBrutto(e.target.value)}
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
                        <SelectValue placeholder="Status wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        {RECHNUNGEN_ZAHLUNGSSTATUS_OPTS.map((opt) => (
                          <SelectItem key={opt.key} value={opt.key}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="zahlungsart">Zahlungsart</Label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger id="zahlungsart">
                        <SelectValue placeholder="Zahlungsart wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Keine Angabe</SelectItem>
                        {RECHNUNGEN_ZAHLUNGSART_OPTS.map((opt) => (
                          <SelectItem key={opt.key} value={opt.key}>
                            {opt.label}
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
                    onChange={(e) => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="rechnungNotizen">Notizen</Label>
                  <Textarea
                    id="rechnungNotizen"
                    value={rechnungNotizen}
                    onChange={(e) => setRechnungNotizen(e.target.value)}
                    placeholder="Zusätzliche Hinweise zur Rechnung …"
                    rows={3}
                  />
                </div>
              </div>
            </div>

            {step3Error && (
              <div className="flex items-center gap-2 text-destructive text-sm rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3">
                <IconAlertCircle size={16} />
                <span>{step3Error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                variant="outline"
                className="w-full sm:w-auto"
                onClick={() => setStep(2)}
                disabled={step3Saving}
              >
                Zurück
              </Button>
              <Button
                className="w-full sm:flex-1"
                onClick={handleStep3Submit}
                disabled={step3Saving || !rechnungsnummer}
              >
                {step3Saving ? 'Wird erstellt …' : 'Rechnung erstellen'}
              </Button>
            </div>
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

      {/* ── Step 4: Zusammenfassung ────────────────────────────────────── */}
      {step === 4 && (
        createdRechnungData ? (
          <div className="space-y-6 max-w-2xl mx-auto">
            {/* Success header */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-6 flex flex-col items-center text-center gap-3">
                <div className="w-14 h-14 rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
                  <IconCircleCheck size={32} className="text-green-600 dark:text-green-400" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-foreground">Auftrag abgeschlossen!</h3>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    Auftrag und Rechnung wurden erfolgreich gespeichert.
                  </p>
                </div>
              </div>
            </div>

            {/* Auftrag summary */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b bg-secondary/40">
                <div className="flex items-center gap-2">
                  <IconClipboardCheck size={16} className="text-primary" />
                  <span className="font-medium text-foreground text-sm">Auftrag</span>
                </div>
              </div>
              <div className="px-5 py-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Auftragsnummer</span>
                  <span className="text-sm font-medium text-foreground">
                    {selectedAuftrag?.fields.auftragsnummer ?? selectedAuftragId ?? '–'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Status</span>
                  <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
                </div>
                {fertigstellungsdatum && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Fertigstellung</span>
                    <span className="text-sm font-medium text-foreground">{fertigstellungsdatum}</span>
                  </div>
                )}
                {arbeitszeitStunden && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Arbeitszeit</span>
                    <span className="text-sm font-medium text-foreground">{arbeitszeitStunden} Std.</span>
                  </div>
                )}
              </div>
            </div>

            {/* Rechnung summary */}
            <div className="rounded-2xl border bg-card overflow-hidden shadow-sm">
              <div className="px-5 py-4 border-b bg-secondary/40">
                <div className="flex items-center gap-2">
                  <IconFileInvoice size={16} className="text-primary" />
                  <span className="font-medium text-foreground text-sm">Rechnung</span>
                </div>
              </div>
              <div className="px-5 py-4 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Rechnungsnummer</span>
                  <span className="text-sm font-medium text-foreground">
                    {createdRechnungData.rechnungsnummer}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Betrag (Brutto)</span>
                  <span className="text-sm font-medium text-foreground">
                    {createdRechnungData.betragBrutto !== '–'
                      ? `${Number(createdRechnungData.betragBrutto).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`
                      : '–'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Zahlungsstatus</span>
                  <StatusBadge
                    statusKey={zahlungsstatusKey}
                    label={createdRechnungData.zahlungsstatusLabel}
                  />
                </div>
                {rechnungsdatum && (
                  <div className="flex justify-between items-center">
                    <span className="text-sm text-muted-foreground">Rechnungsdatum</span>
                    <span className="text-sm font-medium text-foreground">{rechnungsdatum}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3">
              <Button className="w-full sm:w-auto" variant="outline" onClick={handleReset}>
                Weiteren Auftrag abschließen
              </Button>
              <a href="#/" className="w-full sm:w-auto">
                <Button className="w-full">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt benötigt eine erstellte Rechnung aus Schritt 3.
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
