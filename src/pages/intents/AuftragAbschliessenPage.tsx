/**
 * Auftrag abschließen & Rechnung erstellen — 4-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (nur offen/in_bearbeitung/warten_auf_teile) →
 *        2) Auftrag abschließen (fertigstellungsdatum, arbeitszeit, ersatzteile, notizen) →
 *        3) Rechnung erstellen (rechnungsnummer, betrag, zahlungsstatus, …) →
 *        4) Zusammenfassung.
 * Reads: auftraege, kunden, fahrzeuge.
 * Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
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
import type { EnrichedAuftraege } from '@/types/enriched';
import { lookupKey, formatDate, formatCurrency } from '@/lib/formatters';
import {
  IconTool,
  IconCheck,
  IconAlertCircle,
  IconFileInvoice,
  IconCar,
  IconUser,
} from '@tabler/icons-react';

const ELIGIBLE_STATUSES = ['offen', 'in_bearbeitung', 'warten_auf_teile'];

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

export default function AuftragAbschliessenPage() {
  const { auftraege, kunden, fahrzeuge, loading, error, fetchAll } = useDashboardData();
  const [searchParams] = useSearchParams();

  // Wizard step
  const [step, setStep] = useState(1);

  // Step 1 — selected Auftrag
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2 — Auftrag abschließen fields
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Submitting, setStep2Submitting] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 — Rechnung erstellen fields
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [step3Submitting, setStep3Submitting] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  // Guard against double-submit
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);

  // Deep-link: pre-select auftrag from URL param
  useEffect(() => {
    const auftragId = searchParams.get('auftragId');
    if (auftragId && !selectedAuftragId) {
      setSelectedAuftragId(auftragId);
    }
  }, [searchParams, selectedAuftragId]);

  // Build kundenMap and fahrzeugeMap for enrichment
  const kundenMap = useMemo(() => {
    const m = new Map<string, string>();
    kunden.forEach(k => m.set(k.record_id, `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim()));
    return m;
  }, [kunden]);

  const fahrzeugeMap = useMemo(() => {
    const m = new Map<string, string>();
    fahrzeuge.forEach(f => m.set(f.record_id, `${f.fields.marke ?? ''} ${f.fields.modell ?? ''} (${f.fields.kennzeichen ?? ''})`.trim()));
    return m;
  }, [fahrzeuge]);

  // Eligible auftraege filtered client-side
  const eligibleAuftraege = useMemo(() => {
    return auftraege.filter(a => {
      const statusVal = lookupKey(a.fields.status);
      return statusVal != null && ELIGIBLE_STATUSES.includes(statusVal);
    });
  }, [auftraege]);

  // Enrich selected auftrag
  const selectedAuftrag = useMemo((): EnrichedAuftraege | null => {
    if (!selectedAuftragId) return null;
    const a = auftraege.find(x => x.record_id === selectedAuftragId);
    if (!a) return null;
    const kundeId = extractRecordId(a.fields.kunde);
    const fahrzeugId = extractRecordId(a.fields.fahrzeug);
    return {
      ...a,
      kundeName: kundeId ? (kundenMap.get(kundeId) ?? '—') : '—',
      fahrzeugName: fahrzeugId ? (fahrzeugeMap.get(fahrzeugId) ?? '—') : '—',
      mitarbeiterName: '',
    };
  }, [selectedAuftragId, auftraege, kundenMap, fahrzeugeMap]);

  // Pre-fill step 2 fields when auftrag is selected
  useEffect(() => {
    if (selectedAuftrag) {
      setArbeitszeitStunden(selectedAuftrag.fields.arbeitszeit_stunden != null ? String(selectedAuftrag.fields.arbeitszeit_stunden) : '');
      setErsatzteile(selectedAuftrag.fields.ersatzteile ?? '');
      setInterneNotizen(selectedAuftrag.fields.interne_notizen ?? '');
    }
  }, [selectedAuftrag]);

  // Step 1 selection handler
  const handleSelectAuftrag = (id: string) => {
    setSelectedAuftragId(id);
    setStep(2);
  };

  // Step 2 submit — update the Auftrag to abgeschlossen
  const handleStep2Submit = async () => {
    if (!selectedAuftrag) return;
    setStep2Submitting(true);
    setStep2Error(null);
    try {
      const payload: Record<string, unknown> = {
        status: 'abgeschlossen',
        fertigstellungsdatum,
      };
      if (arbeitszeitStunden.trim()) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, payload);
      await fetchAll();
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren des Auftrags.');
    } finally {
      setStep2Submitting(false);
    }
  };

  // Step 3 submit — create Rechnung linked to the Auftrag
  const handleStep3Submit = async () => {
    if (!selectedAuftrag) return;
    if (createdRechnungId) {
      // Already created — skip to summary
      setStep(4);
      return;
    }
    if (!rechnungsnummer.trim()) {
      setStep3Error('Bitte gib eine Rechnungsnummer ein.');
      return;
    }
    if (!betragNetto.trim() || isNaN(parseFloat(betragNetto))) {
      setStep3Error('Bitte gib einen gültigen Nettobetrag ein.');
      return;
    }
    setStep3Submitting(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        rechnungsnummer: rechnungsnummer.trim(),
        rechnungsdatum,
        betrag_netto: parseFloat(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      };
      if (betragBrutto.trim() && !isNaN(parseFloat(betragBrutto))) {
        payload.betrag_brutto = parseFloat(betragBrutto);
      }
      if (zahlungsartKey && zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      if (faelligkeitsdatum.trim()) {
        payload.faelligkeitsdatum = faelligkeitsdatum;
      }
      if (rechnungNotizen.trim()) {
        payload.notizen = rechnungNotizen.trim();
      }
      const result = await LivingAppsService.createRechnungenEntry(payload);
      setCreatedRechnungId(result.record_id);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setStep3Submitting(false);
    }
  };

  // Reset the wizard for a new flow
  const handleReset = () => {
    setSelectedAuftragId(null);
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
    setRechnungNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
    setStep(1);
  };

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Reparaturauftrag abschließen und Rechnung in einem Schritt anlegen"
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
      {/* ── Step 1: Auftrag wählen ── */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold text-base mb-1">Auftrag wählen</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Wähle einen offenen Auftrag aus, der abgeschlossen werden soll.
            </p>
            <EntitySelectStep
              items={eligibleAuftraege.map(a => {
                const kundeId = extractRecordId(a.fields.kunde);
                const fahrzeugId = extractRecordId(a.fields.fahrzeug);
                const kundeName = kundeId ? (kundenMap.get(kundeId) ?? '—') : '—';
                const fahrzeugName = fahrzeugId ? (fahrzeugeMap.get(fahrzeugId) ?? '—') : '—';
                const statusVal = a.fields.status;
                return {
                  id: a.record_id,
                  title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
                  subtitle: `${kundeName} · ${fahrzeugName}`,
                  status: statusVal ? { key: lookupKey(statusVal) ?? '', label: statusVal.label ?? lookupKey(statusVal) ?? '' } : undefined,
                  stats: [
                    { label: 'Eingang', value: formatDate(a.fields.eingangsdatum) },
                    ...(a.fields.arbeitsbeschreibung ? [{ label: 'Arbeit', value: a.fields.arbeitsbeschreibung.slice(0, 40) + (a.fields.arbeitsbeschreibung.length > 40 ? '…' : '') }] : []),
                  ],
                  icon: <IconTool size={20} className="text-primary" />,
                };
              })}
              onSelect={handleSelectAuftrag}
              searchPlaceholder="Auftragsnummer oder Kunde suchen…"
              emptyIcon={<IconTool size={32} />}
              emptyText="Keine offenen Aufträge gefunden."
            />
          </div>
        </div>
      )}

      {/* ── Step 2: Auftrag abschließen ── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-4">
            {/* Auftrag Info Card */}
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <IconTool size={20} className="text-primary" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold text-sm truncate">
                      {selectedAuftrag.fields.auftragsnummer ?? `Auftrag ${selectedAuftrag.record_id.slice(-6)}`}
                    </span>
                    <StatusBadge
                      statusKey={lookupKey(selectedAuftrag.fields.status)}
                      label={selectedAuftrag.fields.status?.label}
                    />
                  </div>
                  <div className="flex gap-4 mt-1 text-xs text-muted-foreground flex-wrap">
                    <span className="flex items-center gap-1"><IconUser size={12} />{selectedAuftrag.kundeName}</span>
                    <span className="flex items-center gap-1"><IconCar size={12} />{selectedAuftrag.fahrzeugName}</span>
                  </div>
                  {selectedAuftrag.fields.arbeitsbeschreibung && (
                    <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
                  )}
                </div>
              </div>
            </div>

            {/* Abschluss-Formular */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <h2 className="font-semibold text-base">Auftrag abschließen</h2>

              <div className="space-y-1">
                <label className="text-sm font-medium">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitszeit (Stunden) <span className="text-muted-foreground font-normal">— optional</span></label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  placeholder="z. B. 3.5"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Ersatzteile <span className="text-muted-foreground font-normal">— optional</span></label>
                <textarea
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[80px] resize-y"
                  placeholder="Verwendete Ersatzteile auflisten…"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Interne Notizen <span className="text-muted-foreground font-normal">— optional</span></label>
                <textarea
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[80px] resize-y"
                  placeholder="Interne Hinweise…"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                />
              </div>

              {step2Error && (
                <div className="flex items-center gap-2 rounded-lg bg-destructive/10 text-destructive px-3 py-2 text-sm">
                  <IconAlertCircle size={16} className="shrink-0" />
                  {step2Error}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={() => setStep(1)} className="flex-1">
                  Zurück
                </Button>
                <Button
                  onClick={handleStep2Submit}
                  disabled={step2Submitting || !fertigstellungsdatum}
                  className="flex-1"
                >
                  {step2Submitting ? 'Wird gespeichert…' : 'Auftrag abschließen'}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht einen ausgewählten Auftrag aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Rechnung erstellen ── */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-4">
            {/* Auftrag Info */}
            <div className="rounded-2xl border bg-card p-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-green-100 flex items-center justify-center shrink-0">
                  <IconCheck size={18} className="text-green-700" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {selectedAuftrag.fields.auftragsnummer ?? `Auftrag ${selectedAuftrag.record_id.slice(-6)}`} wurde abgeschlossen
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {selectedAuftrag.kundeName} · {selectedAuftrag.fahrzeugName}
                  </p>
                </div>
                <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
              </div>
            </div>

            {/* Rechnungs-Formular */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <IconFileInvoice size={18} className="text-primary" />
                Rechnung erstellen
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Rechnungsnummer <span className="text-destructive">*</span></label>
                  <Input
                    placeholder="z. B. RE-2026-001"
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Rechnungsdatum <span className="text-destructive">*</span></label>
                  <Input
                    type="date"
                    value={rechnungsdatum}
                    onChange={e => setRechnungsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Betrag netto (€) <span className="text-destructive">*</span></label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={betragNetto}
                    onChange={e => setBetragNetto(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Betrag brutto (€) <span className="text-muted-foreground font-normal">— optional</span></label>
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Zahlungsstatus <span className="text-destructive">*</span></label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger>
                      <SelectValue placeholder="Zahlungsstatus wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Zahlungsart <span className="text-muted-foreground font-normal">— optional</span></label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger>
                      <SelectValue placeholder="Zahlungsart wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Fälligkeitsdatum <span className="text-muted-foreground font-normal">— optional</span></label>
                <Input
                  type="date"
                  value={faelligkeitsdatum}
                  onChange={e => setFaelligkeitsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Notizen <span className="text-muted-foreground font-normal">— optional</span></label>
                <textarea
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring min-h-[80px] resize-y"
                  placeholder="Hinweise zur Rechnung…"
                  value={rechnungNotizen}
                  onChange={e => setRechnungNotizen(e.target.value)}
                />
              </div>

              {step3Error && (
                <div className="flex items-center gap-2 rounded-lg bg-destructive/10 text-destructive px-3 py-2 text-sm">
                  <IconAlertCircle size={16} className="shrink-0" />
                  {step3Error}
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <Button variant="outline" onClick={() => setStep(2)} className="flex-1">
                  Zurück
                </Button>
                <Button
                  onClick={handleStep3Submit}
                  disabled={step3Submitting || !rechnungsnummer.trim() || !betragNetto.trim()}
                  className="flex-1"
                >
                  {step3Submitting ? 'Rechnung wird erstellt…' : 'Rechnung erstellen'}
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

      {/* ── Step 4: Zusammenfassung ── */}
      {step === 4 && (
        selectedAuftrag && createdRechnungId ? (
          <div className="space-y-4">
            {/* Success Banner */}
            <div className="rounded-2xl border border-green-200 bg-green-50 p-5 flex items-start gap-4">
              <div className="w-11 h-11 rounded-xl bg-green-100 flex items-center justify-center shrink-0">
                <IconCheck size={22} className="text-green-700" />
              </div>
              <div>
                <h2 className="font-semibold text-base text-green-900">Auftrag abgeschlossen und Rechnung erstellt</h2>
                <p className="text-sm text-green-700 mt-0.5">
                  Der Auftrag wurde erfolgreich abgeschlossen und die Rechnung angelegt.
                </p>
              </div>
            </div>

            {/* Auftrag Summary */}
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <IconTool size={16} className="text-muted-foreground" />
                <h3 className="font-medium text-sm">Abgeschlossener Auftrag</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Auftragsnummer</span>
                  <p className="font-medium">{selectedAuftrag.fields.auftragsnummer ?? '—'}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Status</span>
                  <p className="mt-0.5">
                    <StatusBadge statusKey="abgeschlossen" label="Abgeschlossen" />
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Kunde</span>
                  <p className="font-medium">{selectedAuftrag.kundeName}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Fahrzeug</span>
                  <p className="font-medium">{selectedAuftrag.fahrzeugName}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Fertigstellungsdatum</span>
                  <p className="font-medium">{formatDate(fertigstellungsdatum)}</p>
                </div>
                {arbeitszeitStunden && (
                  <div>
                    <span className="text-muted-foreground">Arbeitszeit</span>
                    <p className="font-medium">{arbeitszeitStunden} Std.</p>
                  </div>
                )}
              </div>
            </div>

            {/* Rechnung Summary */}
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2">
                <IconFileInvoice size={16} className="text-muted-foreground" />
                <h3 className="font-medium text-sm">Erstellte Rechnung</h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <span className="text-muted-foreground">Rechnungsnummer</span>
                  <p className="font-medium">{rechnungsnummer}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Zahlungsstatus</span>
                  <p className="mt-0.5">
                    <StatusBadge
                      statusKey={zahlungsstatusKey}
                      label={ZAHLUNGSSTATUS_OPTIONS.find(o => o.key === zahlungsstatusKey)?.label ?? zahlungsstatusKey}
                    />
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Rechnungsdatum</span>
                  <p className="font-medium">{formatDate(rechnungsdatum)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Betrag netto</span>
                  <p className="font-semibold text-base">{formatCurrency(parseFloat(betragNetto))}</p>
                </div>
                {betragBrutto && (
                  <div>
                    <span className="text-muted-foreground">Betrag brutto</span>
                    <p className="font-medium">{formatCurrency(parseFloat(betragBrutto))}</p>
                  </div>
                )}
                {faelligkeitsdatum && (
                  <div>
                    <span className="text-muted-foreground">Fällig am</span>
                    <p className="font-medium">{formatDate(faelligkeitsdatum)}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <Button onClick={handleReset} variant="outline" className="flex-1">
                Weiteren Auftrag abschließen
              </Button>
              <a href="#/" className="flex-1">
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
