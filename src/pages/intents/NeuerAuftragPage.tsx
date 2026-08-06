/**
 * Neuer Auftrag — 3-Schritt-Wizard.
 * Steps: 1) Kunde wählen oder neu anlegen → 2) Fahrzeug des Kunden wählen oder neu anlegen →
 *        3) Auftragsdetails erfassen & Auftrag anlegen.
 * Reads: kunden, fahrzeuge, mitarbeiter, auftraege. Writes: auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { IconUser, IconCar, IconClipboardList, IconCheck, IconUsers } from '@tabler/icons-react';

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Details' },
];

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, auftraege, fetchAll, loading, error } = useDashboardData();

  // Wizard navigation
  const [step, setStep] = useState(1);

  // Step 1 – Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [neuerVorname, setNeuerVorname] = useState('');
  const [neuerNachname, setNeuerNachname] = useState('');
  const [neueTelefon, setNeueTelefon] = useState('');
  const [neueEmail, setNeueEmail] = useState('');

  // Step 2 – Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [neuesKennzeichen, setNeuesKennzeichen] = useState('');
  const [neueMarke, setNeueMarke] = useState('');
  const [neuesModell, setNeuesModell] = useState('');
  const [neuerKilometerstand, setNeuerKilometerstand] = useState('');

  // Step 3 – Auftragsdetails
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);

  // --- Step 1: Kunde ---
  const kundeItems = (kunden as Kunden[]).map(k => {
    const auftragCount = (auftraege ?? []).filter(a => extractRecordId(a.fields.kunde) === k.record_id).length;
    return {
      id: k.record_id,
      title: [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)',
      subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
      icon: <IconUser size={20} className="text-primary" />,
      stats: [{ label: 'Aufträge', value: auftragCount }],
    };
  });

  const handleKundeSelect = (id: string) => {
    setSelectedKundeId(id);
    setSelectedFahrzeugId(null);
    setStep(2);
  };

  const handleKundeCreate = async () => {
    if (!neuerNachname.trim()) return;
    const created = await LivingAppsService.createKundenEntry({
      vorname: neuerVorname,
      nachname: neuerNachname,
      telefon: neueTelefon,
      email: neueEmail,
    });
    await fetchAll();
    setShowKundeCreate(false);
    setNeuerVorname('');
    setNeuerNachname('');
    setNeueTelefon('');
    setNeueEmail('');
    setSelectedKundeId(created.record_id);
    setSelectedFahrzeugId(null);
    setStep(2);
  };

  // --- Step 2: Fahrzeug ---
  const fahrzeugeDeKunden = (fahrzeuge as Fahrzeuge[]).filter(
    f => extractRecordId(f.fields.kunde) === selectedKundeId
  );

  const fahrzeugItems = fahrzeugeDeKunden.map(f => ({
    id: f.record_id,
    title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · ') || '(Kein Kennzeichen)',
    subtitle: f.fields.marke ? `${f.fields.marke}${f.fields.modell ? ' ' + f.fields.modell : ''}` : undefined,
    icon: <IconCar size={20} className="text-primary" />,
    stats: [{ label: 'km', value: f.fields.kilometerstand != null ? f.fields.kilometerstand.toLocaleString('de-DE') : '–' }],
  }));

  const handleFahrzeugSelect = (id: string) => {
    setSelectedFahrzeugId(id);
    setStep(3);
  };

  const handleFahrzeugCreate = async () => {
    if (!neuesKennzeichen.trim() || !selectedKundeId) return;
    const payload: Fahrzeuge['fields'] = {
      kennzeichen: neuesKennzeichen,
      marke: neueMarke || undefined,
      modell: neuesModell || undefined,
      kilometerstand: neuerKilometerstand ? Number(neuerKilometerstand) : undefined,
      kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
    };
    const created = await LivingAppsService.createFahrzeugeEntry(payload);
    await fetchAll();
    setShowFahrzeugCreate(false);
    setNeuesKennzeichen('');
    setNeueMarke('');
    setNeuesModell('');
    setNeuerKilometerstand('');
    setSelectedFahrzeugId(created.record_id);
    setStep(3);
  };

  // --- Step 3: Auftrag anlegen ---
  const auftragsnummer = `AU-${format(new Date(), 'yyyy-MM-dd')}-${(auftraege ?? []).length + 1}`;

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!selectedKundeId || !selectedFahrzeugId || !arbeitsbeschreibung.trim()) return;

    // Idempotency guard: if already created, skip re-create
    let auftragId = createdAuftragId;
    if (auftragId) return; // already done

    setSubmitting(true);
    setSubmitError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      const created = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer,
        eingangsdatum,
        status: 'offen',
        arbeitsbeschreibung,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? Number(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
      });
      setCreatedAuftragId(created.record_id);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setArbeitsbeschreibung('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setArbeitszeitStunden('');
    setErsatzteile('');
    setSelectedMitarbeiter(new Set());
    setInterneNotizen('');
    setCreatedAuftragId(null);
    setSubmitError(null);
    setShowKundeCreate(false);
    setShowFahrzeugCreate(false);
  };

  // Resolve selected kunde for display
  const selectedKunde = selectedKundeId
    ? (kunden as Kunden[]).find(k => k.record_id === selectedKundeId)
    : null;

  // Resolve selected fahrzeug for display
  const selectedFahrzeug = selectedFahrzeugId
    ? (fahrzeuge as Fahrzeuge[]).find(f => f.record_id === selectedFahrzeugId)
    : null;

  const allSteps = [...WIZARD_STEPS, { label: 'Fertig' }];

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      subtitle="Werkstattauftrag in drei Schritten anlegen"
      steps={allSteps}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Kunde ─────────────────────────────────────────────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={kundeItems}
          onSelect={handleKundeSelect}
          searchPlaceholder="Kunden suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          emptyText="Keine Kunden gefunden"
          emptyIcon={<IconUser size={32} className="text-muted-foreground" />}
          createDialog={showKundeCreate ? (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <p className="text-sm font-medium">Neuen Kunden anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  value={neuerVorname}
                  onChange={e => setNeuerVorname(e.target.value)}
                  placeholder="Vorname"
                />
                <Input
                  value={neuerNachname}
                  onChange={e => setNeuerNachname(e.target.value)}
                  placeholder="Nachname *"
                />
                <Input
                  value={neueTelefon}
                  onChange={e => setNeueTelefon(e.target.value)}
                  placeholder="Telefon"
                  type="tel"
                />
                <Input
                  value={neueEmail}
                  onChange={e => setNeueEmail(e.target.value)}
                  placeholder="E-Mail"
                  type="email"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  disabled={!neuerNachname.trim()}
                  onClick={handleKundeCreate}
                  className="flex-1"
                >
                  Anlegen &amp; weiter
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setShowKundeCreate(false)}
                >
                  Abbrechen
                </Button>
              </div>
            </div>
          ) : null}
        />
      )}

      {/* ── Step 2: Fahrzeug ──────────────────────────────────────────────── */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            {selectedKunde && (
              <div className="rounded-xl bg-secondary px-4 py-2 text-sm text-muted-foreground flex items-center gap-2">
                <IconUser size={16} />
                <span>Kunde: <strong className="text-foreground">{[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ')}</strong></span>
              </div>
            )}
            <EntitySelectStep
              items={fahrzeugItems}
              onSelect={handleFahrzeugSelect}
              searchPlaceholder="Fahrzeug suchen …"
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              emptyIcon={<IconCar size={32} className="text-muted-foreground" />}
              createDialog={showFahrzeugCreate ? (
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                  <p className="text-sm font-medium">Neues Fahrzeug anlegen</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={neuesKennzeichen}
                      onChange={e => setNeuesKennzeichen(e.target.value)}
                      placeholder="Kennzeichen * (z. B. M-AB 1234)"
                    />
                    <Input
                      value={neueMarke}
                      onChange={e => setNeueMarke(e.target.value)}
                      placeholder="Marke (z. B. VW)"
                    />
                    <Input
                      value={neuesModell}
                      onChange={e => setNeuesModell(e.target.value)}
                      placeholder="Modell (z. B. Golf)"
                    />
                    <Input
                      value={neuerKilometerstand}
                      onChange={e => setNeuerKilometerstand(e.target.value)}
                      placeholder="Kilometerstand"
                      type="number"
                      min={0}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      disabled={!neuesKennzeichen.trim()}
                      onClick={handleFahrzeugCreate}
                      className="flex-1"
                    >
                      Anlegen &amp; weiter
                    </Button>
                    <Button
                      variant="outline"
                      onClick={() => setShowFahrzeugCreate(false)}
                    >
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : null}
            />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Auftragsdetails ────────────────────────────────────────── */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Context summary */}
            <div className="rounded-xl bg-secondary px-4 py-3 text-sm text-muted-foreground space-y-1">
              {selectedKunde && (
                <div className="flex items-center gap-2">
                  <IconUser size={15} />
                  <span>Kunde: <strong className="text-foreground">{[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ')}</strong></span>
                </div>
              )}
              {selectedFahrzeug && (
                <div className="flex items-center gap-2">
                  <IconCar size={15} />
                  <span>Fahrzeug: <strong className="text-foreground">{[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' · ')}</strong></span>
                </div>
              )}
              <div className="flex items-center gap-2">
                <IconClipboardList size={15} />
                <span>Auftragsnummer: <strong className="text-foreground">{auftragsnummer}</strong> · Status: <strong className="text-foreground">Offen</strong></span>
              </div>
            </div>

            {/* Arbeitsbeschreibung */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Arbeitsbeschreibung *</label>
              <Textarea
                value={arbeitsbeschreibung}
                onChange={e => setArbeitsbeschreibung(e.target.value)}
                placeholder="Was soll durchgeführt werden?"
                rows={3}
              />
            </div>

            {/* Datums-Felder */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Eingangsdatum *</label>
                <Input
                  type="date"
                  value={eingangsdatum}
                  onChange={e => setEingangsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>
            </div>

            {/* Arbeitszeit + Ersatzteile */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  min={0}
                  step={0.5}
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 2.5"
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Ersatzteile</label>
                <Textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Teile auflisten …"
                  rows={2}
                />
              </div>
            </div>

            {/* Mitarbeiter – Mehrfachauswahl als Tiles */}
            <div className="space-y-2">
              <label className="text-sm font-medium flex items-center gap-1">
                <IconUsers size={15} />
                Mitarbeiter
              </label>
              {(mitarbeiter as Mitarbeiter[]).length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Mitarbeiter vorhanden.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(mitarbeiter as Mitarbeiter[]).map(m => {
                    const isSelected = selectedMitarbeiter.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`rounded-xl border px-3 py-2 text-left text-sm transition-colors w-full ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary font-medium'
                            : 'border-border bg-card text-foreground hover:bg-secondary'
                        }`}
                      >
                        <div className="font-medium truncate min-w-0">
                          {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                        </div>
                        {m.fields.position?.label && (
                          <div className="text-xs text-muted-foreground truncate min-w-0">{m.fields.position.label}</div>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedMitarbeiter.size > 0 && (
                <p className="text-xs text-muted-foreground">{selectedMitarbeiter.size} Mitarbeiter ausgewählt</p>
              )}
            </div>

            {/* Interne Notizen */}
            <div className="space-y-1">
              <label className="text-sm font-medium">Interne Notizen</label>
              <Textarea
                value={interneNotizen}
                onChange={e => setInterneNotizen(e.target.value)}
                placeholder="Nur intern sichtbar …"
                rows={2}
              />
            </div>

            {submitError && (
              <p className="text-sm text-destructive rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">{submitError}</p>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                onClick={handleSubmit}
                disabled={submitting || !arbeitsbeschreibung.trim()}
                className="flex-1"
              >
                {submitting ? 'Wird angelegt …' : 'Auftrag anlegen'}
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

      {/* ── Step 4: Fertig ────────────────────────────────────────────────── */}
      {step === 4 && (
        createdAuftragId ? (
          <div className="flex flex-col items-center text-center py-12 space-y-5">
            <div className="rounded-full bg-primary/10 p-4">
              <IconCheck size={40} className="text-primary" stroke={2} />
            </div>
            <div className="space-y-1">
              <h2 className="text-xl font-semibold">Auftrag angelegt!</h2>
              <p className="text-muted-foreground text-sm">
                Auftrag <strong>{auftragsnummer}</strong> wurde erfolgreich erstellt.
              </p>
              {selectedKunde && (
                <p className="text-muted-foreground text-sm">
                  Kunde: {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ')}
                  {selectedFahrzeug && <> · Fahrzeug: {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' ')}</>}
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row gap-3 w-full max-w-sm">
              <Button onClick={handleReset} className="flex-1">
                Neuen Auftrag anlegen
              </Button>
              <Button variant="outline" asChild className="flex-1">
                <a href="#/">Zurück zum Dashboard</a>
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
    </IntentWizardShell>
  );
}
