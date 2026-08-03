/**
 * Auftrag anlegen — 3-Schritt-Wizard.
 * Steps: 1) Kunde wählen oder anlegen → 2) Fahrzeug wählen oder anlegen → 3) Auftrag anlegen.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IconCar, IconUser, IconClipboardList, IconCheck } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function AuftragAnlegenPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard step state
  const [step, setStep] = useState(1);

  // Step 1: Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showCreateKunde, setShowCreateKunde] = useState(false);
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2: Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzKilometerstand, setFzKilometerstand] = useState('');
  const [fzKraftstoffart, setFzKraftstoffart] = useState('none');
  const [fzCreating, setFzCreating] = useState(false);

  // Step 3: Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragsStatus, setAuftragsStatus] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [auftragCreating, setAuftragCreating] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);

  // Success state
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState('');

  // Filter fahrzeuge for selected kunde
  const kundenFahrzeuge = selectedKundeId
    ? fahrzeuge.filter((f: Fahrzeuge) => {
        if (!f.fields.kunde) return false;
        return extractRecordId(f.fields.kunde) === selectedKundeId;
      })
    : [];

  // Helpers
  const selectedKunde = kunden.find((k: Kunden) => k.record_id === selectedKundeId);
  const selectedFahrzeug = fahrzeuge.find((f: Fahrzeuge) => f.record_id === selectedFahrzeugId);

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Handlers
  const handleCreateKunde = async () => {
    if (!kundeVorname || !kundeNachname) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: kundeVorname,
        nachname: kundeNachname,
        telefon: kundeTelefon || undefined,
        email: kundeEmail || undefined,
      });
      await fetchAll();
      setShowCreateKunde(false);
      setKundeVorname('');
      setKundeNachname('');
      setKundeTelefon('');
      setKundeEmail('');
      setSelectedKundeId(created.record_id);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleCreateFahrzeug = async () => {
    if (!fzKennzeichen || !fzMarke || !fzModell || !selectedKundeId) return;
    setFzCreating(true);
    try {
      const payload: Record<string, unknown> = {
        kennzeichen: fzKennzeichen,
        marke: fzMarke,
        modell: fzModell,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      };
      if (fzBaujahr) payload.baujahr = Number(fzBaujahr);
      if (fzKilometerstand) payload.kilometerstand = Number(fzKilometerstand);
      if (fzKraftstoffart && fzKraftstoffart !== 'none') payload.kraftstoffart = fzKraftstoffart;
      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowCreateFahrzeug(false);
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      setFzBaujahr('');
      setFzKilometerstand('');
      setFzKraftstoffart('none');
      setSelectedFahrzeugId(created.record_id);
      setStep(3);
    } finally {
      setFzCreating(false);
    }
  };

  const handleCreateAuftrag = async () => {
    if (!auftragsnummer || !eingangsdatum || !selectedKundeId || !selectedFahrzeugId) return;
    if (createdAuftragId) return; // idempotency guard
    setAuftragCreating(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );
      const payload: Record<string, unknown> = {
        auftragsnummer,
        eingangsdatum,
        status: auftragsStatus,
        arbeitsbeschreibung,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile) payload.ersatzteile = ersatzteile;
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = Number(arbeitszeitStunden);
      if (interneNotizen) payload.interne_notizen = interneNotizen;
      if (mitarbeiterUrls.length > 0) payload.mitarbeiter = mitarbeiterUrls;

      const result = await LivingAppsService.createAuftraegeEntry(payload);
      setCreatedAuftragId(result.record_id);
      setCreatedAuftragsnummer(auftragsnummer);
      setStep(4);
    } catch (e) {
      setAuftragError(e instanceof Error ? e.message : 'Fehler beim Anlegen des Auftrags.');
    } finally {
      setAuftragCreating(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragsStatus(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setInterneNotizen('');
    setCreatedAuftragId(null);
    setCreatedAuftragsnummer('');
    setAuftragError(null);
  };

  return (
    <IntentWizardShell
      title="Auftrag anlegen"
      subtitle="Neuen Werkstattauftrag Schritt für Schritt erfassen"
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
      {/* Step 1: Kunde wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k: Kunden) => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(Kein Name)',
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={(id) => {
            setSelectedKundeId(id);
            setSelectedFahrzeugId(null);
            setStep(2);
          }}
          searchPlaceholder="Kunden suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowCreateKunde(true)}
          createDialog={showCreateKunde && (
            <div className="rounded-2xl border p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">Neuen Kunden anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="kunde-vorname">Vorname *</Label>
                  <Input
                    id="kunde-vorname"
                    value={kundeVorname}
                    onChange={e => setKundeVorname(e.target.value)}
                    placeholder="Vorname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-nachname">Nachname *</Label>
                  <Input
                    id="kunde-nachname"
                    value={kundeNachname}
                    onChange={e => setKundeNachname(e.target.value)}
                    placeholder="Nachname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-telefon">Telefon</Label>
                  <Input
                    id="kunde-telefon"
                    value={kundeTelefon}
                    onChange={e => setKundeTelefon(e.target.value)}
                    placeholder="Telefonnummer"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-email">E-Mail</Label>
                  <Input
                    id="kunde-email"
                    type="email"
                    value={kundeEmail}
                    onChange={e => setKundeEmail(e.target.value)}
                    placeholder="E-Mail-Adresse"
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button
                  disabled={!kundeVorname || !kundeNachname || kundeCreating}
                  onClick={handleCreateKunde}
                >
                  {kundeCreating ? 'Anlegen …' : 'Anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setShowCreateKunde(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        />
      )}

      {/* Step 2: Fahrzeug wählen */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground">
              Kunde: <span className="font-medium text-foreground">
                {selectedKunde ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim() : selectedKundeId}
              </span>
            </div>
            <EntitySelectStep
              items={kundenFahrzeuge.map((f: Fahrzeuge) => ({
                id: f.record_id,
                title: `${f.fields.kennzeichen ?? ''} — ${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim(),
                subtitle: [
                  f.fields.baujahr ? `Bj. ${f.fields.baujahr}` : null,
                  f.fields.kilometerstand ? `${f.fields.kilometerstand.toLocaleString('de-DE')} km` : null,
                  f.fields.kraftstoffart?.label,
                ].filter(Boolean).join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={(id) => {
                setSelectedFahrzeugId(id);
                setStep(3);
              }}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Kein Fahrzeug für diesen Kunden gefunden."
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowCreateFahrzeug(true)}
              createDialog={showCreateFahrzeug && (
                <div className="rounded-2xl border p-4 space-y-3">
                  <p className="text-sm font-medium text-foreground">Neues Fahrzeug anlegen</p>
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
                        max={2099}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-km">Kilometerstand</Label>
                      <Input
                        id="fz-km"
                        type="number"
                        value={fzKilometerstand}
                        onChange={e => setFzKilometerstand(e.target.value)}
                        placeholder="z. B. 85000"
                        min={0}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                      <Select value={fzKraftstoffart} onValueChange={setFzKraftstoffart}>
                        <SelectTrigger id="fz-kraftstoff">
                          <SelectValue placeholder="Kraftstoff wählen" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">— Keine Angabe —</SelectItem>
                          {KRAFTSTOFF_OPTIONS.map(o => (
                            <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      disabled={!fzKennzeichen || !fzMarke || !fzModell || fzCreating}
                      onClick={handleCreateFahrzeug}
                    >
                      {fzCreating ? 'Anlegen …' : 'Anlegen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowCreateFahrzeug(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              )}
            />
            <Button variant="outline" onClick={() => setStep(1)}>
              ← Zurück zu Schritt 1
            </Button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Auftrag anlegen */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Context summary */}
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 text-sm text-muted-foreground space-y-1">
              <div>
                Kunde: <span className="font-medium text-foreground">
                  {selectedKunde ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim() : selectedKundeId}
                </span>
              </div>
              <div>
                Fahrzeug: <span className="font-medium text-foreground">
                  {selectedFahrzeug
                    ? `${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                    : selectedFahrzeugId}
                </span>
              </div>
            </div>

            <div className="rounded-2xl border p-5 space-y-4">
              <p className="text-sm font-medium text-foreground flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary" />
                Auftragsdetails
              </p>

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
                  <Label htmlFor="status">Status *</Label>
                  <Select value={auftragsStatus} onValueChange={setAuftragsStatus}>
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
                  <Label htmlFor="eingangsdatum">Eingangsdatum *</Label>
                  <Input
                    id="eingangsdatum"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                  <Input
                    id="fertigstellungsdatum"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z. B. 3.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="arbeitsbeschreibung">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="arbeitsbeschreibung"
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Was soll gemacht werden?"
                  rows={3}
                />
              </div>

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

              {/* Mitarbeiter multi-select */}
              <div className="space-y-2">
                <Label>Mitarbeiter zuweisen</Label>
                {mitarbeiter.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Keine Mitarbeiter verfügbar.</p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mitarbeiter.map((m: Mitarbeiter) => {
                      const isSelected = selectedMitarbeiterIds.has(m.record_id);
                      return (
                        <button
                          key={m.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(m.record_id)}
                          className={`w-full text-left rounded-xl border px-4 py-3 transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/10 text-foreground'
                              : 'border-border bg-card text-foreground hover:border-primary/50'
                          }`}
                        >
                          <div className="font-medium text-sm truncate">
                            {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || '(Kein Name)'}
                          </div>
                          {m.fields.position?.label && (
                            <div className="text-xs text-muted-foreground truncate">{m.fields.position.label}</div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="space-y-1">
                <Label htmlFor="interne-notizen">Interne Notizen</Label>
                <Textarea
                  id="interne-notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Nur intern sichtbar …"
                  rows={2}
                />
              </div>

              {auftragError && (
                <p className="text-sm text-destructive">{auftragError}</p>
              )}

              <div className="flex gap-2 pt-2">
                <Button
                  disabled={!auftragsnummer || !eingangsdatum || !arbeitsbeschreibung || auftragCreating}
                  onClick={handleCreateAuftrag}
                >
                  {auftragCreating ? 'Anlegen …' : 'Auftrag anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setStep(2)}>
                  ← Zurück
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1 und 2.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 4: Fertig */}
      {step === 4 && (
        createdAuftragId ? (
          <div className="space-y-5">
            <div className="rounded-2xl border bg-card p-6 space-y-4">
              <div className="flex items-center gap-3">
                <div className="rounded-full bg-primary/10 p-2">
                  <IconCheck size={24} className="text-primary" />
                </div>
                <div>
                  <p className="font-semibold text-foreground">Auftrag erfolgreich angelegt</p>
                  <p className="text-sm text-muted-foreground">Der Werkstattauftrag wurde gespeichert.</p>
                </div>
              </div>

              <div className="rounded-xl border bg-secondary/30 p-4 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Auftragsnummer</span>
                  <span className="font-medium text-foreground">{createdAuftragsnummer}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Kunde</span>
                  <span className="font-medium text-foreground">
                    {selectedKunde ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim() : '—'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fahrzeug</span>
                  <span className="font-medium text-foreground">
                    {selectedFahrzeug
                      ? `${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                      : '—'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-muted-foreground">Status</span>
                  <StatusBadge statusKey={auftragsStatus} label={STATUS_OPTIONS.find(o => o.key === auftragsStatus)?.label} />
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Eingangsdatum</span>
                  <span className="font-medium text-foreground">{eingangsdatum}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button onClick={handleReset}>
                Neuen Auftrag anlegen
              </Button>
              <a href="#/">
                <Button variant="outline" className="w-full sm:w-auto">
                  Zurück zum Dashboard
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht einen abgeschlossenen Auftrag aus Schritt 3.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
