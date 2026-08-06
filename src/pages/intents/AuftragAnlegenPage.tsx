/**
 * Auftrag anlegen — 4-Schritt-Wizard.
 * Steps: 1) Kunde wählen → 2) Fahrzeug wählen (oder neu erfassen) →
 *        3) Mitarbeiter zuweisen → 4) Auftragsdetails + Bestätigen & anlegen.
 * Reads: kunden, fahrzeuge, mitarbeiter, auftraege.
 * Writes: fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import {
  IconCar,
  IconUser,
  IconUsers,
  IconClipboardList,
  IconPlus,
  IconCheck,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IntentWizardShell, clearIntentDraft } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useIntentSubmit } from '@/hooks/useIntentSubmit';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { undoToast } from '@/lib/polish';

const DRAFT_KEY = 'intent:auftrag-anlegen';
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

interface DraftState {
  selectedKundeId: string;
  selectedFahrzeugId: string;
  selectedMitarbeiterIds: string[];
  arbeitsbeschreibung: string;
  eingangsdatum: string;
  fertigstellungsdatum: string;
  ersatzteile: string;
  arbeitszeitStunden: string;
  interneNotizen: string;
}

const DEFAULT_DRAFT: DraftState = {
  selectedKundeId: '',
  selectedFahrzeugId: '',
  selectedMitarbeiterIds: [],
  arbeitsbeschreibung: '',
  eingangsdatum: format(new Date(), 'yyyy-MM-dd'),
  fertigstellungsdatum: '',
  ersatzteile: '',
  arbeitszeitStunden: '',
  interneNotizen: '',
};

export default function AuftragAnlegenPage() {
  const { kunden, fahrzeuge, mitarbeiter, auftraege, loading, error, fetchAll } = useDashboardData();
  const [step, setStep] = useState(1);
  const [state, setState] = useState<DraftState>(DEFAULT_DRAFT);
  const [newAuftragId, setNewAuftragId] = useState('');
  const [newAuftragNummer, setNewAuftragNummer] = useState('');

  // Fahrzeug-Neu-Erstellen Formularstate
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [neuesKennzeichen, setNeuesKennzeichen] = useState('');
  const [neueMarke, setNeueMarke] = useState('');
  const [neuesModell, setNeuesModell] = useState('');
  const [neuesBaujahr, setNeuesBaujahr] = useState('');
  const [neueKraftstoffart, setNeueKraftstoffart] = useState('');
  const [neueFahrgestellnummer, setNeueFahrgestellnummer] = useState('');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  const setField = <K extends keyof DraftState>(key: K, value: DraftState[K]) =>
    setState(prev => ({ ...prev, [key]: value }));

  // Abgeleitete Werte
  const selectedKunde = kunden.find(k => k.record_id === state.selectedKundeId) as Kunden | undefined;
  const selectedFahrzeug = fahrzeuge.find(f => f.record_id === state.selectedFahrzeugId) as Fahrzeuge | undefined;

  const kundeName = (k: Kunden) =>
    [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || k.record_id;

  const fahrzeugName = (f: Fahrzeuge) =>
    [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · ') || f.record_id;

  const mitarbeiterName = (m: Mitarbeiter) =>
    [m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || m.record_id;

  // Auftragsanzahl pro Kunde
  const auftraegePerKunde = (kundeId: string) =>
    auftraege.filter(a => extractRecordId(a.fields.kunde) === kundeId).length;

  // Aufträge von heute für laufende Nummer
  const todayStr = format(new Date(), 'yyyy-MM-dd');
  const auftragehHeute = auftraege.filter(a => a.fields.eingangsdatum === todayStr).length;
  const auftragsnummer = `AU-${format(new Date(), 'yyyy-MM-dd')}-${String(auftragehHeute + 1).padStart(3, '0')}`;

  // Gefilterte Fahrzeuge für ausgewählten Kunden
  const kundenFahrzeuge = fahrzeuge.filter(
    f => extractRecordId(f.fields.kunde) === state.selectedKundeId
  );

  // Ausgewählte Mitarbeiter-Namen
  const selectedMitarbeiterNames = state.selectedMitarbeiterIds
    .map(id => mitarbeiter.find(m => m.record_id === id))
    .filter(Boolean)
    .map(m => mitarbeiterName(m!))
    .join(', ');

  const toggleMitarbeiter = (id: string) => {
    const current = state.selectedMitarbeiterIds;
    if (current.includes(id)) {
      const removed = mitarbeiter.find(m => m.record_id === id)!;
      setField('selectedMitarbeiterIds', current.filter(i => i !== id));
      undoToast(
        `${mitarbeiterName(removed)} entfernt`,
        () => setField('selectedMitarbeiterIds', [...current])
      );
    } else {
      setField('selectedMitarbeiterIds', [...current, id]);
    }
  };

  // Submit
  const { submit, submitting, error: submitError, done, result, reset } = useIntentSubmit(async () => {
    const mitarbeiterUrls = state.selectedMitarbeiterIds.map(id =>
      createRecordUrl(APP_IDS.MITARBEITER, id)
    );

    const auftrag = await LivingAppsService.createAuftraegeEntry({
      auftragsnummer,
      eingangsdatum: state.eingangsdatum,
      fertigstellungsdatum: state.fertigstellungsdatum || undefined,
      status: 'offen',
      arbeitsbeschreibung: state.arbeitsbeschreibung,
      ersatzteile: state.ersatzteile || undefined,
      arbeitszeit_stunden: state.arbeitszeitStunden ? Number(state.arbeitszeitStunden) : undefined,
      interne_notizen: state.interneNotizen || undefined,
      kunde: createRecordUrl(APP_IDS.KUNDEN, state.selectedKundeId),
      fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, state.selectedFahrzeugId),
      mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
    });

    setNewAuftragId(auftrag.record_id);
    setNewAuftragNummer(auftragsnummer);
    clearIntentDraft(DRAFT_KEY);
    return auftrag;
  });

  const handleConfirm = async () => {
    if (await submit()) setStep(5);
  };

  const resetWizard = () => {
    setState(DEFAULT_DRAFT);
    setNewAuftragId('');
    setNewAuftragNummer('');
    reset();
    setStep(1);
  };

  const answers = [
    ...(step > 1 && selectedKunde
      ? [{ label: 'Kunde', value: kundeName(selectedKunde) }]
      : []),
    ...(step > 2 && selectedFahrzeug
      ? [{ label: 'Fahrzeug', value: fahrzeugName(selectedFahrzeug) }]
      : []),
    ...(step > 3 && state.selectedMitarbeiterIds.length > 0
      ? [{ label: 'Mitarbeiter', value: selectedMitarbeiterNames }]
      : []),
  ];

  return (
    <IntentWizardShell
      title="Auftrag anlegen"
      subtitle="Neuen Werkstattauftrag in 4 Schritten erfassen"
      steps={[
        { label: 'Kunde' },
        { label: 'Fahrzeug' },
        { label: 'Mitarbeiter' },
        { label: 'Details' },
        { label: 'Fertig' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
      intro={{
        description: 'Legt einen neuen Werkstattauftrag an — Kunde und Fahrzeug zuordnen, Mitarbeiter zuweisen und Auftragsdetails erfassen.',
        requirements: ['Kundendaten', 'Fahrzeugdaten', 'Verfügbare Mitarbeiter'],
      }}
      answers={answers.length > 0 ? answers : undefined}
      draftKey={DRAFT_KEY}
      draft={state}
      onDraftRestore={(d) => setState(d as DraftState)}
    >
      {/* ── Schritt 1: Kunde wählen ── */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map(k => ({
            id: k.record_id,
            title: kundeName(k),
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
            stats: [
              { label: 'Aufträge', value: auftraegePerKunde(k.record_id) },
            ],
          }))}
          onSelect={(id) => {
            setField('selectedKundeId', id);
            setField('selectedFahrzeugId', '');
            setStep(2);
          }}
          searchPlaceholder="Kunde suchen …"
          emptyText="Kein Kunde gefunden"
        />
      )}

      {/* ── Schritt 2: Fahrzeug wählen ── */}
      {step === 2 && (
        <>
          {!state.selectedKundeId && (
            <div className="text-center py-8 space-y-3">
              <p className="text-muted-foreground">Kein Kunde ausgewählt.</p>
              <Button variant="outline" onClick={() => setStep(1)}>Zurück zu Schritt 1</Button>
            </div>
          )}
          {state.selectedKundeId && (
            <>
              <EntitySelectStep
                items={kundenFahrzeuge.map(f => ({
                  id: f.record_id,
                  title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · '),
                  subtitle: [
                    f.fields.baujahr ? `Bj. ${f.fields.baujahr}` : undefined,
                    f.fields.kraftstoffart?.label,
                  ].filter(Boolean).join(' · '),
                  icon: <IconCar size={20} className="text-primary" />,
                  stats: [
                    { label: 'km-Stand', value: f.fields.kilometerstand != null ? `${f.fields.kilometerstand.toLocaleString('de-DE')} km` : '–' },
                  ],
                }))}
                onSelect={(id) => {
                  setField('selectedFahrzeugId', id);
                  setShowFahrzeugCreate(false);
                  setStep(3);
                }}
                createLabel="Neues Fahrzeug erfassen"
                onCreateNew={() => setShowFahrzeugCreate(true)}
                searchPlaceholder="Fahrzeug suchen …"
                emptyText={`Keine Fahrzeuge für ${kundeName(selectedKunde!)} vorhanden`}
                createDialog={showFahrzeugCreate ? (
                  <div className="rounded-2xl border bg-card p-4 space-y-3">
                    <p className="text-sm font-medium">Neues Fahrzeug für {kundeName(selectedKunde!)}</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="kennzeichen">Kennzeichen *</Label>
                        <Input
                          id="kennzeichen"
                          value={neuesKennzeichen}
                          onChange={e => setNeuesKennzeichen(e.target.value)}
                          placeholder="z. B. M-AB 1234"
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
                          max={new Date().getFullYear() + 1}
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="kraftstoffart">Kraftstoffart</Label>
                        <Select value={neueKraftstoffart} onValueChange={setNeueKraftstoffart}>
                          <SelectTrigger id="kraftstoffart">
                            <SelectValue placeholder="Kraftstoffart wählen" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Keine Angabe</SelectItem>
                            {KRAFTSTOFF_OPTIONS.map(o => (
                              <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fahrgestellnummer">Fahrgestellnummer</Label>
                        <Input
                          id="fahrgestellnummer"
                          value={neueFahrgestellnummer}
                          onChange={e => setNeueFahrgestellnummer(e.target.value)}
                          placeholder="VIN (optional)"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button
                        disabled={!neuesKennzeichen || !neueMarke || !neuesModell || fahrzeugCreating}
                        onClick={async () => {
                          setFahrzeugCreating(true);
                          try {
                            const created = await LivingAppsService.createFahrzeugeEntry({
                              kennzeichen: neuesKennzeichen,
                              marke: neueMarke,
                              modell: neuesModell,
                              baujahr: neuesBaujahr ? Number(neuesBaujahr) : undefined,
                              kraftstoffart: neueKraftstoffart && neueKraftstoffart !== 'none' ? neueKraftstoffart : undefined,
                              fahrgestellnummer: neueFahrgestellnummer || undefined,
                              kunde: createRecordUrl(APP_IDS.KUNDEN, state.selectedKundeId),
                            });
                            await fetchAll();
                            setField('selectedFahrzeugId', created.record_id);
                            setShowFahrzeugCreate(false);
                            setNeuesKennzeichen('');
                            setNeueMarke('');
                            setNeuesModell('');
                            setNeuesBaujahr('');
                            setNeueKraftstoffart('');
                            setNeueFahrgestellnummer('');
                            setStep(3);
                          } finally {
                            setFahrzeugCreating(false);
                          }
                        }}
                      >
                        <IconPlus size={16} stroke={2} className="mr-1" />
                        {fahrzeugCreating ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                      </Button>
                      <Button variant="outline" onClick={() => setShowFahrzeugCreate(false)}>
                        Abbrechen
                      </Button>
                    </div>
                  </div>
                ) : undefined}
              />
              {state.selectedFahrzeugId && !showFahrzeugCreate && (
                <div className="mt-4 flex justify-end">
                  <Button onClick={() => setStep(3)}>
                    Weiter zu Schritt 3
                  </Button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ── Schritt 3: Mitarbeiter zuweisen ── */}
      {step === 3 && (
        <div className="space-y-4">
          {!state.selectedFahrzeugId && (
            <div className="text-center py-8 space-y-3">
              <p className="text-muted-foreground">Kein Fahrzeug ausgewählt.</p>
              <Button variant="outline" onClick={() => setStep(2)}>Zurück zu Schritt 2</Button>
            </div>
          )}
          {state.selectedFahrzeugId && (
            <>
              <div className="space-y-1">
                <h2 className="text-lg font-semibold">
                  Wer arbeitet am Auftrag für {selectedKunde ? kundeName(selectedKunde) : ''}?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Mindestens 1 Mitarbeiter auswählen. Mehrfachauswahl möglich.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {mitarbeiter.map(m => {
                  const isSelected = state.selectedMitarbeiterIds.includes(m.record_id);
                  return (
                    <button
                      key={m.record_id}
                      type="button"
                      onClick={() => toggleMitarbeiter(m.record_id)}
                      className={[
                        'flex items-center gap-3 rounded-2xl border p-3 text-left transition-colors w-full',
                        isSelected
                          ? 'border-primary bg-primary/10 text-foreground'
                          : 'border-border bg-card hover:bg-secondary',
                      ].join(' ')}
                    >
                      <div className={[
                        'flex-shrink-0 rounded-full w-8 h-8 flex items-center justify-center',
                        isSelected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground',
                      ].join(' ')}>
                        {isSelected ? <IconCheck size={16} stroke={2} /> : <IconUsers size={16} stroke={2} />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium truncate">{mitarbeiterName(m)}</p>
                        {m.fields.position?.label && (
                          <p className="text-xs text-muted-foreground truncate">{m.fields.position.label}</p>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {mitarbeiter.length === 0 && (
                <p className="text-center text-muted-foreground py-6">Keine Mitarbeiter vorhanden.</p>
              )}

              <div className="flex justify-between items-center pt-2">
                <p className="text-sm text-muted-foreground">
                  {state.selectedMitarbeiterIds.length === 0
                    ? 'Noch niemand ausgewählt'
                    : `${state.selectedMitarbeiterIds.length} Mitarbeiter ausgewählt`}
                </p>
                <Button
                  disabled={state.selectedMitarbeiterIds.length === 0}
                  onClick={() => setStep(4)}
                >
                  Weiter zu Schritt 4
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Schritt 4: Auftragsdetails ── */}
      {step === 4 && !done && (
        <>
          {!state.selectedFahrzeugId && (
            <div className="text-center py-8 space-y-3">
              <p className="text-muted-foreground">Bitte erst Fahrzeug auswählen.</p>
              <Button variant="outline" onClick={() => setStep(2)}>Zurück zu Schritt 2</Button>
            </div>
          )}
          {state.selectedFahrzeugId && (
            <div className="space-y-5">
              <div className="rounded-2xl border bg-secondary/40 p-4 space-y-1">
                <p className="text-xs text-muted-foreground">Auftrag</p>
                <p className="font-semibold">{auftragsnummer}</p>
                <p className="text-xs text-muted-foreground">Status „Offen" · Eingangsdatum {state.eingangsdatum}</p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="arbeitsbeschreibung">Arbeitsbeschreibung *</Label>
                  <Textarea
                    id="arbeitsbeschreibung"
                    value={state.arbeitsbeschreibung}
                    onChange={e => setField('arbeitsbeschreibung', e.target.value)}
                    placeholder={`Was soll am Fahrzeug von ${selectedKunde ? kundeName(selectedKunde) : ''} erledigt werden?`}
                    rows={3}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="eingangsdatum">Eingangsdatum *</Label>
                    <Input
                      id="eingangsdatum"
                      type="date"
                      value={state.eingangsdatum}
                      onChange={e => setField('eingangsdatum', e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="fertigstellungsdatum">Gewünschtes Fertigstellungsdatum</Label>
                    <Input
                      id="fertigstellungsdatum"
                      type="date"
                      value={state.fertigstellungsdatum}
                      onChange={e => setField('fertigstellungsdatum', e.target.value)}
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="ersatzteile">Benötigte Ersatzteile</Label>
                  <Textarea
                    id="ersatzteile"
                    value={state.ersatzteile}
                    onChange={e => setField('ersatzteile', e.target.value)}
                    placeholder="Teile-Nummern oder Beschreibung (optional)"
                    rows={2}
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Geschätzte Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    min={0}
                    step={0.5}
                    value={state.arbeitszeitStunden}
                    onChange={e => setField('arbeitszeitStunden', e.target.value)}
                    placeholder="z. B. 2.5"
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="interne_notizen">Interne Notizen</Label>
                  <Textarea
                    id="interne_notizen"
                    value={state.interneNotizen}
                    onChange={e => setField('interneNotizen', e.target.value)}
                    placeholder="Nur intern sichtbar (optional)"
                    rows={2}
                  />
                </div>
              </div>

              <SummaryStep
                items={[
                  { label: 'Kunde', value: selectedKunde ? kundeName(selectedKunde) : '–', step: 1 },
                  { label: 'Fahrzeug', value: selectedFahrzeug ? fahrzeugName(selectedFahrzeug) : '–', step: 2 },
                  {
                    label: 'Mitarbeiter',
                    value: selectedMitarbeiterNames || '–',
                    step: 3,
                  },
                  { label: 'Arbeitsbeschreibung', value: state.arbeitsbeschreibung || '–', step: 4 },
                  { label: 'Eingangsdatum', value: state.eingangsdatum },
                  ...(state.fertigstellungsdatum ? [{ label: 'Fertigstellung bis', value: state.fertigstellungsdatum }] : []),
                  { label: 'Auftragsnummer', value: auftragsnummer },
                  { label: 'Status', value: 'Offen' },
                ]}
                onEdit={setStep}
                whatHappensNext="Der Auftrag wird angelegt und steht dem Werkstatt-Team sofort zur Verfügung."
                confirmLabel="Auftrag anlegen"
                onConfirm={handleConfirm}
                submitting={submitting}
                error={submitError}
              />
            </div>
          )}
        </>
      )}

      {/* ── Schritt 5: Erfolg ── */}
      {step === 5 && (
        <SuccessStep
          title={`Auftrag ${newAuftragNummer || auftragsnummer} angelegt`}
          details={[
            `Kunde: ${selectedKunde ? kundeName(selectedKunde) : '–'}`,
            `Fahrzeug: ${selectedFahrzeug ? fahrzeugName(selectedFahrzeug) : '–'}`,
            `${state.selectedMitarbeiterIds.length} Mitarbeiter zugewiesen`,
            'Status „Offen" gesetzt',
          ]}
          actions={[
            {
              label: 'Rechnung erstellen',
              href: `#/intents/auftrag-abschliessen?auftragId=${newAuftragId ?? result?.record_id ?? ''}`,
            },
            {
              label: 'Weiteren Auftrag anlegen',
              onClick: resetWizard,
              icon: <IconClipboardList size={16} stroke={2} />,
            },
            { label: 'Zurück zum Dashboard', href: '#/' },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
