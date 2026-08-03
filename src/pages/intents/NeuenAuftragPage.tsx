/**
 * Neuen Auftrag anlegen — 4-Schritt-Wizard.
 * Steps: 1) Kunde wählen → 2) Fahrzeug wählen (gefiltert nach Kunde) → 3) Auftrag anlegen → 4) Fertig.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IconCar, IconUser, IconClipboardList, IconCheck, IconPlus } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

export default function NeuenAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard step
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showCreateKunde, setShowCreateKunde] = useState(false);
  const [neuerKundeVorname, setNeuerKundeVorname] = useState('');
  const [neuerKundeNachname, setNeuerKundeNachname] = useState('');
  const [neuerKundeTelefon, setNeuerKundeTelefon] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [neuesFahrzeugKennzeichen, setNeuesFahrzeugKennzeichen] = useState('');
  const [neuesFahrzeugMarke, setNeuesFahrzeugMarke] = useState('');
  const [neuesFahrzeugModell, setNeuesFahrzeugModell] = useState('');
  const [neuesFahrzeugBaujahr, setNeuesFahrzeugBaujahr] = useState('');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Step 4 — Erfolg
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState<string | null>(null);

  // Derived data
  const kundenList = useMemo(() => Object.values(kunden as unknown as Record<string, Kunden>), [kunden]);
  const fahrzeugeList = useMemo(() => Object.values(fahrzeuge as unknown as Record<string, Fahrzeuge>), [fahrzeuge]);
  const mitarbeiterList = useMemo(() => Object.values(mitarbeiter as unknown as Record<string, Mitarbeiter>), [mitarbeiter]);

  const selectedKunde = kundenList.find(k => k.record_id === selectedKundeId) ?? null;

  const filteredFahrzeuge = useMemo(() => {
    if (!selectedKundeId) return [];
    return fahrzeugeList.filter(f => {
      const fKundeId = f.fields.kunde ? extractRecordId(f.fields.kunde) : null;
      return fKundeId === selectedKundeId;
    });
  }, [fahrzeugeList, selectedKundeId]);

  const selectedFahrzeug = fahrzeugeList.find(f => f.record_id === selectedFahrzeugId) ?? null;

  const handleKundeSelect = (id: string) => {
    setSelectedKundeId(id);
    setSelectedFahrzeugId(null);
    setStep(2);
  };

  const handleCreateKunde = async () => {
    if (!neuerKundeVorname || !neuerKundeNachname) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: neuerKundeVorname,
        nachname: neuerKundeNachname,
        telefon: neuerKundeTelefon || undefined,
      });
      await fetchAll();
      setShowCreateKunde(false);
      setNeuerKundeVorname('');
      setNeuerKundeNachname('');
      setNeuerKundeTelefon('');
      handleKundeSelect(created.record_id);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleFahrzeugSelect = (id: string) => {
    setSelectedFahrzeugId(id);
    setStep(3);
  };

  const handleCreateFahrzeug = async () => {
    if (!neuesFahrzeugKennzeichen || !selectedKundeId) return;
    setFahrzeugCreating(true);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: neuesFahrzeugKennzeichen,
        marke: neuesFahrzeugMarke || undefined,
        modell: neuesFahrzeugModell || undefined,
        baujahr: neuesFahrzeugBaujahr ? parseInt(neuesFahrzeugBaujahr, 10) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      });
      await fetchAll();
      setShowCreateFahrzeug(false);
      setNeuesFahrzeugKennzeichen('');
      setNeuesFahrzeugMarke('');
      setNeuesFahrzeugModell('');
      setNeuesFahrzeugBaujahr('');
      handleFahrzeugSelect(created.record_id);
    } finally {
      setFahrzeugCreating(false);
    }
  };

  const handleToggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSubmitAuftrag = async () => {
    if (!auftragsnummer || !eingangsdatum || !arbeitsbeschreibung || !selectedKundeId || !selectedFahrzeugId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );
      await LivingAppsService.createAuftraegeEntry({
        auftragsnummer,
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status: statusKey,
        arbeitsbeschreibung,
        ersatzteile: ersatzteile || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        interne_notizen: interneNotizen || undefined,
      });
      setCreatedAuftragsnummer(auftragsnummer);
      setStep(4);
    } catch (e) {
      setSubmitError('Auftrag konnte nicht angelegt werden. Bitte erneut versuchen.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setInterneNotizen('');
    setCreatedAuftragsnummer(null);
    setSubmitError(null);
  };

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Kunde, Fahrzeug und Auftragsdaten in einem Schritt erfassen"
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
      {/* Step 1 — Kunde wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={kundenList.map(k => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(kein Name)',
            subtitle: k.fields.telefon ?? k.fields.email ?? undefined,
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          searchPlaceholder="Kunde suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowCreateKunde(true)}
          createDialog={showCreateKunde && (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">Neuen Kunden anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="k-vorname">Vorname *</Label>
                  <Input
                    id="k-vorname"
                    value={neuerKundeVorname}
                    onChange={e => setNeuerKundeVorname(e.target.value)}
                    placeholder="Vorname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="k-nachname">Nachname *</Label>
                  <Input
                    id="k-nachname"
                    value={neuerKundeNachname}
                    onChange={e => setNeuerKundeNachname(e.target.value)}
                    placeholder="Nachname"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="k-telefon">Telefon</Label>
                <Input
                  id="k-telefon"
                  value={neuerKundeTelefon}
                  onChange={e => setNeuerKundeTelefon(e.target.value)}
                  placeholder="Telefonnummer"
                />
              </div>
              <div className="flex gap-2">
                <Button
                  onClick={handleCreateKunde}
                  disabled={!neuerKundeVorname || !neuerKundeNachname || kundeCreating}
                >
                  <IconPlus size={16} stroke={2} className="mr-1" />
                  {kundeCreating ? 'Wird angelegt …' : 'Anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setShowCreateKunde(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        />
      )}

      {/* Step 2 — Fahrzeug wählen */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-secondary px-4 py-2 text-sm text-muted-foreground">
              Kunde: <span className="font-medium text-foreground">
                {`${selectedKunde?.fields.vorname ?? ''} ${selectedKunde?.fields.nachname ?? ''}`.trim()}
              </span>
            </div>
            <EntitySelectStep
              items={filteredFahrzeuge.map(f => ({
                id: f.record_id,
                title: f.fields.kennzeichen ?? '(kein Kennzeichen)',
                subtitle: [f.fields.marke, f.fields.modell, f.fields.baujahr ? String(f.fields.baujahr) : undefined]
                  .filter(Boolean).join(' · ') || undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Noch kein Fahrzeug für diesen Kunden. Leg jetzt eines an."
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowCreateFahrzeug(true)}
              createDialog={showCreateFahrzeug && (
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                  <p className="text-sm font-medium text-foreground">Neues Fahrzeug anlegen</p>
                  <div className="space-y-1">
                    <Label htmlFor="f-kennzeichen">Kennzeichen *</Label>
                    <Input
                      id="f-kennzeichen"
                      value={neuesFahrzeugKennzeichen}
                      onChange={e => setNeuesFahrzeugKennzeichen(e.target.value)}
                      placeholder="z. B. M-AB 1234"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="f-marke">Marke</Label>
                      <Input
                        id="f-marke"
                        value={neuesFahrzeugMarke}
                        onChange={e => setNeuesFahrzeugMarke(e.target.value)}
                        placeholder="z. B. VW"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="f-modell">Modell</Label>
                      <Input
                        id="f-modell"
                        value={neuesFahrzeugModell}
                        onChange={e => setNeuesFahrzeugModell(e.target.value)}
                        placeholder="z. B. Golf"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="f-baujahr">Baujahr</Label>
                    <Input
                      id="f-baujahr"
                      type="number"
                      value={neuesFahrzeugBaujahr}
                      onChange={e => setNeuesFahrzeugBaujahr(e.target.value)}
                      placeholder="z. B. 2019"
                      min={1900}
                      max={new Date().getFullYear()}
                    />
                  </div>
                  <div className="flex gap-2">
                    <Button
                      onClick={handleCreateFahrzeug}
                      disabled={!neuesFahrzeugKennzeichen || fahrzeugCreating}
                    >
                      <IconPlus size={16} stroke={2} className="mr-1" />
                      {fahrzeugCreating ? 'Wird angelegt …' : 'Anlegen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowCreateFahrzeug(false)}>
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

      {/* Step 3 — Auftragsdetails */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Kontext-Banner */}
            <div className="rounded-xl bg-secondary px-4 py-2 space-y-0.5 text-sm">
              <div className="text-muted-foreground">
                Kunde: <span className="font-medium text-foreground">
                  {`${selectedKunde?.fields.vorname ?? ''} ${selectedKunde?.fields.nachname ?? ''}`.trim()}
                </span>
              </div>
              <div className="text-muted-foreground">
                Fahrzeug: <span className="font-medium text-foreground">
                  {[selectedFahrzeug?.fields.kennzeichen, selectedFahrzeug?.fields.marke, selectedFahrzeug?.fields.modell]
                    .filter(Boolean).join(' · ')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Auftragsnummer */}
              <div className="space-y-1">
                <Label htmlFor="auftragsnummer">Auftragsnummer *</Label>
                <Input
                  id="auftragsnummer"
                  value={auftragsnummer}
                  onChange={e => setAuftragsnummer(e.target.value)}
                  placeholder="z. B. AU-2026-001"
                />
              </div>

              {/* Status */}
              <div className="space-y-1">
                <Label htmlFor="status">Status *</Label>
                <Select value={statusKey} onValueChange={setStatusKey}>
                  <SelectTrigger id="status">
                    <SelectValue placeholder="Status wählen" />
                  </SelectTrigger>
                  <SelectContent>
                    {STATUS_OPTIONS.map(opt => (
                      <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Eingangsdatum */}
              <div className="space-y-1">
                <Label htmlFor="eingangsdatum">Eingangsdatum *</Label>
                <Input
                  id="eingangsdatum"
                  type="date"
                  value={eingangsdatum}
                  onChange={e => setEingangsdatum(e.target.value)}
                />
              </div>

              {/* Fertigstellungsdatum */}
              <div className="space-y-1">
                <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                <Input
                  id="fertigstellungsdatum"
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={e => setFertigstellungsdatum(e.target.value)}
                />
              </div>
            </div>

            {/* Arbeitsbeschreibung */}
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

            {/* Ersatzteile */}
            <div className="space-y-1">
              <Label htmlFor="ersatzteile">Ersatzteile</Label>
              <Textarea
                id="ersatzteile"
                value={ersatzteile}
                onChange={e => setErsatzteile(e.target.value)}
                placeholder="Benötigte Ersatzteile auflisten"
                rows={2}
              />
            </div>

            {/* Arbeitszeit */}
            <div className="space-y-1 max-w-xs">
              <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
              <Input
                id="arbeitszeit"
                type="number"
                min={0}
                step={0.5}
                value={arbeitszeitStunden}
                onChange={e => setArbeitszeitStunden(e.target.value)}
                placeholder="z. B. 2.5"
              />
            </div>

            {/* Mitarbeiter */}
            {mitarbeiterList.length > 0 && (
              <div className="space-y-2">
                <Label>Mitarbeiter zuweisen</Label>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {mitarbeiterList.map(m => {
                    const isSelected = selectedMitarbeiterIds.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => handleToggleMitarbeiter(m.record_id)}
                        className={`rounded-xl border p-3 text-left transition-colors ${
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground hover:bg-secondary'
                        }`}
                      >
                        <p className="text-sm font-medium truncate">
                          {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || '(kein Name)'}
                        </p>
                        {m.fields.position?.label && (
                          <p className="text-xs text-muted-foreground truncate">{m.fields.position.label}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
                {selectedMitarbeiterIds.size > 0 && (
                  <p className="text-xs text-muted-foreground">
                    {selectedMitarbeiterIds.size} Mitarbeiter{selectedMitarbeiterIds.size !== 1 ? '' : ''} ausgewählt
                  </p>
                )}
              </div>
            )}

            {/* Interne Notizen */}
            <div className="space-y-1">
              <Label htmlFor="interne-notizen">Interne Notizen</Label>
              <Textarea
                id="interne-notizen"
                value={interneNotizen}
                onChange={e => setInterneNotizen(e.target.value)}
                placeholder="Interne Hinweise für die Werkstatt"
                rows={2}
              />
            </div>

            {submitError && (
              <p className="text-sm text-destructive">{submitError}</p>
            )}

            <div className="flex flex-wrap gap-3">
              <Button
                onClick={handleSubmitAuftrag}
                disabled={!auftragsnummer || !eingangsdatum || !arbeitsbeschreibung || submitting}
              >
                <IconClipboardList size={16} stroke={2} className="mr-1" />
                {submitting ? 'Wird angelegt …' : 'Auftrag anlegen'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 4 — Fertig */}
      {step === 4 && (
        createdAuftragsnummer ? (
          <div className="flex flex-col items-center text-center py-10 space-y-6">
            <div className="rounded-full bg-primary/10 p-5">
              <IconCheck size={40} stroke={2} className="text-primary" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-foreground">Auftrag angelegt!</h2>
              <p className="text-muted-foreground text-sm max-w-sm">
                Auftragsnummer <span className="font-medium text-foreground">{createdAuftragsnummer}</span> wurde
                erfolgreich für{' '}
                <span className="font-medium text-foreground">
                  {`${selectedKunde?.fields.vorname ?? ''} ${selectedKunde?.fields.nachname ?? ''}`.trim()}
                </span>{' '}
                angelegt.
              </p>
              {selectedFahrzeug && (
                <p className="text-xs text-muted-foreground">
                  Fahrzeug: {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell]
                    .filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <Button onClick={handleReset}>
                <IconClipboardList size={16} stroke={2} className="mr-1" />
                Neuen Auftrag anlegen
              </Button>
              <a href="#/">
                <Button variant="outline">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
