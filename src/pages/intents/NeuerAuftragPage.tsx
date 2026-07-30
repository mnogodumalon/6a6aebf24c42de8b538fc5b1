/**
 * Neuer Auftrag — 4-Schritt-Wizard für Kfz-Werkstatt.
 * Steps: 1) Kunde wählen oder anlegen → 2) Fahrzeug wählen oder anlegen →
 *        3) Auftrag erfassen (inkl. Mitarbeiter-Auswahl) → 4) Bestätigung.
 * Reads: kunden, fahrzeuge, mitarbeiter (via useDashboardData).
 * Writes: kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry),
 *         auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState, useCallback } from 'react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, extractRecordId, createRecordUrl } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconCircleCheck,
  IconPlus,
  IconX,
} from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Auftrag' },
  { label: 'Bestätigung' },
];

const statusOptions = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const kraftstoffOptions = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function autoAuftragsnummer(): string {
  return `A-${Date.now().toString().slice(-6)}`;
}

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard step state
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showKundeForm, setShowKundeForm] = useState(false);
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeStrasse, setKundeStrasse] = useState('');
  const [kundeHausnummer, setKundeHausnummer] = useState('');
  const [kundePlz, setKundePlz] = useState('');
  const [kundeOrt, setKundeOrt] = useState('');
  const [kundeSubmitting, setKundeSubmitting] = useState(false);
  const [kundeError, setKundeError] = useState<string | null>(null);

  // Step 2 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showFahrzeugForm, setShowFahrzeugForm] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzFahrgestellnummer, setFzFahrgestellnummer] = useState('');
  const [fzKilometerstand, setFzKilometerstand] = useState('');
  const [fzKraftstoffart, setFzKraftstoffart] = useState('');
  const [fzSubmitting, setFzSubmitting] = useState(false);
  const [fzError, setFzError] = useState<string | null>(null);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState(autoAuftragsnummer);
  const [eingangsdatum, setEingangsdatum] = useState(today());
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatus, setAuftragStatus] = useState('');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [auftragSubmitting, setAuftragSubmitting] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);

  // Step 4 — Bestätigung
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState('');
  const [createdStatus, setCreatedStatus] = useState('');
  const [createdEingangsdatum, setCreatedEingangsdatum] = useState('');

  // Derived data
  const selectedKunde: Kunden | undefined = kunden.find(k => k.record_id === selectedKundeId);
  const selectedFahrzeug: Fahrzeuge | undefined = fahrzeuge.find(f => f.record_id === selectedFahrzeugId);

  const fahrzeugeForKunde: Fahrzeuge[] = fahrzeuge.filter(f => {
    const kundeId = extractRecordId(f.fields.kunde ?? null);
    return kundeId === selectedKundeId;
  });

  // Handlers
  const handleSelectKunde = useCallback((id: string) => {
    setSelectedKundeId(id);
    setSelectedFahrzeugId(null);
    setStep(2);
  }, []);

  const handleCreateKunde = useCallback(async () => {
    if (!kundeVorname.trim() || !kundeNachname.trim()) {
      setKundeError('Vor- und Nachname sind Pflichtfelder.');
      return;
    }
    setKundeSubmitting(true);
    setKundeError(null);
    try {
      const result = await LivingAppsService.createKundenEntry({
        vorname: kundeVorname.trim(),
        nachname: kundeNachname.trim(),
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
        strasse: kundeStrasse.trim() || undefined,
        hausnummer: kundeHausnummer.trim() || undefined,
        postleitzahl: kundePlz.trim() || undefined,
        ort: kundeOrt.trim() || undefined,
      });
      await fetchAll();
      setSelectedKundeId(result.record_id);
      setShowKundeForm(false);
      // Reset form
      setKundeVorname('');
      setKundeNachname('');
      setKundeTelefon('');
      setKundeEmail('');
      setKundeStrasse('');
      setKundeHausnummer('');
      setKundePlz('');
      setKundeOrt('');
      setSelectedFahrzeugId(null);
      setStep(2);
    } catch (err) {
      setKundeError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Kunden.');
    } finally {
      setKundeSubmitting(false);
    }
  }, [kundeVorname, kundeNachname, kundeTelefon, kundeEmail, kundeStrasse, kundeHausnummer, kundePlz, kundeOrt, fetchAll]);

  const handleSelectFahrzeug = useCallback((id: string) => {
    setSelectedFahrzeugId(id);
    setStep(3);
  }, []);

  const handleCreateFahrzeug = useCallback(async () => {
    if (!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim()) {
      setFzError('Kennzeichen, Marke und Modell sind Pflichtfelder.');
      return;
    }
    if (!selectedKundeId) return;
    setFzSubmitting(true);
    setFzError(null);
    try {
      const result = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: fzKennzeichen.trim(),
        marke: fzMarke.trim(),
        modell: fzModell.trim(),
        baujahr: fzBaujahr ? parseInt(fzBaujahr, 10) : undefined,
        fahrgestellnummer: fzFahrgestellnummer.trim() || undefined,
        kilometerstand: fzKilometerstand ? parseInt(fzKilometerstand, 10) : undefined,
        kraftstoffart: fzKraftstoffart || undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      });
      await fetchAll();
      setSelectedFahrzeugId(result.record_id);
      setShowFahrzeugForm(false);
      // Reset form
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      setFzBaujahr('');
      setFzFahrgestellnummer('');
      setFzKilometerstand('');
      setFzKraftstoffart('');
      setStep(3);
    } catch (err) {
      setFzError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Fahrzeugs.');
    } finally {
      setFzSubmitting(false);
    }
  }, [fzKennzeichen, fzMarke, fzModell, fzBaujahr, fzFahrgestellnummer, fzKilometerstand, fzKraftstoffart, selectedKundeId, fetchAll]);

  const toggleMitarbeiter = useCallback((id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleCreateAuftrag = useCallback(async () => {
    if (!auftragsnummer.trim() || !arbeitsbeschreibung.trim() || !eingangsdatum) {
      setAuftragError('Auftragsnummer, Eingangsdatum und Arbeitsbeschreibung sind Pflichtfelder.');
      return;
    }
    if (!selectedKundeId || !selectedFahrzeugId) return;
    setAuftragSubmitting(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      await LivingAppsService.createAuftraegeEntry({
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status: auftragStatus || undefined,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        ersatzteile: ersatzteile.trim() || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        // multipleapplookup field: send string[] of full record URLs
        mitarbeiter: mitarbeiterUrls.length > 0 ? (mitarbeiterUrls as unknown as string) : undefined,
      });

      setCreatedAuftragsnummer(auftragsnummer.trim());
      setCreatedStatus(auftragStatus ? (statusOptions.find(o => o.key === auftragStatus)?.label ?? auftragStatus) : '');
      setCreatedEingangsdatum(eingangsdatum);
      setStep(4);
    } catch (err) {
      setAuftragError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Auftrags.');
    } finally {
      setAuftragSubmitting(false);
    }
  }, [
    auftragsnummer, arbeitsbeschreibung, eingangsdatum, fertigstellungsdatum,
    auftragStatus, ersatzteile, arbeitszeitStunden, selectedKundeId,
    selectedFahrzeugId, selectedMitarbeiterIds,
  ]);

  const handleReset = useCallback(() => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setShowKundeForm(false);
    setShowFahrzeugForm(false);
    setAuftragsnummer(autoAuftragsnummer());
    setEingangsdatum(today());
    setFertigstellungsdatum('');
    setAuftragStatus('');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setCreatedAuftragsnummer('');
    setCreatedStatus('');
    setCreatedEingangsdatum('');
    setAuftragError(null);
  }, []);

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      subtitle="Kunde, Fahrzeug und Auftragsdetails in einem Ablauf erfassen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* STEP 1: Kunde */}
      {step === 1 && (
        <div className="space-y-4">
          <EntitySelectStep
            items={kunden.map((k: Kunden) => ({
              id: k.record_id,
              title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(Kein Name)',
              subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' | '),
              stats: k.fields.ort ? [{ label: 'Ort', value: k.fields.ort }] : [],
              icon: <IconUser size={20} className="text-primary" />,
            }))}
            onSelect={handleSelectKunde}
            searchPlaceholder="Kunden suchen..."
            emptyIcon={<IconUser size={32} />}
            emptyText="Noch kein Kunde gefunden. Lege jetzt einen an."
            createLabel="Neuen Kunden anlegen"
            onCreateNew={() => setShowKundeForm(v => !v)}
            createDialog={
              showKundeForm ? (
                <div className="rounded-2xl border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-sm">Neuen Kunden anlegen</h3>
                    <button
                      onClick={() => setShowKundeForm(false)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Formular schließen"
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="k-vorname">Vorname *</Label>
                      <Input
                        id="k-vorname"
                        value={kundeVorname}
                        onChange={e => setKundeVorname(e.target.value)}
                        placeholder="Max"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-nachname">Nachname *</Label>
                      <Input
                        id="k-nachname"
                        value={kundeNachname}
                        onChange={e => setKundeNachname(e.target.value)}
                        placeholder="Mustermann"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-telefon">Telefon</Label>
                      <Input
                        id="k-telefon"
                        value={kundeTelefon}
                        onChange={e => setKundeTelefon(e.target.value)}
                        placeholder="+49 170 1234567"
                        type="tel"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-email">E-Mail</Label>
                      <Input
                        id="k-email"
                        value={kundeEmail}
                        onChange={e => setKundeEmail(e.target.value)}
                        placeholder="max@beispiel.de"
                        type="email"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-strasse">Straße</Label>
                      <Input
                        id="k-strasse"
                        value={kundeStrasse}
                        onChange={e => setKundeStrasse(e.target.value)}
                        placeholder="Musterstraße"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-hausnummer">Hausnummer</Label>
                      <Input
                        id="k-hausnummer"
                        value={kundeHausnummer}
                        onChange={e => setKundeHausnummer(e.target.value)}
                        placeholder="12a"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-plz">Postleitzahl</Label>
                      <Input
                        id="k-plz"
                        value={kundePlz}
                        onChange={e => setKundePlz(e.target.value)}
                        placeholder="12345"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="k-ort">Ort</Label>
                      <Input
                        id="k-ort"
                        value={kundeOrt}
                        onChange={e => setKundeOrt(e.target.value)}
                        placeholder="Berlin"
                      />
                    </div>
                  </div>
                  {kundeError && (
                    <p className="text-sm text-destructive">{kundeError}</p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button
                      onClick={handleCreateKunde}
                      disabled={kundeSubmitting}
                      className="gap-1.5"
                    >
                      <IconPlus size={15} />
                      {kundeSubmitting ? 'Wird angelegt…' : 'Kunden anlegen & auswählen'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setShowKundeForm(false)}
                    >
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : null
            }
          />
        </div>
      )}

      {/* STEP 2: Fahrzeug */}
      {step === 2 && (
        <div className="space-y-4">
          {/* Selected customer context */}
          {selectedKunde && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-secondary text-sm">
              <IconUser size={15} className="text-muted-foreground shrink-0" />
              <span className="text-muted-foreground">Kunde:</span>
              <span className="font-medium truncate min-w-0">
                {selectedKunde.fields.vorname ?? ''} {selectedKunde.fields.nachname ?? ''}
              </span>
              <button
                onClick={() => { setSelectedKundeId(null); setStep(1); }}
                className="ml-auto text-xs text-muted-foreground underline underline-offset-2 shrink-0"
              >
                Ändern
              </button>
            </div>
          )}

          <EntitySelectStep
            items={fahrzeugeForKunde.map((f: Fahrzeuge) => ({
              id: f.record_id,
              title: `${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim() || '(Unbekannt)',
              subtitle: f.fields.kennzeichen ?? '',
              stats: [
                ...(f.fields.baujahr ? [{ label: 'Baujahr', value: String(f.fields.baujahr) }] : []),
                ...(f.fields.kilometerstand ? [{ label: 'km', value: f.fields.kilometerstand.toLocaleString('de-DE') }] : []),
              ],
              icon: <IconCar size={20} className="text-primary" />,
            }))}
            onSelect={handleSelectFahrzeug}
            searchPlaceholder="Fahrzeug suchen..."
            emptyIcon={<IconCar size={32} />}
            emptyText="Kein Fahrzeug für diesen Kunden gefunden. Lege jetzt eines an."
            createLabel="Neues Fahrzeug anlegen"
            onCreateNew={() => setShowFahrzeugForm(v => !v)}
            createDialog={
              showFahrzeugForm ? (
                <div className="rounded-2xl border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-sm">Neues Fahrzeug anlegen</h3>
                    <button
                      onClick={() => setShowFahrzeugForm(false)}
                      className="text-muted-foreground hover:text-foreground"
                      aria-label="Formular schließen"
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="fz-kennzeichen">Kennzeichen *</Label>
                      <Input
                        id="fz-kennzeichen"
                        value={fzKennzeichen}
                        onChange={e => setFzKennzeichen(e.target.value)}
                        placeholder="B-AB 1234"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-marke">Marke *</Label>
                      <Input
                        id="fz-marke"
                        value={fzMarke}
                        onChange={e => setFzMarke(e.target.value)}
                        placeholder="VW"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-modell">Modell *</Label>
                      <Input
                        id="fz-modell"
                        value={fzModell}
                        onChange={e => setFzModell(e.target.value)}
                        placeholder="Golf"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-baujahr">Baujahr</Label>
                      <Input
                        id="fz-baujahr"
                        value={fzBaujahr}
                        onChange={e => setFzBaujahr(e.target.value)}
                        placeholder="2018"
                        type="number"
                        min={1900}
                        max={new Date().getFullYear() + 1}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-km">Kilometerstand</Label>
                      <Input
                        id="fz-km"
                        value={fzKilometerstand}
                        onChange={e => setFzKilometerstand(e.target.value)}
                        placeholder="85000"
                        type="number"
                        min={0}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                      <Select value={fzKraftstoffart} onValueChange={setFzKraftstoffart}>
                        <SelectTrigger id="fz-kraftstoff">
                          <SelectValue placeholder="Bitte wählen…" />
                        </SelectTrigger>
                        <SelectContent>
                          {kraftstoffOptions.map(opt => (
                            <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="fz-fahrgestellnr">Fahrgestellnummer (optional)</Label>
                      <Input
                        id="fz-fahrgestellnr"
                        value={fzFahrgestellnummer}
                        onChange={e => setFzFahrgestellnummer(e.target.value)}
                        placeholder="WVW123456789"
                      />
                    </div>
                  </div>
                  {fzError && (
                    <p className="text-sm text-destructive">{fzError}</p>
                  )}
                  <div className="flex gap-2 pt-1">
                    <Button
                      onClick={handleCreateFahrzeug}
                      disabled={fzSubmitting}
                      className="gap-1.5"
                    >
                      <IconPlus size={15} />
                      {fzSubmitting ? 'Wird angelegt…' : 'Fahrzeug anlegen & auswählen'}
                    </Button>
                    <Button
                      variant="ghost"
                      onClick={() => setShowFahrzeugForm(false)}
                    >
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : null
            }
          />

          <div className="pt-2">
            <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
              ← Zurück zu Schritt 1
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3: Auftrag anlegen */}
      {step === 3 && (
        <div className="space-y-5">
          {/* Summary context bar */}
          {(selectedKunde || selectedFahrzeug) && (
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl bg-secondary text-sm">
              {selectedKunde && (
                <div className="flex items-center gap-1.5 min-w-0">
                  <IconUser size={14} className="text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground shrink-0">Kunde:</span>
                  <span className="font-medium truncate min-w-0">
                    {selectedKunde.fields.vorname ?? ''} {selectedKunde.fields.nachname ?? ''}
                  </span>
                </div>
              )}
              {selectedKunde && selectedFahrzeug && (
                <span className="text-muted-foreground">|</span>
              )}
              {selectedFahrzeug && (
                <div className="flex items-center gap-1.5 min-w-0">
                  <IconCar size={14} className="text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground shrink-0">Fahrzeug:</span>
                  <span className="font-medium truncate min-w-0">
                    {selectedFahrzeug.fields.kennzeichen ?? ''} — {selectedFahrzeug.fields.marke ?? ''} {selectedFahrzeug.fields.modell ?? ''}
                  </span>
                </div>
              )}
            </div>
          )}

          <Card className="overflow-hidden">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary" />
                Auftragsdetails
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="auf-nr">Auftragsnummer *</Label>
                  <Input
                    id="auf-nr"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="A-123456"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auf-status">Status</Label>
                  <Select value={auftragStatus} onValueChange={setAuftragStatus}>
                    <SelectTrigger id="auf-status">
                      <SelectValue placeholder="Bitte wählen…" />
                    </SelectTrigger>
                    <SelectContent>
                      {statusOptions.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auf-eingang">Eingangsdatum *</Label>
                  <Input
                    id="auf-eingang"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auf-fertig">Fertigstellungsdatum (geplant)</Label>
                  <Input
                    id="auf-fertig"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auf-std">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="auf-std"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="auf-beschreibung">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="auf-beschreibung"
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Ölwechsel, Bremsbeläge vorne ersetzen…"
                  rows={3}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="auf-ersatzteile">Ersatzteile</Label>
                <Textarea
                  id="auf-ersatzteile"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Ölfilter, Motoröl 5L, Bremsbeläge-Set vorne…"
                  rows={2}
                />
              </div>
            </CardContent>
          </Card>

          {/* Mitarbeiter-Auswahl */}
          {mitarbeiter.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader>
                <CardTitle className="text-base">Mitarbeiter zuweisen</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mitarbeiter.map((m: Mitarbeiter) => {
                    const isSelected = selectedMitarbeiterIds.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                          isSelected
                            ? 'border-primary bg-primary/5 text-primary'
                            : 'border-border bg-card hover:bg-accent'
                        }`}
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 ${
                          isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                        }`}>
                          {(m.fields.vorname ?? '?').charAt(0).toUpperCase()}
                          {(m.fields.nachname ?? '').charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">
                            {m.fields.vorname ?? ''} {m.fields.nachname ?? ''}
                          </p>
                          {m.fields.position && (
                            <p className="text-xs text-muted-foreground truncate">
                              {typeof m.fields.position === 'object' ? m.fields.position.label : m.fields.position}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <IconCircleCheck size={16} className="ml-auto shrink-0 text-primary" />
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedMitarbeiterIds.size > 0 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    {selectedMitarbeiterIds.size} Mitarbeiter ausgewählt
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          {auftragError && (
            <p className="text-sm text-destructive bg-destructive/10 px-4 py-2 rounded-lg">{auftragError}</p>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              onClick={handleCreateAuftrag}
              disabled={auftragSubmitting}
              size="lg"
              className="gap-2"
            >
              <IconClipboardList size={16} />
              {auftragSubmitting ? 'Auftrag wird angelegt…' : 'Auftrag anlegen'}
            </Button>
            <Button variant="ghost" size="lg" onClick={() => setStep(2)}>
              ← Zurück
            </Button>
          </div>
        </div>
      )}

      {/* STEP 4: Bestätigung */}
      {step === 4 && (
        <div className="space-y-6">
          <div className="flex flex-col items-center gap-4 py-6">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <IconCircleCheck size={32} className="text-primary" />
            </div>
            <div className="text-center">
              <h2 className="text-xl font-bold">Auftrag angelegt!</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Der Reparaturauftrag wurde erfolgreich erstellt.
              </p>
            </div>
          </div>

          <Card className="overflow-hidden max-w-md mx-auto">
            <CardHeader>
              <CardTitle className="text-base">Auftragsübersicht</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex justify-between items-center py-2 border-b">
                <span className="text-sm text-muted-foreground">Auftragsnummer</span>
                <span className="font-semibold text-sm">{createdAuftragsnummer}</span>
              </div>
              {selectedKunde && (
                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-sm text-muted-foreground">Kunde</span>
                  <span className="font-medium text-sm">
                    {selectedKunde.fields.vorname ?? ''} {selectedKunde.fields.nachname ?? ''}
                  </span>
                </div>
              )}
              {selectedFahrzeug && (
                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-sm text-muted-foreground">Fahrzeug</span>
                  <span className="font-medium text-sm">
                    {selectedFahrzeug.fields.kennzeichen ?? ''} — {selectedFahrzeug.fields.marke ?? ''} {selectedFahrzeug.fields.modell ?? ''}
                  </span>
                </div>
              )}
              {createdStatus && (
                <div className="flex justify-between items-center py-2 border-b">
                  <span className="text-sm text-muted-foreground">Status</span>
                  <span className="font-medium text-sm">{createdStatus}</span>
                </div>
              )}
              {createdEingangsdatum && (
                <div className="flex justify-between items-center py-2">
                  <span className="text-sm text-muted-foreground">Eingangsdatum</span>
                  <span className="font-medium text-sm">
                    {new Date(createdEingangsdatum).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>

          <div className="flex flex-wrap gap-3 justify-center pt-2">
            <Button onClick={handleReset} variant="outline" className="gap-2">
              <IconPlus size={15} />
              Weiteren Auftrag anlegen
            </Button>
            <a href="#/">
              <Button variant="ghost">Zurück zum Dashboard</Button>
            </a>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
