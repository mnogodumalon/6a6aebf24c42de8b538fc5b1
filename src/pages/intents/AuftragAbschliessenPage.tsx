/**
 * Auftrag abschließen & Rechnung erstellen — 3-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (nur offen|in_bearbeitung|warten_auf_teile) →
 *        2) Auftrag abschließen (fertigstellungsdatum, status→abgeschlossen, interne_notizen) →
 *        3) Rechnung erstellen (rechnungsnummer, rechnungsdatum, betrag_netto, etc.).
 * Reads: auftraege, kunden, fahrzeuge.
 * Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import {
  IconClipboardCheck,
  IconFileInvoice,
  IconUser,
  IconCar,
  IconCheck,
  IconAlertCircle,
} from '@tabler/icons-react';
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
import { useDashboardData } from '@/hooks/useDashboardData';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const TODAY = format(new Date(), 'yyyy-MM-dd');

const AUFTRAG_STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNG_ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNG_ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const ELIGIBLE_STATUS_KEYS = new Set(['offen', 'in_bearbeitung', 'warten_auf_teile']);

export default function AuftragAbschliessenPage() {
  const { auftraege, kunden, fahrzeuge, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — selection
  const [selectedAuftrag, setSelectedAuftrag] = useState<EnrichedAuftraege | null>(null);

  // Step 2 — update fields
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [abschlussStatus, setAbschlussStatus] = useState('abgeschlossen');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 — rechnung fields
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState('offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [notizen, setNotizen] = useState('');
  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');

  // Build maps for lookup
  const kundenMap = useMemo(() => {
    const m = new Map<string, string>();
    kunden.forEach(k => {
      m.set(k.record_id, [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || k.record_id);
    });
    return m;
  }, [kunden]);

  const fahrzeugeMap = useMemo(() => {
    const m = new Map<string, string>();
    fahrzeuge.forEach(f => {
      m.set(f.record_id, [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' ') || f.record_id);
    });
    return m;
  }, [fahrzeuge]);

  const eligibleAuftraege = useMemo(() => {
    return (auftraege as EnrichedAuftraege[]).filter(a =>
      ELIGIBLE_STATUS_KEYS.has(a.fields.status?.key ?? '')
    );
  }, [auftraege]);

  const resolveKundeName = (a: EnrichedAuftraege) => {
    if (!a.fields.kunde) return '';
    const id = extractRecordId(a.fields.kunde);
    return id ? (kundenMap.get(id) ?? '') : '';
  };

  const resolveFahrzeugLabel = (a: EnrichedAuftraege) => {
    if (!a.fields.fahrzeug) return '';
    const id = extractRecordId(a.fields.fahrzeug);
    return id ? (fahrzeugeMap.get(id) ?? '') : '';
  };

  const handleSelectAuftrag = (id: string) => {
    const found = eligibleAuftraege.find(a => a.record_id === id);
    if (found) {
      setSelectedAuftrag(found);
      setInterneNotizen(found.fields.interne_notizen ?? '');
      setStep(2);
    }
  };

  const handleAbschliessen = async () => {
    if (!selectedAuftrag) return;
    setStep2Saving(true);
    setStep2Error(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, {
        fertigstellungsdatum,
        status: abschlussStatus,
        interne_notizen: interneNotizen || undefined,
      });
      await fetchAll();
      setStep(3);
    } catch (e: unknown) {
      setStep2Error(e instanceof Error ? e.message : 'Unbekannter Fehler');
    } finally {
      setStep2Saving(false);
    }
  };

  const handleRechnungErstellen = async () => {
    if (!selectedAuftrag || createdRechnungId) return;
    if (!rechnungsnummer || !rechnungsdatum || !betragNetto) return;

    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Record<string, unknown> = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: parseFloat(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      };
      if (betragBrutto) payload.betrag_brutto = parseFloat(betragBrutto);
      if (zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
      if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
      if (notizen) payload.notizen = notizen;

      const result = await LivingAppsService.createRechnungenEntry(payload);
      setCreatedRechnungId(result.record_id);
      setCreatedRechnungsnummer(rechnungsnummer);
      await fetchAll();
    } catch (e: unknown) {
      setStep3Error(e instanceof Error ? e.message : 'Unbekannter Fehler');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedAuftrag(null);
    setFertigstellungsdatum(TODAY);
    setAbschlussStatus('abgeschlossen');
    setInterneNotizen('');
    setStep2Error(null);
    setRechnungsnummer('');
    setRechnungsdatum(TODAY);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey('offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setNotizen('');
    setStep3Error(null);
    setCreatedRechnungId(null);
    setCreatedRechnungsnummer('');
  };

  // Context header shown in steps 2 and 3
  const contextHeader = selectedAuftrag ? (
    <div className="flex items-center gap-3 px-4 py-2 bg-secondary rounded-xl text-sm mb-2 min-w-0">
      <IconClipboardCheck size={16} className="text-primary shrink-0" />
      <span className="font-medium truncate">{selectedAuftrag.fields.auftragsnummer ?? '—'}</span>
      {resolveKundeName(selectedAuftrag) && (
        <span className="text-muted-foreground truncate">· {resolveKundeName(selectedAuftrag)}</span>
      )}
    </div>
  ) : null;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={[
        { label: 'Auftrag' },
        { label: 'Abschließen' },
        { label: 'Rechnung' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ────── Step 1: Auftrag wählen ────── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? a.record_id,
            subtitle: [resolveKundeName(a), resolveFahrzeugLabel(a)].filter(Boolean).join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              ...(a.fields.arbeitszeit_stunden != null
                ? [{ label: 'Stunden', value: String(a.fields.arbeitszeit_stunden) }]
                : []),
            ],
            icon: <IconClipboardCheck size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftragsnummer oder Beschreibung suchen …"
          emptyText="Keine offenen Aufträge vorhanden"
          emptyIcon={<IconClipboardCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* ────── Step 2: Auftrag abschließen ────── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-5">
            {contextHeader}

            {/* Detail-Karte */}
            <div className="rounded-2xl border bg-card overflow-hidden">
              <div className="p-4 border-b bg-secondary/30">
                <div className="flex items-center gap-2 min-w-0">
                  <IconClipboardCheck size={18} className="text-primary shrink-0" />
                  <span className="font-semibold truncate">{selectedAuftrag.fields.auftragsnummer ?? '—'}</span>
                  {selectedAuftrag.fields.status && (
                    <StatusBadge
                      statusKey={selectedAuftrag.fields.status.key}
                      label={selectedAuftrag.fields.status.label}
                    />
                  )}
                </div>
              </div>
              <div className="p-4 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                {resolveKundeName(selectedAuftrag) && (
                  <div className="flex items-start gap-2 min-w-0">
                    <IconUser size={15} className="text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-muted-foreground text-xs">Kunde</p>
                      <p className="font-medium truncate">{resolveKundeName(selectedAuftrag)}</p>
                    </div>
                  </div>
                )}
                {resolveFahrzeugLabel(selectedAuftrag) && (
                  <div className="flex items-start gap-2 min-w-0">
                    <IconCar size={15} className="text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <p className="text-muted-foreground text-xs">Fahrzeug</p>
                      <p className="font-medium truncate">{resolveFahrzeugLabel(selectedAuftrag)}</p>
                    </div>
                  </div>
                )}
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <div className="min-w-0">
                    <p className="text-muted-foreground text-xs">Arbeitszeit</p>
                    <p className="font-medium">{selectedAuftrag.fields.arbeitszeit_stunden} Std.</p>
                  </div>
                )}
                {selectedAuftrag.fields.arbeitsbeschreibung && (
                  <div className="sm:col-span-2 min-w-0">
                    <p className="text-muted-foreground text-xs mb-1">Arbeitsbeschreibung</p>
                    <p className="text-sm line-clamp-2">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
                  </div>
                )}
                {selectedAuftrag.fields.ersatzteile && (
                  <div className="sm:col-span-2 min-w-0">
                    <p className="text-muted-foreground text-xs mb-1">Ersatzteile</p>
                    <p className="text-sm line-clamp-2">{selectedAuftrag.fields.ersatzteile}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Mini-Formular */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <h3 className="font-semibold text-sm">Auftrag abschließen</h3>

              <div className="space-y-2">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="abschlussStatus">Status</Label>
                <Select value={abschlussStatus} onValueChange={setAbschlussStatus}>
                  <SelectTrigger id="abschlussStatus">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {AUFTRAG_STATUS_OPTIONS.map(o => (
                      <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="interneNotizen">Interne Notizen (optional)</Label>
                <Textarea
                  id="interneNotizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Zusätzliche Hinweise …"
                  rows={3}
                />
              </div>

              {step2Error && (
                <div className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 rounded-lg p-3">
                  <IconAlertCircle size={16} className="shrink-0" />
                  <span>{step2Error}</span>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <Button
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="flex-1"
                >
                  Zurück
                </Button>
                <Button
                  onClick={handleAbschliessen}
                  disabled={step2Saving || !fertigstellungsdatum || !abschlussStatus}
                  className="flex-1"
                >
                  {step2Saving ? 'Wird gespeichert …' : 'Auftrag abschließen'}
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

      {/* ────── Step 3: Rechnung erstellen ────── */}
      {step === 3 && (
        selectedAuftrag ? (
          createdRechnungId ? (
            /* Erfolgs-Ansicht */
            <div className="space-y-5">
              <div className="rounded-2xl border bg-card p-6 text-center space-y-3">
                <div className="flex justify-center">
                  <div className="rounded-full bg-primary/10 p-3">
                    <IconCheck size={32} className="text-primary" />
                  </div>
                </div>
                <h3 className="font-semibold text-lg">Rechnung erstellt!</h3>
                <p className="text-muted-foreground text-sm">
                  Rechnung <span className="font-medium text-foreground">{createdRechnungsnummer}</span> wurde
                  erfolgreich angelegt und mit dem Auftrag{' '}
                  <span className="font-medium text-foreground">{selectedAuftrag.fields.auftragsnummer ?? '—'}</span>{' '}
                  verknüpft.
                </p>
                {betragNetto && (
                  <p className="text-2xl font-bold text-primary">
                    {parseFloat(betragNetto).toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}
                    <span className="text-sm font-normal text-muted-foreground ml-1">Netto</span>
                  </p>
                )}
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button variant="outline" onClick={handleReset} className="flex-1">
                  Neuen Auftrag abschließen
                </Button>
                <a href="#/" className="flex-1">
                  <Button className="w-full">Zurück zum Dashboard</Button>
                </a>
              </div>
            </div>
          ) : (
            /* Rechnungs-Formular */
            <div className="space-y-5">
              {contextHeader}

              {/* Netto-Hinweis aus Auftrag */}
              {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                <div className="rounded-xl bg-secondary p-3 text-sm flex items-center gap-2">
                  <IconFileInvoice size={15} className="text-primary shrink-0" />
                  <span className="text-muted-foreground">
                    Auftrag hatte <strong>{selectedAuftrag.fields.arbeitszeit_stunden} Std.</strong> — bitte Betrag manuell berechnen.
                  </span>
                </div>
              )}

              <div className="rounded-2xl border bg-card p-4 space-y-4">
                <h3 className="font-semibold text-sm">Rechnungsdaten</h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="rechnungsnummer">
                      Rechnungsnummer <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="rechnungsnummer"
                      value={rechnungsnummer}
                      onChange={e => setRechnungsnummer(e.target.value)}
                      placeholder="RE-2026-001"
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
                      onChange={e => setRechnungsdatum(e.target.value)}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="betragNetto">
                      Betrag Netto (€) <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="betragNetto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="betragBrutto">Betrag Brutto (€)</Label>
                    <Input
                      id="betragBrutto"
                      type="number"
                      min="0"
                      step="0.01"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="zahlungsstatus">
                      Zahlungsstatus <span className="text-destructive">*</span>
                    </Label>
                    <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                      <SelectTrigger id="zahlungsstatus">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {RECHNUNG_ZAHLUNGSSTATUS_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="zahlungsart">Zahlungsart</Label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger id="zahlungsart">
                        <SelectValue placeholder="Keine Angabe" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Keine Angabe</SelectItem>
                        {RECHNUNG_ZAHLUNGSART_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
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
                      onChange={e => setFaelligkeitsdatum(e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="notizen">Notizen (optional)</Label>
                  <Textarea
                    id="notizen"
                    value={notizen}
                    onChange={e => setNotizen(e.target.value)}
                    placeholder="Hinweise zur Rechnung …"
                    rows={3}
                  />
                </div>

                {step3Error && (
                  <div className="flex items-center gap-2 text-destructive text-sm bg-destructive/10 rounded-lg p-3">
                    <IconAlertCircle size={16} className="shrink-0" />
                    <span>{step3Error}</span>
                  </div>
                )}

                <div className="flex gap-3 pt-1">
                  <Button
                    variant="outline"
                    onClick={() => setStep(2)}
                    className="flex-1"
                  >
                    Zurück
                  </Button>
                  <Button
                    onClick={handleRechnungErstellen}
                    disabled={
                      step3Saving ||
                      !rechnungsnummer ||
                      !rechnungsdatum ||
                      !betragNetto ||
                      !!createdRechnungId
                    }
                    className="flex-1"
                  >
                    <IconFileInvoice size={16} className="mr-2" />
                    {step3Saving ? 'Wird erstellt …' : 'Rechnung erstellen'}
                  </Button>
                </div>
              </div>
            </div>
          )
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
