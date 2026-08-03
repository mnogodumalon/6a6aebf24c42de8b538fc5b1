/**
 * Neuen Auftrag anlegen — 3-Schritt-Wizard.
 * Steps: 1) Kunde wählen/anlegen → 2) Fahrzeug wählen/anlegen → 3) Auftragsdaten erfassen & speichern.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IconUser, IconCar, IconClipboardList, IconCheck, IconPlus } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];
const AUFTRAG_STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

export default function NeuenAuftragAnlegenPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard step state
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeVorname, setKundeVorname] = useState('');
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
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzFahrgestellnummer, setFzFahrgestellnummer] = useState('');
  const [fzKilometerstand, setFzKilometerstand] = useState('');
  const [fzKraftstoffart, setFzKraftstoffart] = useState('none');
  const [fzSubmitting, setFzSubmitting] = useState(false);
  const [fzError, setFzError] = useState<string | null>(null);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatus, setAuftragStatus] = useState(AUFTRAG_STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [auftragSubmitting, setAuftragSubmitting] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState<string | null>(null);

  // Derived data
  const kundenList = useMemo(() => kunden as Kunden[], [kunden]);
  const fahrzeugeList = useMemo(() => fahrzeuge as Fahrzeuge[], [fahrzeuge]);
  const mitarbeiterList = useMemo(() => mitarbeiter as Mitarbeiter[], [mitarbeiter]);

  const selectedKunde = kundenList.find(k => k.record_id === selectedKundeId) ?? null;

  // Filter Fahrzeuge by selected Kunde using applookup URL comparison
  const kundenFahrzeuge = useMemo(() => {
    if (!selectedKundeId) return [];
    return fahrzeugeList.filter(fz => {
      if (!fz.fields.kunde) return false;
      const id = extractRecordId(fz.fields.kunde);
      return id === selectedKundeId;
    });
  }, [fahrzeugeList, selectedKundeId]);

  const selectedFahrzeug = fahrzeugeList.find(fz => fz.record_id === selectedFahrzeugId) ?? null;

  // Handlers
  const handleKundeSelect = (id: string) => {
    setSelectedKundeId(id);
    setSelectedFahrzeugId(null);
    setStep(2);
  };

  const handleKundeCreate = async () => {
    if (!kundeNachname.trim() || !kundeVorname.trim()) return;
    setKundeSubmitting(true);
    setKundeError(null);
    try {
      const created = await LivingAppsService.createKundenEntry({
        nachname: kundeNachname.trim(),
        vorname: kundeVorname.trim(),
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
        strasse: kundeStrasse.trim() || undefined,
        hausnummer: kundeHausnummer.trim() || undefined,
        postleitzahl: kundePlz.trim() || undefined,
        ort: kundeOrt.trim() || undefined,
      });
      await fetchAll();
      setShowKundeCreate(false);
      setSelectedKundeId(created.record_id);
      setSelectedFahrzeugId(null);
      setStep(2);
    } catch {
      setKundeError('Kunde konnte nicht angelegt werden. Bitte versuche es erneut.');
    } finally {
      setKundeSubmitting(false);
    }
  };

  const handleFahrzeugSelect = (id: string) => {
    setSelectedFahrzeugId(id);
    setStep(3);
  };

  const handleFahrzeugCreate = async () => {
    if (!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || !selectedKundeId) return;
    setFzSubmitting(true);
    setFzError(null);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: fzKennzeichen.trim(),
        marke: fzMarke.trim(),
        modell: fzModell.trim(),
        baujahr: fzBaujahr ? parseInt(fzBaujahr, 10) : undefined,
        fahrgestellnummer: fzFahrgestellnummer.trim() || undefined,
        kilometerstand: fzKilometerstand ? parseInt(fzKilometerstand, 10) : undefined,
        kraftstoffart: fzKraftstoffart !== 'none' ? fzKraftstoffart : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      });
      await fetchAll();
      setShowFahrzeugCreate(false);
      setSelectedFahrzeugId(created.record_id);
      setStep(3);
    } catch {
      setFzError('Fahrzeug konnte nicht angelegt werden. Bitte versuche es erneut.');
    } finally {
      setFzSubmitting(false);
    }
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAuftragCreate = async () => {
    if (!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim() || !selectedKundeId || !selectedFahrzeugId) return;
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
        status: auftragStatus,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        ersatzteile: ersatzteile.trim() || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        interne_notizen: interneNotizen.trim() || undefined,
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
      });
      setCreatedAuftragsnummer(auftragsnummer.trim());
      setStep(4);
    } catch {
      setAuftragError('Auftrag konnte nicht erstellt werden. Bitte versuche es erneut.');
    } finally {
      setAuftragSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setShowKundeCreate(false);
    setShowFahrzeugCreate(false);
    setKundeNachname('');
    setKundeVorname('');
    setKundeTelefon('');
    setKundeEmail('');
    setKundeStrasse('');
    setKundeHausnummer('');
    setKundePlz('');
    setKundeOrt('');
    setFzKennzeichen('');
    setFzMarke('');
    setFzModell('');
    setFzBaujahr('');
    setFzFahrgestellnummer('');
    setFzKilometerstand('');
    setFzKraftstoffart('none');
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragStatus(AUFTRAG_STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setSelectedMitarbeiterIds(new Set());
    setAuftragError(null);
    setKundeError(null);
    setFzError(null);
    setCreatedAuftragsnummer(null);
  };

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Schritt für Schritt zum fertigen Reparaturauftrag"
      steps={[
        { label: 'Kunde' },
        { label: 'Fahrzeug' },
        { label: 'Auftrag' },
        { label: 'Fertig' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Kunde wählen ── */}
      {step === 1 && (
        <EntitySelectStep
          items={kundenList.map(k => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || k.record_id,
            subtitle: [k.fields.telefon, k.fields.ort].filter(Boolean).join(' · ') || undefined,
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          searchPlaceholder="Kunden suchen …"
          emptyText="Keine Kunden gefunden."
          createDialog={showKundeCreate && (
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <p className="text-sm font-semibold text-foreground">Neuen Kunden anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="k-vorname">Vorname *</Label>
                  <Input
                    id="k-vorname"
                    value={kundeVorname}
                    onChange={e => setKundeVorname(e.target.value)}
                    placeholder="Vorname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-nachname">Nachname *</Label>
                  <Input
                    id="k-nachname"
                    value={kundeNachname}
                    onChange={e => setKundeNachname(e.target.value)}
                    placeholder="Nachname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-telefon">Telefon</Label>
                  <Input
                    id="k-telefon"
                    type="tel"
                    value={kundeTelefon}
                    onChange={e => setKundeTelefon(e.target.value)}
                    placeholder="Telefonnummer"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-email">E-Mail</Label>
                  <Input
                    id="k-email"
                    type="email"
                    value={kundeEmail}
                    onChange={e => setKundeEmail(e.target.value)}
                    placeholder="E-Mail-Adresse"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-strasse">Straße</Label>
                  <Input
                    id="k-strasse"
                    value={kundeStrasse}
                    onChange={e => setKundeStrasse(e.target.value)}
                    placeholder="Straße"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-hausnummer">Hausnummer</Label>
                  <Input
                    id="k-hausnummer"
                    value={kundeHausnummer}
                    onChange={e => setKundeHausnummer(e.target.value)}
                    placeholder="Nr."
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-plz">Postleitzahl</Label>
                  <Input
                    id="k-plz"
                    value={kundePlz}
                    onChange={e => setKundePlz(e.target.value)}
                    placeholder="PLZ"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-ort">Ort</Label>
                  <Input
                    id="k-ort"
                    value={kundeOrt}
                    onChange={e => setKundeOrt(e.target.value)}
                    placeholder="Ort"
                  />
                </div>
              </div>
              {kundeError && (
                <p className="text-sm text-destructive">{kundeError}</p>
              )}
              <div className="flex gap-2 flex-wrap">
                <Button
                  disabled={!kundeVorname.trim() || !kundeNachname.trim() || kundeSubmitting}
                  onClick={handleKundeCreate}
                >
                  {kundeSubmitting ? 'Wird angelegt …' : 'Kunden anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setShowKundeCreate(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        />
      )}

      {/* ── Step 2: Fahrzeug wählen ── */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            {/* Summary: selected customer */}
            <div className="rounded-2xl border bg-secondary/40 px-4 py-3 flex items-center gap-3">
              <IconUser size={18} className="text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Ausgewählter Kunde</p>
                <p className="text-sm font-medium truncate">
                  {selectedKunde
                    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                    : selectedKundeId}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto shrink-0 text-xs"
                onClick={() => { setSelectedKundeId(null); setStep(1); }}
              >
                Ändern
              </Button>
            </div>

            <EntitySelectStep
              items={kundenFahrzeuge.map(fz => ({
                id: fz.record_id,
                title: `${fz.fields.kennzeichen ?? ''} — ${fz.fields.marke ?? ''} ${fz.fields.modell ?? ''}`.trim(),
                subtitle: [
                  fz.fields.baujahr ? `Bj. ${fz.fields.baujahr}` : null,
                  fz.fields.kilometerstand ? `${fz.fields.kilometerstand.toLocaleString('de-DE')} km` : null,
                  fz.fields.kraftstoffart?.label ?? null,
                ].filter(Boolean).join(' · ') || undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Dieser Kunde hat noch kein Fahrzeug. Lege jetzt eines an."
              createDialog={showFahrzeugCreate && (
                <div className="rounded-2xl border bg-card p-5 space-y-4">
                  <p className="text-sm font-semibold text-foreground">Neues Fahrzeug anlegen</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="fz-kennzeichen">Kennzeichen *</Label>
                      <Input
                        id="fz-kennzeichen"
                        value={fzKennzeichen}
                        onChange={e => setFzKennzeichen(e.target.value)}
                        placeholder="z. B. M-AB 1234"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-marke">Marke *</Label>
                      <Input
                        id="fz-marke"
                        value={fzMarke}
                        onChange={e => setFzMarke(e.target.value)}
                        placeholder="z. B. VW"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-modell">Modell *</Label>
                      <Input
                        id="fz-modell"
                        value={fzModell}
                        onChange={e => setFzModell(e.target.value)}
                        placeholder="z. B. Golf"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-baujahr">Baujahr</Label>
                      <Input
                        id="fz-baujahr"
                        type="number"
                        value={fzBaujahr}
                        onChange={e => setFzBaujahr(e.target.value)}
                        placeholder="z. B. 2018"
                        min={1900}
                        max={2100}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-fahrgestellnummer">Fahrgestellnummer</Label>
                      <Input
                        id="fz-fahrgestellnummer"
                        value={fzFahrgestellnummer}
                        onChange={e => setFzFahrgestellnummer(e.target.value)}
                        placeholder="VIN"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-km">Kilometerstand</Label>
                      <Input
                        id="fz-km"
                        type="number"
                        value={fzKilometerstand}
                        onChange={e => setFzKilometerstand(e.target.value)}
                        placeholder="km"
                        min={0}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                      <Select value={fzKraftstoffart} onValueChange={setFzKraftstoffart}>
                        <SelectTrigger id="fz-kraftstoff" className="w-full">
                          <SelectValue placeholder="Kraftstoffart wählen" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Keine Angabe</SelectItem>
                          {KRAFTSTOFF_OPTIONS.map(opt => (
                            <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  {fzError && (
                    <p className="text-sm text-destructive">{fzError}</p>
                  )}
                  <div className="flex gap-2 flex-wrap">
                    <Button
                      disabled={!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || fzSubmitting}
                      onClick={handleFahrzeugCreate}
                    >
                      {fzSubmitting ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowFahrzeugCreate(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              )}
            />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Auftragsdaten erfassen ── */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Summary panel */}
            <div className="rounded-2xl border bg-secondary/40 px-4 py-3 space-y-2">
              <div className="flex items-center gap-2">
                <IconUser size={16} className="text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground">Kunde:</p>
                <p className="text-sm font-medium truncate min-w-0">
                  {selectedKunde
                    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                    : selectedKundeId}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <IconCar size={16} className="text-muted-foreground shrink-0" />
                <p className="text-xs text-muted-foreground">Fahrzeug:</p>
                <p className="text-sm font-medium truncate min-w-0">
                  {selectedFahrzeug
                    ? `${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                    : selectedFahrzeugId}
                </p>
              </div>
            </div>

            {/* Auftrag form */}
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary" />
                Auftragsdaten
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="au-nr">Auftragsnummer *</Label>
                  <Input
                    id="au-nr"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z. B. AU-2026-001"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="au-status">Status *</Label>
                  <Select value={auftragStatus} onValueChange={setAuftragStatus}>
                    <SelectTrigger id="au-status" className="w-full">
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
                  <Label htmlFor="au-eingang">Eingangsdatum *</Label>
                  <Input
                    id="au-eingang"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="au-fertig">Fertigstellungsdatum</Label>
                  <Input
                    id="au-fertig"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="au-stunden">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="au-stunden"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z. B. 2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="au-arbeit">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="au-arbeit"
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Welche Arbeiten sollen durchgeführt werden?"
                  rows={3}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="au-ersatzteile">Ersatzteile</Label>
                <Textarea
                  id="au-ersatzteile"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile auflisten …"
                  rows={2}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="au-notizen">Interne Notizen</Label>
                <Textarea
                  id="au-notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Hinweise für das Team …"
                  rows={2}
                />
              </div>

              {/* Mitarbeiter multi-select */}
              {mitarbeiterList.length > 0 && (
                <div className="space-y-2">
                  <Label>Mitarbeiter zuweisen</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mitarbeiterList.map(ma => {
                      const isSelected = selectedMitarbeiterIds.has(ma.record_id);
                      return (
                        <button
                          key={ma.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(ma.record_id)}
                          className={[
                            'flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors w-full',
                            isSelected
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-background hover:bg-secondary/50 text-foreground',
                          ].join(' ')}
                        >
                          <div className={[
                            'flex-shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center',
                            isSelected ? 'border-primary bg-primary' : 'border-muted-foreground',
                          ].join(' ')}>
                            {isSelected && <IconCheck size={12} stroke={3} className="text-primary-foreground" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">
                              {`${ma.fields.vorname ?? ''} ${ma.fields.nachname ?? ''}`.trim() || ma.record_id}
                            </p>
                            {ma.fields.position?.label && (
                              <p className="text-xs text-muted-foreground truncate">{ma.fields.position.label}</p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {selectedMitarbeiterIds.size > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {selectedMitarbeiterIds.size} Mitarbeiter ausgewählt
                    </p>
                  )}
                </div>
              )}

              {auftragError && (
                <p className="text-sm text-destructive">{auftragError}</p>
              )}

              <div className="flex gap-2 flex-wrap pt-2">
                <Button
                  disabled={
                    !auftragsnummer.trim() ||
                    !eingangsdatum ||
                    !arbeitsbeschreibung.trim() ||
                    auftragSubmitting
                  }
                  onClick={handleAuftragCreate}
                  className="gap-2"
                >
                  <IconPlus size={16} />
                  {auftragSubmitting ? 'Wird gespeichert …' : 'Auftrag anlegen'}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setStep(2)}
                  disabled={auftragSubmitting}
                >
                  Zurück
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 4: Bestätigung ── */}
      {step === 4 && (
        createdAuftragsnummer ? (
          <div className="flex flex-col items-center text-center py-10 space-y-6 max-w-md mx-auto">
            <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
              <IconCheck size={32} className="text-primary" stroke={2.5} />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-foreground">Auftrag angelegt!</h2>
              <p className="text-sm text-muted-foreground">
                Auftrag <span className="font-medium text-foreground">{createdAuftragsnummer}</span> wurde erfolgreich erstellt.
              </p>
              {selectedKunde && (
                <p className="text-sm text-muted-foreground">
                  Kunde: {`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}
                </p>
              )}
              {selectedFahrzeug && (
                <p className="text-sm text-muted-foreground">
                  Fahrzeug: {`${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()}
                </p>
              )}
            </div>
            <div className="flex gap-3 flex-wrap justify-center">
              <Button onClick={handleReset} className="gap-2">
                <IconPlus size={16} />
                Neuen Auftrag anlegen
              </Button>
              <a href="#/">
                <Button variant="outline">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Kein Auftrag gefunden. Bitte starte den Ablauf neu.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
