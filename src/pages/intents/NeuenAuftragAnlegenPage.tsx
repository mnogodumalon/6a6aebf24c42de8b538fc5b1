/**
 * Neuen Auftrag anlegen — 3-Schritt-Wizard.
 * Steps: 1) Kunde auswählen oder anlegen → 2) Fahrzeug des Kunden auswählen oder anlegen →
 *        3) Auftragsdetails erfassen & speichern.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry),
 *        kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import {
  IconCar,
  IconUser,
  IconClipboardList,
  IconCheck,
  IconUsers,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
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

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function NeuenAuftragAnlegenPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [neuerVorname, setNeuerVorname] = useState('');
  const [neuerNachname, setNeuerNachname] = useState('');
  const [neueTelefon, setNeueTelefon] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [neuesKennzeichen, setNeuesKennzeichen] = useState('');
  const [neueMarke, setNeueMarke] = useState('');
  const [neuesModell, setNeuesModell] = useState('');
  const [neuesBaujahr, setNeuesBaujahr] = useState('');
  const [neueKraftstoffart, setNeueKraftstoffart] = useState('none');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedAuftragId, setSavedAuftragId] = useState<string | null>(null);

  const selectedKunde = kunden.find((k: Kunden) => k.record_id === selectedKundeId) ?? null;
  const selectedFahrzeug = fahrzeuge.find((f: Fahrzeuge) => f.record_id === selectedFahrzeugId) ?? null;

  const kundenfahrzeuge = fahrzeuge.filter(
    (f: Fahrzeuge) =>
      selectedKundeId !== null &&
      extractRecordId(f.fields.kunde) === selectedKundeId,
  );

  const handleKundeSelect = (id: string) => {
    setSelectedKundeId(id);
    setSelectedFahrzeugId(null);
    setStep(2);
  };

  const handleKundeCreate = async () => {
    if (!neuerVorname.trim() || !neuerNachname.trim()) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: neuerVorname.trim(),
        nachname: neuerNachname.trim(),
        telefon: neueTelefon.trim() || undefined,
      });
      await fetchAll();
      setShowKundeCreate(false);
      setNeuerVorname('');
      setNeuerNachname('');
      setNeueTelefon('');
      setSelectedKundeId(created.record_id);
      setSelectedFahrzeugId(null);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleFahrzeugSelect = (id: string) => {
    setSelectedFahrzeugId(id);
    setStep(3);
  };

  const handleFahrzeugCreate = async () => {
    if (!neuesKennzeichen.trim() || !neueMarke.trim() || !neuesModell.trim() || !selectedKundeId) return;
    setFahrzeugCreating(true);
    try {
      const payload: Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0] = {
        kennzeichen: neuesKennzeichen.trim(),
        marke: neueMarke.trim(),
        modell: neuesModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      };
      if (neuesBaujahr) payload.baujahr = parseInt(neuesBaujahr, 10);
      if (neueKraftstoffart && neueKraftstoffart !== 'none') payload.kraftstoffart = neueKraftstoffart;
      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugCreate(false);
      setNeuesKennzeichen('');
      setNeueMarke('');
      setNeuesModell('');
      setNeuesBaujahr('');
      setNeueKraftstoffart('none');
      setSelectedFahrzeugId(created.record_id);
      setStep(3);
    } finally {
      setFahrzeugCreating(false);
    }
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveAuftrag = async () => {
    if (!selectedKundeId || !selectedFahrzeugId || !auftragsnummer.trim() || !arbeitsbeschreibung.trim()) return;

    // Idempotency guard: don't create twice on retry
    if (savedAuftragId) return;

    setSaving(true);
    setSaveError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id),
      );

      const payload: Parameters<typeof LivingAppsService.createAuftraegeEntry>[0] = {
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        status: statusKey,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);

      const created = await LivingAppsService.createAuftraegeEntry(payload);
      setSavedAuftragId(created.record_id);
      await fetchAll();
      setStep(4);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Fehler beim Speichern');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setArbeitsbeschreibung('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setSelectedMitarbeiter(new Set());
    setFertigstellungsdatum('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSaveError(null);
    setSavedAuftragId(null);
  };

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Kunde · Fahrzeug · Auftragsdetails"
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
      {/* ── Step 1: Kunde auswählen ──────────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k: Kunden) => ({
            id: k.record_id,
            title: [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)',
            subtitle: [k.fields.telefon, k.fields.ort].filter(Boolean).join(' · ') || undefined,
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          searchPlaceholder="Kunden suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          createDialog={
            showKundeCreate && (
              <div className="rounded-2xl border bg-card p-4 space-y-3">
                <p className="text-sm font-medium">Neuen Kunden anlegen</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="vorname">Vorname *</Label>
                    <Input
                      id="vorname"
                      value={neuerVorname}
                      onChange={e => setNeuerVorname(e.target.value)}
                      placeholder="Vorname"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="nachname">Nachname *</Label>
                    <Input
                      id="nachname"
                      value={neuerNachname}
                      onChange={e => setNeuerNachname(e.target.value)}
                      placeholder="Nachname"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="telefon">Telefon</Label>
                  <Input
                    id="telefon"
                    type="tel"
                    value={neueTelefon}
                    onChange={e => setNeueTelefon(e.target.value)}
                    placeholder="+49 …"
                  />
                </div>
                <div className="flex gap-2">
                  <Button
                    disabled={!neuerVorname.trim() || !neuerNachname.trim() || kundeCreating}
                    onClick={handleKundeCreate}
                    className="flex-1"
                  >
                    {kundeCreating ? 'Wird angelegt …' : 'Kunden anlegen'}
                  </Button>
                  <Button variant="outline" onClick={() => setShowKundeCreate(false)}>
                    Abbrechen
                  </Button>
                </div>
              </div>
            )
          }
        />
      )}

      {/* ── Step 2: Fahrzeug auswählen ───────────────────────────────── */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            {/* Kontext: gewählter Kunde */}
            <div className="rounded-2xl border bg-secondary/40 p-3 flex items-center gap-3">
              <IconUser size={18} className="text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  {[selectedKunde?.fields.vorname, selectedKunde?.fields.nachname].filter(Boolean).join(' ')}
                </p>
                {selectedKunde?.fields.telefon && (
                  <p className="text-xs text-muted-foreground truncate">{selectedKunde.fields.telefon}</p>
                )}
              </div>
            </div>
            <EntitySelectStep
              items={kundenfahrzeuge.map((f: Fahrzeuge) => ({
                id: f.record_id,
                title: f.fields.kennzeichen ?? '(Kein Kennzeichen)',
                subtitle: [
                  [f.fields.marke, f.fields.modell].filter(Boolean).join(' '),
                  f.fields.baujahr ? String(f.fields.baujahr) : undefined,
                ].filter(Boolean).join(' · ') || undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Noch kein Fahrzeug für diesen Kunden vorhanden."
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              createDialog={
                showFahrzeugCreate && (
                  <div className="rounded-2xl border bg-card p-4 space-y-3">
                    <p className="text-sm font-medium">Neues Fahrzeug anlegen</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="kennzeichen">Kennzeichen *</Label>
                        <Input
                          id="kennzeichen"
                          value={neuesKennzeichen}
                          onChange={e => setNeuesKennzeichen(e.target.value)}
                          placeholder="z. B. B-AB 1234"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="marke">Marke *</Label>
                        <Input
                          id="marke"
                          value={neueMarke}
                          onChange={e => setNeueMarke(e.target.value)}
                          placeholder="z. B. VW"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="modell">Modell *</Label>
                        <Input
                          id="modell"
                          value={neuesModell}
                          onChange={e => setNeuesModell(e.target.value)}
                          placeholder="z. B. Golf"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="baujahr">Baujahr</Label>
                        <Input
                          id="baujahr"
                          type="number"
                          value={neuesBaujahr}
                          onChange={e => setNeuesBaujahr(e.target.value)}
                          placeholder="z. B. 2019"
                          min={1900}
                          max={2099}
                        />
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="kraftstoffart">Kraftstoffart</Label>
                      <Select value={neueKraftstoffart} onValueChange={setNeueKraftstoffart}>
                        <SelectTrigger id="kraftstoffart">
                          <SelectValue placeholder="Kraftstoffart wählen …" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Keine Angabe</SelectItem>
                          {KRAFTSTOFF_OPTIONS.map(o => (
                            <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        disabled={!neuesKennzeichen.trim() || !neueMarke.trim() || !neuesModell.trim() || fahrzeugCreating}
                        onClick={handleFahrzeugCreate}
                        className="flex-1"
                      >
                        {fahrzeugCreating ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                      </Button>
                      <Button variant="outline" onClick={() => setShowFahrzeugCreate(false)}>
                        Abbrechen
                      </Button>
                    </div>
                  </div>
                )
              }
            />
            <Button variant="outline" onClick={() => setStep(1)} className="w-full">
              Zurück: Anderen Kunden wählen
            </Button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Auftragsdetails ──────────────────────────────────── */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Zusammenfassung oben */}
            <div className="rounded-2xl border bg-secondary/40 p-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <IconUser size={16} className="text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Kunde</p>
                  <p className="text-sm font-medium truncate">
                    {[selectedKunde?.fields.vorname, selectedKunde?.fields.nachname].filter(Boolean).join(' ')}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <IconCar size={16} className="text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Fahrzeug</p>
                  <p className="text-sm font-medium truncate">
                    {selectedFahrzeug?.fields.kennzeichen ?? '—'}
                    {selectedFahrzeug?.fields.marke ? ` · ${selectedFahrzeug.fields.marke}` : ''}
                    {selectedFahrzeug?.fields.modell ? ` ${selectedFahrzeug.fields.modell}` : ''}
                  </p>
                </div>
              </div>
            </div>

            {/* Formular */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="auftragsnummer">Auftragsnummer *</Label>
                  <Input
                    id="auftragsnummer"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z. B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="eingangsdatum">Eingangsdatum *</Label>
                  <Input
                    id="eingangsdatum"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="arbeitsbeschreibung">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="arbeitsbeschreibung"
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Beschreibe die durchzuführenden Arbeiten …"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="status">Status *</Label>
                  <Select value={statusKey} onValueChange={setStatusKey}>
                    <SelectTrigger id="status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fertigstellungsdatum">Voraussichtliche Fertigstellung</Label>
                  <Input
                    id="fertigstellungsdatum"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="ersatzteile">Ersatzteile</Label>
                  <Textarea
                    id="ersatzteile"
                    value={ersatzteile}
                    onChange={e => setErsatzteile(e.target.value)}
                    placeholder="Benötigte Teile auflisten …"
                    rows={2}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z. B. 2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              {/* Mitarbeiter-Auswahl */}
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5">
                  <IconUsers size={14} />
                  Mitarbeiter zuweisen
                </Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mitarbeiter.map((m: Mitarbeiter) => {
                    const isSelected = selectedMitarbeiter.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={[
                          'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors w-full',
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card hover:bg-secondary/40',
                        ].join(' ')}
                      >
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">
                            {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                          </p>
                          {m.fields.position?.label && (
                            <p className="text-xs text-muted-foreground truncate">{m.fields.position.label}</p>
                          )}
                        </div>
                        {isSelected && <IconCheck size={16} className="shrink-0" />}
                      </button>
                    );
                  })}
                  {mitarbeiter.length === 0 && (
                    <p className="text-sm text-muted-foreground col-span-2">Keine Mitarbeiter gefunden.</p>
                  )}
                </div>
              </div>
            </div>

            {saveError && (
              <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{saveError}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                onClick={handleSaveAuftrag}
                disabled={
                  saving ||
                  !auftragsnummer.trim() ||
                  !arbeitsbeschreibung.trim() ||
                  !eingangsdatum ||
                  !!savedAuftragId
                }
                className="flex-1"
              >
                {saving ? 'Wird gespeichert …' : 'Auftrag anlegen'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1 und 2.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 4: Erfolg ──────────────────────────────────────────── */}
      {step === 4 && (
        savedAuftragId ? (
          <div className="text-center py-12 space-y-6">
            <div className="flex justify-center">
              <div className="rounded-full bg-primary/10 p-4">
                <IconClipboardList size={32} className="text-primary" />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-semibold">Auftrag angelegt!</h2>
              <p className="text-sm text-muted-foreground">
                Auftragsnummer <strong>{auftragsnummer}</strong> wurde erfolgreich erstellt.
              </p>
              {selectedKunde && (
                <p className="text-sm text-muted-foreground">
                  Kunde: {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ')}
                  {selectedFahrzeug?.fields.kennzeichen ? ` · ${selectedFahrzeug.fields.kennzeichen}` : ''}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row justify-center gap-3">
              <Button onClick={handleReset} variant="outline">
                Weiteren Auftrag anlegen
              </Button>
              <a href="#/">
                <Button className="w-full sm:w-auto">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht einen abgeschlossenen Speichervorgang.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
