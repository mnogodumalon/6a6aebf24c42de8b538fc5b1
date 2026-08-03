/**
 * Auftrag abschließen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Auftrag abschließen (Details aktualisieren) → 3) Rechnung anlegen oder aktualisieren.
 * Reads: auftraege, rechnungen, kunden. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry, updateRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Auftraege, Rechnungen } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IconClipboardCheck, IconFileInvoice, IconCheck, IconAlertCircle } from '@tabler/icons-react';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

export default function AuftragAbschliessenPage() {
  const { auftraege, rechnungen, kundenMap, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedAuftrag, setSelectedAuftrag] = useState<Auftraege | null>(null);

  // Step 2 fields
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [step2Saving, setStep2Saving] = useState(false);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  // Step 3 fields — new invoice
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');

  // Step 3 — existing invoice update fields
  const [updateZahlungsstatusKey, setUpdateZahlungsstatusKey] = useState('');
  const [updateZahlungsartKey, setUpdateZahlungsartKey] = useState('none');
  const [updateNotizen, setUpdateNotizen] = useState('');

  const [step3Saving, setStep3Saving] = useState(false);
  const [step3Error, setStep3Error] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [createdRechnungsnummer, setCreatedRechnungsnummer] = useState('');

  const eligibleAuftraege = auftraege.filter(a => {
    const key = a.fields.status?.key ?? '';
    return ['offen', 'in_bearbeitung', 'warten_auf_teile'].includes(key);
  });

  const existingRechnung: Rechnungen | undefined = selectedAuftrag
    ? rechnungen.find(r => extractRecordId(r.fields.auftrag) === selectedAuftrag.record_id)
    : undefined;

  const handleSelectAuftrag = useCallback((id: string) => {
    const found = auftraege.find(a => a.record_id === id) ?? null;
    if (!found) return;
    setSelectedAuftrag(found);
    setFertigstellungsdatum(found.fields.fertigstellungsdatum ?? '');
    setArbeitsbeschreibung(found.fields.arbeitsbeschreibung ?? '');
    setErsatzteile(found.fields.ersatzteile ?? '');
    setArbeitszeitStunden(found.fields.arbeitszeit_stunden != null ? String(found.fields.arbeitszeit_stunden) : '');
    setInterneNotizen(found.fields.interne_notizen ?? '');
    setStep(2);
  }, [auftraege]);

  const handleStep2Submit = async () => {
    if (!selectedAuftrag) return;
    if (!arbeitsbeschreibung.trim()) {
      setStep2Error('Bitte gib eine Arbeitsbeschreibung ein.');
      return;
    }
    setStep2Saving(true);
    setStep2Error(null);
    try {
      const payload: Parameters<typeof LivingAppsService.updateAuftraegeEntry>[1] = {
        status: 'abgeschlossen',
        arbeitsbeschreibung,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (arbeitszeitStunden !== '') payload.arbeitszeit_stunden = Number(arbeitszeitStunden);
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, payload);
      await fetchAll();
      // Pre-fill update fields if an existing invoice is found
      const foundRechnung = rechnungen.find(r => extractRecordId(r.fields.auftrag) === selectedAuftrag.record_id);
      if (foundRechnung) {
        setUpdateZahlungsstatusKey(foundRechnung.fields.zahlungsstatus?.key ?? ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
        setUpdateZahlungsartKey(foundRechnung.fields.zahlungsart?.key ?? 'none');
        setUpdateNotizen(foundRechnung.fields.notizen ?? '');
      }
      setStep(3);
    } catch (err) {
      setStep2Error(err instanceof Error ? err.message : 'Fehler beim Speichern des Auftrags.');
    } finally {
      setStep2Saving(false);
    }
  };

  const handleStep3CreateRechnung = async () => {
    if (!selectedAuftrag) return;
    if (!rechnungsnummer.trim()) {
      setStep3Error('Bitte gib eine Rechnungsnummer ein.');
      return;
    }
    if (!rechnungsdatum) {
      setStep3Error('Bitte wähle ein Rechnungsdatum.');
      return;
    }
    if (betragNetto === '') {
      setStep3Error('Bitte gib den Nettobetrag ein.');
      return;
    }
    if (!zahlungsstatusKey) {
      setStep3Error('Bitte wähle einen Zahlungsstatus.');
      return;
    }
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: Number(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      };
      if (betragBrutto !== '') payload.betrag_brutto = Number(betragBrutto);
      if (zahlungsartKey && zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
      if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
      if (rechnungNotizen.trim()) payload.notizen = rechnungNotizen;
      const created = await LivingAppsService.createRechnungenEntry(payload);
      setCreatedRechnungsnummer(rechnungsnummer);
      await fetchAll();
      setDone(true);
      // suppress unused variable warning — record_id is available on created
      void created.record_id;
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Anlegen der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleStep3UpdateRechnung = async () => {
    if (!existingRechnung) return;
    if (!updateZahlungsstatusKey) {
      setStep3Error('Bitte wähle einen Zahlungsstatus.');
      return;
    }
    setStep3Saving(true);
    setStep3Error(null);
    try {
      const payload: Parameters<typeof LivingAppsService.updateRechnungenEntry>[1] = {
        zahlungsstatus: updateZahlungsstatusKey,
      };
      if (updateZahlungsartKey && updateZahlungsartKey !== 'none') payload.zahlungsart = updateZahlungsartKey;
      if (updateNotizen.trim()) payload.notizen = updateNotizen;
      await LivingAppsService.updateRechnungenEntry(existingRechnung.record_id, payload);
      setCreatedRechnungsnummer(existingRechnung.fields.rechnungsnummer ?? '');
      await fetchAll();
      setDone(true);
    } catch (err) {
      setStep3Error(err instanceof Error ? err.message : 'Fehler beim Aktualisieren der Rechnung.');
    } finally {
      setStep3Saving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedAuftrag(null);
    setFertigstellungsdatum('');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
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
    setUpdateZahlungsstatusKey('');
    setUpdateZahlungsartKey('none');
    setUpdateNotizen('');
    setStep3Error(null);
    setDone(false);
    setCreatedRechnungsnummer('');
  };

  const nettoVal = betragNetto !== '' ? Number(betragNetto) : null;
  const bruttoVal = betragBrutto !== '' ? Number(betragBrutto) : null;
  const mwstBetrag = nettoVal !== null && bruttoVal !== null && bruttoVal > nettoVal
    ? bruttoVal - nettoVal
    : null;
  const mwstProzent = nettoVal !== null && mwstBetrag !== null && nettoVal > 0
    ? ((mwstBetrag / nettoVal) * 100).toFixed(1)
    : null;

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung anlegen"
      steps={[{ label: 'Auftrag wählen' }, { label: 'Abschließen' }, { label: 'Rechnung' }]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Auftrag wählen ── */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => {
            const kundeId = extractRecordId(a.fields.kunde);
            const kunde = kundeId ? kundenMap.get(kundeId) : undefined;
            const kundeName = kunde
              ? [kunde.fields.vorname, kunde.fields.nachname].filter(Boolean).join(' ')
              : '–';
            return {
              id: a.record_id,
              title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
              subtitle: kundeName + (a.fields.eingangsdatum ? ` · Eingang: ${a.fields.eingangsdatum}` : ''),
              status: a.fields.status
                ? { key: a.fields.status.key, label: a.fields.status.label }
                : undefined,
              stats: [
                ...(a.fields.arbeitszeit_stunden != null
                  ? [{ label: 'Std.', value: String(a.fields.arbeitszeit_stunden) }]
                  : []),
                ...(a.fields.fertigstellungsdatum
                  ? [{ label: 'Fertig bis', value: a.fields.fertigstellungsdatum }]
                  : []),
              ],
              icon: <IconClipboardCheck size={20} className="text-primary" />,
            };
          })}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Aufträge durchsuchen …"
          emptyText="Keine offenen Aufträge gefunden."
          emptyIcon={<IconClipboardCheck size={32} className="text-muted-foreground" />}
        />
      )}

      {/* ── Step 2: Auftrag abschließen ── */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Zusammenfassung */}
            <div className="rounded-2xl border bg-card p-4 space-y-3 overflow-hidden">
              <div className="flex items-center gap-3">
                <IconClipboardCheck size={22} className="text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="font-semibold truncate">
                    {selectedAuftrag.fields.auftragsnummer ?? `Auftrag ${selectedAuftrag.record_id.slice(-6)}`}
                  </p>
                  {selectedAuftrag.fields.status && (
                    <StatusBadge
                      statusKey={selectedAuftrag.fields.status.key}
                      label={selectedAuftrag.fields.status.label}
                    />
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                {selectedAuftrag.fields.eingangsdatum && (
                  <span>Eingang: {selectedAuftrag.fields.eingangsdatum}</span>
                )}
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <span>Arbeitszeit: {selectedAuftrag.fields.arbeitszeit_stunden} Std.</span>
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {selectedAuftrag.fields.arbeitsbeschreibung}
                </p>
              )}
              {selectedAuftrag.fields.ersatzteile && (
                <p className="text-sm text-muted-foreground line-clamp-2">
                  <span className="font-medium">Ersatzteile: </span>{selectedAuftrag.fields.ersatzteile}
                </p>
              )}
            </div>

            {/* Status-Hinweis */}
            <div className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 flex items-center gap-3">
              <IconCheck size={18} className="text-primary shrink-0" />
              <p className="text-sm text-primary font-medium">
                Der Auftrag wird auf <strong>Abgeschlossen</strong> gesetzt.
              </p>
            </div>

            {/* Formularfelder */}
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  Arbeitsbeschreibung <span className="text-destructive">*</span>
                </label>
                <Textarea
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Durchgeführte Arbeiten beschreiben …"
                  rows={3}
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Ersatzteile</label>
                <Textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Verwendete Ersatzteile auflisten …"
                  rows={2}
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 2.5"
                  min={0}
                  step={0.5}
                  className="w-full"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">Interne Notizen</label>
                <Textarea
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Hinweise …"
                  rows={2}
                  className="w-full"
                />
              </div>
            </div>

            {step2Error && (
              <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 flex items-center gap-3">
                <IconAlertCircle size={18} className="text-destructive shrink-0" />
                <p className="text-sm text-destructive">{step2Error}</p>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button variant="outline" onClick={() => setStep(1)} className="w-full sm:w-auto">
                Zurück
              </Button>
              <Button
                onClick={handleStep2Submit}
                disabled={step2Saving}
                className="w-full sm:w-auto"
              >
                {step2Saving ? 'Wird gespeichert …' : 'Auftrag abschließen & weiter'}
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

      {/* ── Step 3: Rechnung ── */}
      {step === 3 && (
        selectedAuftrag ? (
          done ? (
            /* Bestätigung */
            <div className="space-y-6">
              <div className="rounded-2xl border bg-card p-6 text-center space-y-3">
                <div className="mx-auto w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                  <IconCheck size={28} className="text-primary" />
                </div>
                <h2 className="text-lg font-semibold">Erfolgreich abgeschlossen!</h2>
                <p className="text-sm text-muted-foreground">
                  Auftrag <strong>{selectedAuftrag.fields.auftragsnummer}</strong> wurde abgeschlossen
                  {createdRechnungsnummer && (
                    <> und Rechnung <strong>{createdRechnungsnummer}</strong> wurde gespeichert</>
                  )}.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <Button onClick={handleReset} variant="outline" className="w-full sm:w-auto">
                  Weiteren Auftrag abschließen
                </Button>
                <a href="#/" className="w-full sm:w-auto">
                  <Button className="w-full">Zurück zum Dashboard</Button>
                </a>
              </div>
            </div>
          ) : existingRechnung ? (
            /* Bestehende Rechnung aktualisieren */
            <div className="space-y-6">
              <div className="rounded-2xl border bg-card p-4 space-y-2 overflow-hidden">
                <div className="flex items-center gap-3">
                  <IconFileInvoice size={22} className="text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">
                      Rechnung {existingRechnung.fields.rechnungsnummer ?? existingRechnung.record_id.slice(-6)}
                    </p>
                    <p className="text-sm text-muted-foreground">Bereits vorhanden — Zahlungsstatus aktualisieren</p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm text-muted-foreground">
                  {existingRechnung.fields.rechnungsdatum && (
                    <span>Datum: {existingRechnung.fields.rechnungsdatum}</span>
                  )}
                  {existingRechnung.fields.betrag_netto != null && (
                    <span>Netto: {existingRechnung.fields.betrag_netto.toFixed(2)} €</span>
                  )}
                  {existingRechnung.fields.betrag_brutto != null && (
                    <span>Brutto: {existingRechnung.fields.betrag_brutto.toFixed(2)} €</span>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </label>
                  <Select value={updateZahlungsstatusKey} onValueChange={setUpdateZahlungsstatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Zahlungsart</label>
                  <Select value={updateZahlungsartKey} onValueChange={setUpdateZahlungsartKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Zahlungsart wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Notizen</label>
                  <Textarea
                    value={updateNotizen}
                    onChange={e => setUpdateNotizen(e.target.value)}
                    placeholder="Zahlungshinweise …"
                    rows={2}
                    className="w-full"
                  />
                </div>
              </div>

              {step3Error && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 flex items-center gap-3">
                  <IconAlertCircle size={18} className="text-destructive shrink-0" />
                  <p className="text-sm text-destructive">{step3Error}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <Button variant="outline" onClick={() => setStep(2)} className="w-full sm:w-auto">
                  Zurück
                </Button>
                <Button
                  onClick={handleStep3UpdateRechnung}
                  disabled={step3Saving}
                  className="w-full sm:w-auto"
                >
                  {step3Saving ? 'Wird gespeichert …' : 'Rechnung aktualisieren'}
                </Button>
              </div>
            </div>
          ) : (
            /* Neue Rechnung anlegen */
            <div className="space-y-6">
              <div className="rounded-2xl border bg-card p-4 space-y-1 overflow-hidden">
                <div className="flex items-center gap-3">
                  <IconFileInvoice size={22} className="text-primary shrink-0" />
                  <div className="min-w-0">
                    <p className="font-semibold truncate">Neue Rechnung anlegen</p>
                    <p className="text-sm text-muted-foreground">
                      Für Auftrag {selectedAuftrag.fields.auftragsnummer}
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-1">
                    Rechnungsnummer <span className="text-destructive">*</span>
                  </label>
                  <Input
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                    placeholder="z. B. RE-2026-001"
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Rechnungsdatum <span className="text-destructive">*</span>
                  </label>
                  <Input
                    type="date"
                    value={rechnungsdatum}
                    onChange={e => setRechnungsdatum(e.target.value)}
                    className="w-full"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-medium mb-1">
                      Betrag Netto (€) <span className="text-destructive">*</span>
                    </label>
                    <Input
                      type="number"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                      min={0}
                      step={0.01}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Betrag Brutto (€)</label>
                    <Input
                      type="number"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                      min={0}
                      step={0.01}
                      className="w-full"
                    />
                  </div>
                </div>

                {/* MwSt-Indikator */}
                {mwstBetrag !== null && (
                  <div className="rounded-xl border bg-secondary/50 px-4 py-2 flex items-center gap-2 text-sm text-muted-foreground">
                    <IconCheck size={16} className="text-primary shrink-0" />
                    <span>
                      Mehrwertsteuer: <strong>{mwstBetrag.toFixed(2)} €</strong>
                      {mwstProzent && <> ({mwstProzent} %)</>}
                    </span>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-medium mb-1">
                    Zahlungsstatus <span className="text-destructive">*</span>
                  </label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Zahlungsart</label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Zahlungsart wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Fälligkeitsdatum</label>
                  <Input
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={e => setFaelligkeitsdatum(e.target.value)}
                    className="w-full"
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium mb-1">Notizen</label>
                  <Textarea
                    value={rechnungNotizen}
                    onChange={e => setRechnungNotizen(e.target.value)}
                    placeholder="Zahlungshinweise, Bankdaten …"
                    rows={2}
                    className="w-full"
                  />
                </div>
              </div>

              {step3Error && (
                <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 flex items-center gap-3">
                  <IconAlertCircle size={18} className="text-destructive shrink-0" />
                  <p className="text-sm text-destructive">{step3Error}</p>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3">
                <Button variant="outline" onClick={() => setStep(2)} className="w-full sm:w-auto">
                  Zurück
                </Button>
                <Button
                  onClick={handleStep3CreateRechnung}
                  disabled={step3Saving}
                  className="w-full sm:w-auto"
                >
                  {step3Saving ? 'Wird angelegt …' : 'Rechnung anlegen & fertigstellen'}
                </Button>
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
