/**
 * Auftrag abschließen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (nur offen/in_bearbeitung/warten_auf_teile) →
 *        2) Auftrag abschließen (fertigstellungsdatum, arbeitszeit, ersatzteile, notizen) →
 *        3) Rechnung erstellen (rechnungsnummer, betrag, zahlungsstatus etc.) →
 *        4) Erfolg (Zusammenfassung).
 * Reads: auftraege, kunden. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import {
  IconClipboardCheck,
  IconFileInvoice,
  IconCircleCheck,
  IconTool,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUS_KEYS = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

export default function AuftragAbschliessenPage() {
  const { auftraege, kunden, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 state
  const [selectedAuftrag, setSelectedAuftrag] = useState<EnrichedAuftraege | null>(null);

  // Step 2 state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(
    format(new Date(), 'yyyy-MM-dd')
  );
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 state
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(
    format(new Date(), 'yyyy-MM-dd')
  );
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(
    ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen'
  );
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [notizen, setNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);

  // Step 4 / success state
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');
  const [createdBetragBrutto, setCreatedBetragBrutto] = useState<number | null>(null);
  const [createdZahlungsstatus, setCreatedZahlungsstatus] = useState('');

  const auftraegeList = Object.values(auftraege ?? {}) as EnrichedAuftraege[];
  const kundenMap = kunden ?? {};

  const eligibleAuftraege = auftraegeList.filter(
    (a) => a.fields.status?.key && ELIGIBLE_STATUS_KEYS.includes(a.fields.status.key)
  );

  const resolveKundeName = useCallback(
    (auftrag: EnrichedAuftraege): string => {
      const kundeUrl = auftrag.fields.kunde;
      if (!kundeUrl) return '';
      const kundeId = extractRecordId(kundeUrl);
      if (!kundeId) return '';
      const kunde = Object.values(kundenMap).find((k) => (k as { record_id: string }).record_id === kundeId) as
        | { fields: { vorname?: string; nachname?: string } }
        | undefined;
      if (!kunde) return '';
      return [kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ');
    },
    [kundenMap]
  );

  const handleSelectAuftrag = (id: string) => {
    const found = eligibleAuftraege.find((a) => a.record_id === id);
    if (!found) return;
    setSelectedAuftrag(found);
    // Pre-fill step 2 with existing values
    setArbeitszeitStunden(found.fields.arbeitszeit_stunden != null ? String(found.fields.arbeitszeit_stunden) : '');
    setErsatzteile(found.fields.ersatzteile ?? '');
    setInterneNotizen(found.fields.interne_notizen ?? '');
    setStep(2);
  };

  const handleStep2Submit = async () => {
    if (!selectedAuftrag) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        arbeitszeit_stunden: arbeitszeitStunden !== '' ? parseFloat(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern des Auftrags.');
    } finally {
      setStep2Saving(false);
    }
  };

  const handleStep3Submit = async () => {
    if (!selectedAuftrag) return;
    if (!rechnungsnummer.trim()) {
      setStep3Error('Bitte eine Rechnungsnummer eingeben.');
      return;
    }
    if (!rechnungsdatum) {
      setStep3Error('Bitte ein Rechnungsdatum wählen.');
      return;
    }
    if (!betragNetto.trim()) {
      setStep3Error('Bitte den Nettobetrag eingeben.');
      return;
    }
    if (!zahlungsstatusKey) {
      setStep3Error('Bitte einen Zahlungsstatus wählen.');
      return;
    }

    // Idempotency guard: don't create a second invoice on retry
    if (createdRechnungId) {
      setStep(4);
      return;
    }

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
      if (betragBrutto.trim()) {
        payload.betrag_brutto = parseFloat(betragBrutto);
      }
      if (zahlungsartKey && zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      if (faelligkeitsdatum) {
        payload.faelligkeitsdatum = faelligkeitsdatum;
      }
      if (notizen.trim()) {
        payload.notizen = notizen.trim();
      }

      const result = await LivingAppsService.createRechnungenEntry(payload as Parameters<typeof LivingAppsService.createRechnungenEntry>[0]);
      await fetchAll();

      const bruttoNum = betragBrutto.trim() ? parseFloat(betragBrutto) : null;
      const statusLabel = ZAHLUNGSSTATUS_OPTIONS.find((o) => o.key === zahlungsstatusKey)?.label ?? zahlungsstatusKey;

      setCreatedRechnungId(result.record_id);
      setCreatedRechnungsnummer(rechnungsnummer.trim());
      setCreatedBetragBrutto(bruttoNum ?? parseFloat(betragNetto));
      setCreatedZahlungsstatus(statusLabel);
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedAuftrag(null);
    setFertigstellungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
    setCreatedRechnungsnummer('');
    setCreatedBetragBrutto(null);
    setCreatedZahlungsstatus('');
  };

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
      {/* ─── Step 1: Auftrag wählen ─────────────────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map((a) => {
            const kundeName = resolveKundeName(a);
            return {
              id: a.record_id,
              title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
              subtitle: [
                a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
                kundeName ? `Kunde: ${kundeName}` : null,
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
              icon: <IconClipboardCheck size={20} className="text-primary" />,
            };
          })}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden"
          emptyIcon={<IconClipboardCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* ─── Step 2: Auftrag abschließen ────────────────────────────────────── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6 max-w-xl mx-auto">
            {/* Auftrag summary */}
            <div className="rounded-2xl border bg-card p-4 space-y-3 overflow-hidden">
              <div className="flex items-center gap-2">
                <IconTool size={18} className="text-primary shrink-0" />
                <h3 className="font-semibold text-base truncate">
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
              <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
                {selectedAuftrag.fields.eingangsdatum && (
                  <span>Eingang: {selectedAuftrag.fields.eingangsdatum}</span>
                )}
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <span>Arbeitszeit: {selectedAuftrag.fields.arbeitszeit_stunden} h</span>
                )}
              </div>
            </div>

            {/* Editable fields */}
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={(e) => setFertigstellungsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  value={arbeitszeitStunden}
                  onChange={(e) => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 2.5"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Ersatzteile</label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                  value={ersatzteile}
                  onChange={(e) => setErsatzteile(e.target.value)}
                  placeholder="Verwendete Ersatzteile …"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Interne Notizen</label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                  value={interneNotizen}
                  onChange={(e) => setInterneNotizen(e.target.value)}
                  placeholder="Notizen für interne Zwecke …"
                />
              </div>
            </div>

            {step2Error && (
              <p className="text-sm text-destructive rounded-md bg-destructive/10 px-3 py-2">
                {step2Error}
              </p>
            )}

            <div className="flex gap-3 flex-wrap">
              <Button
                variant="outline"
                onClick={() => setStep(1)}
                disabled={step2Saving}
              >
                Zurück
              </Button>
              <Button
                onClick={handleStep2Submit}
                disabled={step2Saving || !fertigstellungsdatum}
                className="flex-1"
              >
                {step2Saving ? 'Wird gespeichert …' : 'Auftrag abschließen'}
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

      {/* ─── Step 3: Rechnung erstellen ─────────────────────────────────────── */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6 max-w-xl mx-auto">
            {/* Context reminder */}
            <div className="rounded-2xl border bg-secondary/40 p-3 flex items-center gap-3 overflow-hidden">
              <IconFileInvoice size={18} className="text-primary shrink-0" />
              <span className="text-sm font-medium truncate">
                Rechnung für {selectedAuftrag.fields.auftragsnummer ?? 'Auftrag'}
              </span>
            </div>

            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">
                  Rechnungsnummer <span className="text-destructive">*</span>
                </label>
                <Input
                  value={rechnungsnummer}
                  onChange={(e) => setRechnungsnummer(e.target.value)}
                  placeholder="z. B. RE-2026-001"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="date"
                    value={rechnungsdatum}
                    onChange={(e) => setRechnungsdatum(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Fälligkeitsdatum</label>
                  <Input
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={(e) => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Betrag netto (€) <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragNetto}
                    onChange={(e) => setBetragNetto(e.target.value)}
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
                    onChange={(e) => setBetragBrutto(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </label>
                  <Select
                    value={zahlungsstatusKey}
                    onValueChange={setZahlungsstatusKey}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1">
                  <label className="text-sm font-medium">Zahlungsart</label>
                  <Select
                    value={zahlungsartKey}
                    onValueChange={setZahlungsartKey}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Art wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map((opt) => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Notizen</label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-ring"
                  value={notizen}
                  onChange={(e) => setNotizen(e.target.value)}
                  placeholder="Anmerkungen zur Rechnung …"
                />
              </div>
            </div>

            {step3Error && (
              <p className="text-sm text-destructive rounded-md bg-destructive/10 px-3 py-2">
                {step3Error}
              </p>
            )}

            <div className="flex gap-3 flex-wrap">
              <Button
                variant="outline"
                onClick={() => setStep(2)}
                disabled={step3Saving}
              >
                Zurück
              </Button>
              <Button
                onClick={handleStep3Submit}
                disabled={
                  step3Saving ||
                  !rechnungsnummer.trim() ||
                  !rechnungsdatum ||
                  !betragNetto.trim() ||
                  !zahlungsstatusKey
                }
                className="flex-1"
              >
                {step3Saving ? 'Rechnung wird erstellt …' : 'Rechnung erstellen'}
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

      {/* ─── Step 4: Erfolg ─────────────────────────────────────────────────── */}
      {step === 4 && (
        selectedAuftrag && createdRechnungId ? (
          <div className="max-w-md mx-auto space-y-6 text-center">
            <div className="flex justify-center">
              <div className="rounded-full bg-primary/10 p-4">
                <IconCircleCheck size={48} className="text-primary" />
              </div>
            </div>

            <div>
              <h2 className="text-xl font-semibold">Auftrag abgeschlossen!</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Auftrag und Rechnung wurden erfolgreich gespeichert.
              </p>
            </div>

            {/* Summary card */}
            <div className="rounded-2xl border bg-card p-4 text-left space-y-3 overflow-hidden">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground">Auftragsnummer</span>
                <span className="font-medium truncate">
                  {selectedAuftrag.fields.auftragsnummer ?? '—'}
                </span>
              </div>
              <div className="h-px bg-border" />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground">Rechnungsnummer</span>
                <span className="font-medium truncate">{createdRechnungsnummer}</span>
              </div>
              <div className="h-px bg-border" />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground">Betrag</span>
                <span className="font-semibold text-primary">
                  {createdBetragBrutto != null
                    ? `${createdBetragBrutto.toLocaleString('de-DE', { minimumFractionDigits: 2 })} €`
                    : '—'}
                </span>
              </div>
              <div className="h-px bg-border" />
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm text-muted-foreground">Zahlungsstatus</span>
                <StatusBadge statusKey={zahlungsstatusKey} label={createdZahlungsstatus} />
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <Button onClick={handleReset} variant="outline">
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
              Dieser Schritt braucht die vorherigen Schritte.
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
