/**
 * Neuer Auftrag — 3-Schritt-Wizard zum Anlegen eines Werkstattauftrags.
 * Steps: 1) Kunde wählen/anlegen → 2) Fahrzeug des Kunden wählen/anlegen → 3) Auftrag anlegen.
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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2 — Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzKraftstoffartKey, setFzKraftstoffartKey] = useState('none');
  const [fzCreating, setFzCreating] = useState(false);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [auftragSubmitting, setAuftragSubmitting] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState<string | null>(null);

  // Filter Fahrzeuge to only those belonging to the selected Kunde
  const kundenFahrzeuge = useMemo(() => {
    if (!selectedKunde) return [];
    const kundeUrl = createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id);
    return fahrzeuge.filter((f) => f.fields.kunde === kundeUrl);
  }, [fahrzeuge, selectedKunde]);

  const handleSelectKunde = (id: string) => {
    const found = kunden.find((k) => k.record_id === id) ?? null;
    setSelectedKunde(found);
    setSelectedFahrzeug(null);
    setStep(2);
  };

  const handleCreateKunde = async () => {
    if (!kundeVorname.trim() || !kundeNachname.trim()) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: kundeVorname.trim(),
        nachname: kundeNachname.trim(),
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
      });
      await fetchAll();
      setShowKundeCreate(false);
      setKundeVorname('');
      setKundeNachname('');
      setKundeTelefon('');
      setKundeEmail('');
      // Find and select the newly created record
      setSelectedKunde({ record_id: created.record_id, fields: { vorname: kundeVorname.trim(), nachname: kundeNachname.trim() }, created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"), updated_at: null, createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"), updatedat: null });
      setSelectedFahrzeug(null);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleSelectFahrzeug = (id: string) => {
    const found = kundenFahrzeuge.find((f) => f.record_id === id) ?? null;
    setSelectedFahrzeug(found);
    setStep(3);
  };

  const handleCreateFahrzeug = async () => {
    if (!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || !selectedKunde) return;
    setFzCreating(true);
    try {
      const payload: Record<string, unknown> = {
        kennzeichen: fzKennzeichen.trim(),
        marke: fzMarke.trim(),
        modell: fzModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      };
      if (fzBaujahr) payload.baujahr = parseInt(fzBaujahr, 10);
      if (fzKraftstoffartKey !== 'none') payload.kraftstoffart = fzKraftstoffartKey;
      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugCreate(false);
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      setFzBaujahr('');
      setFzKraftstoffartKey('none');
      setSelectedFahrzeug({ record_id: created.record_id, fields: { kennzeichen: fzKennzeichen.trim(), marke: fzMarke.trim(), modell: fzModell.trim(), kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id) }, created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"), updated_at: null, createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"), updatedat: null });
      setStep(3);
    } finally {
      setFzCreating(false);
    }
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateAuftrag = async () => {
    if (!selectedKunde || !selectedFahrzeug || !auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim()) return;
    setAuftragSubmitting(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map((id) =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );
      const payload: Record<string, unknown> = {
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        status: statusKey,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (mitarbeiterUrls.length > 0) payload.mitarbeiter = mitarbeiterUrls;
      if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();
      await LivingAppsService.createAuftraegeEntry(payload);
      setCreatedAuftragsnummer(auftragsnummer.trim());
      setStep(4);
    } catch (e) {
      setAuftragError(e instanceof Error ? e.message : 'Fehler beim Anlegen des Auftrags.');
    } finally {
      setAuftragSubmitting(false);
    }
  };

  const handleReset = () => {
    setSelectedKunde(null);
    setSelectedFahrzeug(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiter(new Set());
    setInterneNotizen('');
    setCreatedAuftragsnummer(null);
    setAuftragError(null);
    setStep(1);
  };

  const contextSubtitle =
    step >= 2 && selectedKunde
      ? `Kunde: ${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}${step >= 3 && selectedFahrzeug ? ` · ${selectedFahrzeug.fields.kennzeichen ?? ''}` : ''}`
      : 'Werkstattauftrag in 3 Schritten anlegen';

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      subtitle={contextSubtitle}
      steps={[{ label: 'Kunde' }, { label: 'Fahrzeug' }, { label: 'Auftrag' }, { label: 'Fertig' }]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Kunde wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k) => ({
            id: k.record_id,
            title: `${k.fields.nachname ?? ''}, ${k.fields.vorname ?? ''}`.trim().replace(/^,\s*/, ''),
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectKunde}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          searchPlaceholder="Nachname oder Vorname suchen …"
          emptyText="Kein Kunde gefunden"
          createDialog={
            showKundeCreate ? (
              <div className="rounded-2xl border p-4 space-y-3">
                <p className="text-sm font-medium text-foreground">Neuen Kunden anlegen</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="kd-vorname">Vorname *</Label>
                    <Input
                      id="kd-vorname"
                      value={kundeVorname}
                      onChange={(e) => setKundeVorname(e.target.value)}
                      placeholder="Vorname"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kd-nachname">Nachname *</Label>
                    <Input
                      id="kd-nachname"
                      value={kundeNachname}
                      onChange={(e) => setKundeNachname(e.target.value)}
                      placeholder="Nachname"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kd-telefon">Telefon</Label>
                    <Input
                      id="kd-telefon"
                      type="tel"
                      value={kundeTelefon}
                      onChange={(e) => setKundeTelefon(e.target.value)}
                      placeholder="Telefonnummer"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kd-email">E-Mail</Label>
                    <Input
                      id="kd-email"
                      type="email"
                      value={kundeEmail}
                      onChange={(e) => setKundeEmail(e.target.value)}
                      placeholder="E-Mail-Adresse"
                    />
                  </div>
                </div>
                <div className="flex gap-2">
                  <Button
                    disabled={!kundeVorname.trim() || !kundeNachname.trim() || kundeCreating}
                    onClick={handleCreateKunde}
                  >
                    <IconPlus size={16} className="mr-1" />
                    {kundeCreating ? 'Wird angelegt …' : 'Anlegen & wählen'}
                  </Button>
                  <Button variant="outline" onClick={() => setShowKundeCreate(false)}>
                    Abbrechen
                  </Button>
                </div>
              </div>
            ) : undefined
          }
        />
      )}

      {/* Step 2: Fahrzeug wählen */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-secondary/50 px-4 py-3 text-sm text-muted-foreground">
              Kunde: <span className="font-medium text-foreground">{selectedKunde.fields.vorname} {selectedKunde.fields.nachname}</span>
              {selectedKunde.fields.telefon && <span> · {selectedKunde.fields.telefon}</span>}
            </div>
            <EntitySelectStep
              items={kundenFahrzeuge.map((f) => ({
                id: f.record_id,
                title: f.fields.kennzeichen ?? '(kein Kennzeichen)',
                subtitle: [f.fields.marke, f.fields.modell, f.fields.baujahr ? String(f.fields.baujahr) : undefined].filter(Boolean).join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleSelectFahrzeug}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              searchPlaceholder="Kennzeichen, Marke oder Modell …"
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              createDialog={
                showFahrzeugCreate ? (
                  <div className="rounded-2xl border p-4 space-y-3">
                    <p className="text-sm font-medium text-foreground">Neues Fahrzeug anlegen</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="fz-kennzeichen">Kennzeichen *</Label>
                        <Input
                          id="fz-kennzeichen"
                          value={fzKennzeichen}
                          onChange={(e) => setFzKennzeichen(e.target.value)}
                          placeholder="z.B. M-AB 1234"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-marke">Marke *</Label>
                        <Input
                          id="fz-marke"
                          value={fzMarke}
                          onChange={(e) => setFzMarke(e.target.value)}
                          placeholder="z.B. Volkswagen"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-modell">Modell *</Label>
                        <Input
                          id="fz-modell"
                          value={fzModell}
                          onChange={(e) => setFzModell(e.target.value)}
                          placeholder="z.B. Golf"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-baujahr">Baujahr</Label>
                        <Input
                          id="fz-baujahr"
                          type="number"
                          value={fzBaujahr}
                          onChange={(e) => setFzBaujahr(e.target.value)}
                          placeholder="z.B. 2018"
                          min={1900}
                          max={new Date().getFullYear()}
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                        <Select value={fzKraftstoffartKey} onValueChange={setFzKraftstoffartKey}>
                          <SelectTrigger id="fz-kraftstoff">
                            <SelectValue placeholder="Kraftstoffart wählen" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Keine Angabe</SelectItem>
                            {KRAFTSTOFF_OPTIONS.map((o) => (
                              <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        disabled={!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || fzCreating}
                        onClick={handleCreateFahrzeug}
                      >
                        <IconPlus size={16} className="mr-1" />
                        {fzCreating ? 'Wird angelegt …' : 'Anlegen & wählen'}
                      </Button>
                      <Button variant="outline" onClick={() => setShowFahrzeugCreate(false)}>
                        Abbrechen
                      </Button>
                    </div>
                  </div>
                ) : undefined
              }
            />
            <div className="pt-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                ← Zurück zu Kunde
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht einen Kunden aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Auftrag anlegen */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          <div className="space-y-6">
            <div className="rounded-xl bg-secondary/50 px-4 py-3 text-sm text-muted-foreground flex flex-wrap gap-x-4 gap-y-1">
              <span>Kunde: <span className="font-medium text-foreground">{selectedKunde.fields.vorname} {selectedKunde.fields.nachname}</span></span>
              <span>Fahrzeug: <span className="font-medium text-foreground">{selectedFahrzeug.fields.kennzeichen} {selectedFahrzeug.fields.marke} {selectedFahrzeug.fields.modell}</span></span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="au-nummer">Auftragsnummer *</Label>
                <Input
                  id="au-nummer"
                  value={auftragsnummer}
                  onChange={(e) => setAuftragsnummer(e.target.value)}
                  placeholder="z.B. AU-2026-001"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="au-status">Status *</Label>
                <Select value={statusKey} onValueChange={setStatusKey}>
                  <SelectTrigger id="au-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map((o) => (
                      <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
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
                  onChange={(e) => setEingangsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="au-fertig">Fertigstellungsdatum</Label>
                <Input
                  id="au-fertig"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={(e) => setFertigstellungsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="au-beschreibung">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="au-beschreibung"
                  value={arbeitsbeschreibung}
                  onChange={(e) => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Was soll gemacht werden?"
                  rows={3}
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="au-ersatzteile">Ersatzteile</Label>
                <Textarea
                  id="au-ersatzteile"
                  value={ersatzteile}
                  onChange={(e) => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile (optional)"
                  rows={2}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="au-arbeitszeit">Arbeitszeit (Stunden)</Label>
                <Input
                  id="au-arbeitszeit"
                  type="number"
                  value={arbeitszeitStunden}
                  onChange={(e) => setArbeitszeitStunden(e.target.value)}
                  placeholder="z.B. 2.5"
                  min={0}
                  step={0.5}
                />
              </div>
            </div>

            {/* Mitarbeiter-Auswahl */}
            {mitarbeiter.length > 0 && (
              <div className="space-y-2">
                <Label>Mitarbeiter zuweisen</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mitarbeiter.map((m: Mitarbeiter) => (
                    <div
                      key={m.record_id}
                      className="flex items-center gap-3 rounded-xl border px-3 py-2 cursor-pointer"
                      onClick={() => toggleMitarbeiter(m.record_id)}
                    >
                      <Checkbox
                        checked={selectedMitarbeiter.has(m.record_id)}
                        onCheckedChange={() => toggleMitarbeiter(m.record_id)}
                        id={`ma-${m.record_id}`}
                      />
                      <label htmlFor={`ma-${m.record_id}`} className="flex-1 min-w-0 cursor-pointer">
                        <div className="font-medium text-sm truncate">{m.fields.vorname} {m.fields.nachname}</div>
                        {m.fields.position && (
                          <div className="text-xs text-muted-foreground truncate">{m.fields.position.label}</div>
                        )}
                      </label>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1">
              <Label htmlFor="au-notizen">Interne Notizen</Label>
              <Textarea
                id="au-notizen"
                value={interneNotizen}
                onChange={(e) => setInterneNotizen(e.target.value)}
                placeholder="Interne Anmerkungen (nur für Mitarbeiter sichtbar)"
                rows={2}
              />
            </div>

            {auftragError && (
              <div className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {auftragError}
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-2">
              <Button
                disabled={!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim() || auftragSubmitting}
                onClick={handleCreateAuftrag}
              >
                <IconClipboardList size={16} className="mr-1" />
                {auftragSubmitting ? 'Wird angelegt …' : 'Auftrag anlegen'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                ← Zurück zu Fahrzeug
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

      {/* Step 4: Erfolg */}
      {step === 4 && (
        createdAuftragsnummer ? (
          <div className="text-center py-12 space-y-6">
            <div className="flex justify-center">
              <div className="rounded-full bg-primary/10 p-4">
                <IconCheck size={40} className="text-primary" stroke={2} />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold">Auftrag angelegt!</h2>
              <p className="text-muted-foreground text-sm">
                Auftragsnummer: <span className="font-mono font-medium text-foreground">{createdAuftragsnummer}</span>
              </p>
              {selectedKunde && (
                <p className="text-muted-foreground text-sm">
                  Kunde: {selectedKunde.fields.vorname} {selectedKunde.fields.nachname}
                  {selectedFahrzeug && <> · Fahrzeug: {selectedFahrzeug.fields.kennzeichen}</>}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={handleReset}>
                Neuen Auftrag anlegen
              </Button>
              <a href="#/">
                <Button variant="outline" className="w-full sm:w-auto">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1 und 2.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
