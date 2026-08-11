/**
 * Werkstattaufnahme — 4-Schritt-Wizard.
 * Steps: 1) Kunde wählen → 2) Fahrzeug wählen (oder neu anlegen) → 3) Auftrag anlegen → 4) Prüfen & bestätigen → 5) Fertig.
 * Reads: kunden, fahrzeuge, auftraege, mitarbeiter. Writes: fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, SummaryStep, SuccessStep.
 */
import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconCheck,
  IconPlus,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { SummaryStep } from '@/components/blocks/SummaryStep';
import { SuccessStep } from '@/components/blocks/SuccessStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { useIntentSubmit } from '@/hooks/useIntentSubmit';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { undoToast } from '@/lib/polish';

import { makeT } from '@/i18n';

const tt = makeT({
  de: {
    kunde: 'Kunde',
    fahrzeug: 'Fahrzeug',
    auftrag: 'Auftrag',
    pruefen: 'Prüfen',
    fertig: 'Fertig',
    werkstattaufnahme: 'Werkstattaufnahme',
    kunde_fahrzeug_und_auftrag_in_ei: 'Kunde, Fahrzeug und Auftrag in einem Schritt anlegen',
    nimm_ein_fahrzeug_in_die_werksta: 'Nimm ein Fahrzeug in die Werkstatt auf: Wähle den Kunden, das Fahrzeug und erfasse die Arbeitsbeschreibung.',
    offene_auftraege: 'Offene Aufträge',
    kunde_suchen: 'Kunde suchen …',
    kein_kunde_gefunden: 'Kein Kunde gefunden.',
    kein_kunde_ausgewaehlt: 'Kein Kunde ausgewählt.',
    zurueck_zu_schritt_1: 'Zurück zu Schritt 1',
    bj: 'Bj. {p0}',
    kilometerstand: 'Kilometerstand',
    fahrzeug_suchen: 'Fahrzeug suchen …',
    kein_fahrzeug_fuer_gefunden: 'Kein Fahrzeug für {p0} gefunden.',
    neues_fahrzeug_anlegen: 'Neues Fahrzeug anlegen',
    neues_fahrzeug_fuer: 'Neues Fahrzeug für',
    kennzeichen: 'Kennzeichen *',
    marke: 'Marke *',
    modell: 'Modell *',
    baujahr: 'Baujahr',
    kraftstoffart: 'Kraftstoffart',
    kraftstoffart_waehlen: 'Kraftstoffart wählen …',
    wird_angelegt: 'Wird angelegt …',
    fahrzeug_anlegen: 'Fahrzeug anlegen',
    abbrechen: 'Abbrechen',
    kein_fahrzeug_ausgewaehlt: 'Kein Fahrzeug ausgewählt.',
    zurueck: 'Zurück',
    eingang: '· Eingang',
    status_offen: '· Status „Offen"',
    fuer: 'Für',
    arbeitsbeschreibung: 'Arbeitsbeschreibung *',
    was_soll_an_gemacht_werden: 'Was soll an {p0} gemacht werden?',
    fertigstellungsdatum: 'Fertigstellungsdatum',
    ersatzteile_materialien: 'Ersatzteile / Materialien',
    z_b_bremsbelaege_oelfilter: 'z. B. Bremsbeläge, Ölfilter …',
    geschaetzte_arbeitszeit_stunden: 'Geschätzte Arbeitszeit (Stunden)',
    mitarbeiter_zuweisen: 'Mitarbeiter zuweisen',
    mitarbeiter_ausgewaehlt: 'Mitarbeiter ausgewählt',
    weiter_zu_schritt_4_pruefen: 'Weiter zu Schritt 4: Prüfen',
    arbeitsbeschreibung_2: 'Arbeitsbeschreibung',
    geschaetzte_arbeitszeit: 'Geschätzte Arbeitszeit',
    mitarbeiter: 'Mitarbeiter',
    auftragsnummer: 'Auftragsnummer',
    eingangsdatum: 'Eingangsdatum',
    status: 'Status',
    auftrag_angelegt: 'Auftrag {p0} angelegt',
    kunde_2: 'Kunde: {p0}',
    fahrzeug_2: 'Fahrzeug: {p0}',
    mitarbeiter_zugewiesen: '{p0} Mitarbeiter zugewiesen',
    weiter_auftrag_abschliessen: 'Weiter: Auftrag abschließen',
    neue_werkstattaufnahme: 'Neue Werkstattaufnahme',
    zurueck_zum_dashboard: 'Zurück zum Dashboard',
    diesen_kunden: 'diesen Kunden',
    dem_fahrzeug: 'dem Fahrzeug',
  },
  en: {
    kunde: 'Kunde',
    fahrzeug: 'Fahrzeug',
    auftrag: 'Auftrag',
    pruefen: 'Prüfen',
    fertig: 'Fertig',
    werkstattaufnahme: 'Werkstattaufnahme',
    kunde_fahrzeug_und_auftrag_in_ei: 'Create customer, vehicle and order in one step',
    nimm_ein_fahrzeug_in_die_werksta: 'Check a vehicle into the workshop: Select the customer, the vehicle and enter the job description.',
    offene_auftraege: 'Open Orders',
    kunde_suchen: 'Search customer …',
    kein_kunde_gefunden: 'No customer found.',
    kein_kunde_ausgewaehlt: 'No customer selected.',
    zurueck_zu_schritt_1: 'Back to Step 1',
    bj: 'Year {p0}',
    kilometerstand: 'Mileage',
    fahrzeug_suchen: 'Search vehicle …',
    kein_fahrzeug_fuer_gefunden: 'No vehicle found for {p0}.',
    neues_fahrzeug_anlegen: 'Add new vehicle',
    neues_fahrzeug_fuer: 'New vehicle for',
    kennzeichen: 'License plate *',
    marke: 'Make *',
    modell: 'Model *',
    baujahr: 'Year of manufacture',
    kraftstoffart: 'Fuel type',
    kraftstoffart_waehlen: 'Select fuel type …',
    wird_angelegt: 'Creating …',
    fahrzeug_anlegen: 'Create vehicle',
    abbrechen: 'Cancel',
    kein_fahrzeug_ausgewaehlt: 'No vehicle selected.',
    zurueck: 'Back',
    eingang: '· Incoming',
    status_offen: '· Status "Open"',
    fuer: 'For',
    arbeitsbeschreibung: 'Work description *',
    was_soll_an_gemacht_werden: 'What should be done to {p0}?',
    fertigstellungsdatum: 'Completion date',
    ersatzteile_materialien: 'Spare parts / Materials',
    z_b_bremsbelaege_oelfilter: 'e.g. brake pads, oil filter …',
    geschaetzte_arbeitszeit_stunden: 'Estimated labor time (hours)',
    mitarbeiter_zuweisen: 'Assign employee',
    mitarbeiter_ausgewaehlt: 'Employee selected',
    weiter_zu_schritt_4_pruefen: 'Continue to Step 4: Review',
    arbeitsbeschreibung_2: 'Work description',
    geschaetzte_arbeitszeit: 'Estimated labor time',
    mitarbeiter: 'Mitarbeiter',
    auftragsnummer: 'Order number',
    eingangsdatum: 'Date received',
    status: 'Status',
    auftrag_angelegt: 'Order {p0} created',
    kunde_2: 'Customer: {p0}',
    fahrzeug_2: 'Vehicle: {p0}',
    mitarbeiter_zugewiesen: '{p0} employee(s) assigned',
    weiter_auftrag_abschliessen: 'Next: Complete Order',
    neue_werkstattaufnahme: 'New Workshop Intake',
    zurueck_zum_dashboard: 'Back to Dashboard',
    diesen_kunden: 'this customer',
    dem_fahrzeug: 'the vehicle',
  },
});

const KRAFT_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

const DRAFT_KEY = 'intent:werkstattaufnahme';

type WizardState = {
  kundeId: string;
  fahrzeugId: string;
  arbeitsbeschreibung: string;
  fertigstellungsdatum: string;
  ersatzteile: string;
  arbeitszeitStunden: string;
  mitarbeiterIds: string[];
};

const INITIAL_STATE: WizardState = {
  kundeId: '',
  fahrzeugId: '',
  arbeitsbeschreibung: '',
  fertigstellungsdatum: '',
  ersatzteile: '',
  arbeitszeitStunden: '',
  mitarbeiterIds: [],
};

function kundeName(k: Kunden): string {
  return [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || k.record_id;
}

function mitarbeiterName(m: Mitarbeiter): string {
  return [m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || m.record_id;
}

export default function WerkstattaufnahmePage() {
  const WIZARD_STEPS = [
  { label: tt('kunde') },
  { label: tt('fahrzeug') },
  { label: tt('auftrag') },
  { label: tt('pruefen') },
  { label: tt('fertig') },
];

  const { kunden, fahrzeuge, auftraege, mitarbeiter, fetchAll, loading, error } = useDashboardData();

  const [step, setStep] = useState(1);
  const [state, setState] = useState<WizardState>(INITIAL_STATE);

  // Fahrzeug-Erstellungsformular
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [newKennzeichen, setNewKennzeichen] = useState('');
  const [newMarke, setNewMarke] = useState('');
  const [newModell, setNewModell] = useState('');
  const [newBaujahr, setNewBaujahr] = useState('');
  const [newKraftKey, setNewKraftKey] = useState('none');
  const [creatingFahrzeug, setCreatingFahrzeug] = useState(false);

  const selectedKunde = useMemo(
    () => kunden.find((k) => k.record_id === state.kundeId) ?? null,
    [kunden, state.kundeId]
  );

  const selectedFahrzeug = useMemo(
    () => fahrzeuge.find((f) => f.record_id === state.fahrzeugId) ?? null,
    [fahrzeuge, state.fahrzeugId]
  );

  const kundenFahrzeuge = useMemo(
    () =>
      fahrzeuge.filter(
        (f) => state.kundeId && extractRecordId(f.fields.kunde) === state.kundeId
      ),
    [fahrzeuge, state.kundeId]
  );

  const auftragsnummer = useMemo(() => {
    const nr = String(auftraege.length + 1).padStart(3, '0');
    return `AU-${format(new Date(), 'yyyy-MM-dd')}-${nr}`;
  }, [auftraege.length]);

  const eingangsdatum = format(new Date(), 'yyyy-MM-dd');

  const selectedMitarbeiterNames = useMemo(
    () =>
      state.mitarbeiterIds
        .map((id) => mitarbeiter.find((m) => m.record_id === id))
        .filter((m): m is Mitarbeiter => !!m)
        .map(mitarbeiterName)
        .join(', '),
    [mitarbeiter, state.mitarbeiterIds]
  );

  const { submit, submitting, error: submitError, result, reset } = useIntentSubmit(
    async () => {
      const mitarbeiterUrls =
        state.mitarbeiterIds.length > 0
          ? state.mitarbeiterIds.map((id) =>
              createRecordUrl(APP_IDS.MITARBEITER, id)
            )
          : undefined;

      const auftrag = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer,
        eingangsdatum,
        status: 'offen',
        arbeitsbeschreibung: state.arbeitsbeschreibung,
        fertigstellungsdatum: state.fertigstellungsdatum || undefined,
        ersatzteile: state.ersatzteile || undefined,
        arbeitszeit_stunden: state.arbeitszeitStunden
          ? Number(state.arbeitszeitStunden)
          : undefined,
        mitarbeiter: mitarbeiterUrls,
        kunde: createRecordUrl(APP_IDS.KUNDEN, state.kundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, state.fahrzeugId),
      });

      return {
        auftragId: auftrag.record_id,
        auftragsnummer,
        kundeName: selectedKunde ? kundeName(selectedKunde) : '',
        fahrzeugLabel: selectedFahrzeug
          ? `${selectedFahrzeug.fields.kennzeichen ?? ''} ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
          : '',
      };
    },
    { draftKey: DRAFT_KEY }
  );

  function resetWizard() {
    setState(INITIAL_STATE);
    setStep(1);
    setShowCreateFahrzeug(false);
    setNewKennzeichen('');
    setNewMarke('');
    setNewModell('');
    setNewBaujahr('');
    setNewKraftKey('none');
    reset();
  }

  async function handleCreateFahrzeug() {
    if (!newKennzeichen || !newMarke || !newModell) return;
    setCreatingFahrzeug(true);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: newKennzeichen,
        marke: newMarke,
        modell: newModell,
        baujahr: newBaujahr ? Number(newBaujahr) : undefined,
        kraftstoffart: newKraftKey !== 'none' ? newKraftKey : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, state.kundeId),
      });
      await fetchAll();
      setState((s) => ({ ...s, fahrzeugId: created.record_id }));
      setShowCreateFahrzeug(false);
      setStep(3);
    } finally {
      setCreatingFahrzeug(false);
    }
  }

  function toggleMitarbeiter(id: string) {
    const prev = state.mitarbeiterIds;
    if (prev.includes(id)) {
      const removed = mitarbeiter.find((m) => m.record_id === id);
      setState((s) => ({ ...s, mitarbeiterIds: s.mitarbeiterIds.filter((x) => x !== id) }));
      if (removed) {
        undoToast(`${mitarbeiterName(removed)} entfernt`, () =>
          setState((s) => ({ ...s, mitarbeiterIds: [...s.mitarbeiterIds, id] }))
        );
      }
    } else {
      setState((s) => ({ ...s, mitarbeiterIds: [...s.mitarbeiterIds, id] }));
    }
  }

  const answers = useMemo(() => {
    const result: { label: string; value: string }[] = [];
    if (step > 1 && selectedKunde) {
      result.push({ label: tt('kunde'), value: kundeName(selectedKunde) });
    }
    if (step > 2 && selectedFahrzeug) {
      result.push({
        label: tt('fahrzeug'),
        value: `${selectedFahrzeug.fields.kennzeichen ?? ''} · ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim(),
      });
    }
    return result.length > 0 ? result : undefined;
  }, [step, selectedKunde, selectedFahrzeug]);

  const missing: string[] = [];
  if (!state.arbeitsbeschreibung.trim()) missing.push(tt('arbeitsbeschreibung_2'));

  return (
    <IntentWizardShell
      title={tt('werkstattaufnahme')}
      subtitle={tt('kunde_fahrzeug_und_auftrag_in_ei')}
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
      intro={{
        description:
          tt('nimm_ein_fahrzeug_in_die_werksta'),
        requirements: ['Kundendaten', 'Fahrzeugkennzeichen', 'Fehlerbeschreibung'],
      }}
      answers={answers}
      draftKey={DRAFT_KEY}
      draft={state}
      onDraftRestore={(d) => setState(d as WizardState)}
    >
      {/* Schritt 1: Kunde wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k) => {
            const offeneAuftraege = auftraege.filter(
              (a) =>
                extractRecordId(a.fields.kunde) === k.record_id &&
                (a.fields.status?.key === 'offen' || a.fields.status?.key === 'in_bearbeitung')
            ).length;
            return {
              id: k.record_id,
              title: kundeName(k),
              subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
              icon: <IconUser size={20} className="text-primary" />,
              stats: [{ label: tt('offene_auftraege'), value: offeneAuftraege }],
            };
          })}
          onSelect={(id) => {
            setState((s) => ({ ...s, kundeId: id, fahrzeugId: '' }));
            setStep(2);
          }}
          searchPlaceholder={tt('kunde_suchen')}
          emptyText={tt('kein_kunde_gefunden')}
          emptyIcon={<IconUser size={24} />}
        />
      )}

      {/* Schritt 2: Fahrzeug wählen */}
      {step === 2 && (
        <>
          {!state.kundeId ? (
            <div className="text-center space-y-3 py-8">
              <p className="text-muted-foreground">{tt('kein_kunde_ausgewaehlt')}</p>
              <Button variant="outline" onClick={() => setStep(1)}>
                {tt('zurueck_zu_schritt_1')}
              </Button>
            </div>
          ) : (
            <EntitySelectStep
              items={kundenFahrzeuge.map((f) => ({
                id: f.record_id,
                title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell]
                  .filter(Boolean)
                  .join(' · '),
                subtitle: [
                  f.fields.baujahr ? tt('bj', { p0: f.fields.baujahr }) : null,
                  f.fields.kraftstoffart?.label,
                ]
                  .filter(Boolean)
                  .join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
                stats: [
                  {
                    label: tt('kilometerstand'),
                    value:
                      f.fields.kilometerstand != null
                        ? `${f.fields.kilometerstand.toLocaleString('de-DE')} km`
                        : '—',
                  },
                ],
              }))}
              onSelect={(id) => {
                setState((s) => ({ ...s, fahrzeugId: id }));
                setStep(3);
              }}
              searchPlaceholder={tt('fahrzeug_suchen')}
              emptyText={tt('kein_fahrzeug_fuer_gefunden', { p0: selectedKunde ? kundeName(selectedKunde) : tt('diesen_kunden') })}
              emptyIcon={<IconCar size={24} />}
              createLabel={tt('neues_fahrzeug_anlegen')}
              onCreateNew={() => setShowCreateFahrzeug(true)}
              createDialog={
                showCreateFahrzeug ? (
                  <div className="rounded-2xl border p-4 space-y-3">
                    <p className="text-sm font-medium">
                      {tt('neues_fahrzeug_fuer')}{' '}
                      {selectedKunde ? kundeName(selectedKunde) : tt('diesen_kunden')}
                    </p>
                    <Input
                      value={newKennzeichen}
                      onChange={(e) => setNewKennzeichen(e.target.value)}
                      placeholder={tt('kennzeichen')}
                    />
                    <Input
                      value={newMarke}
                      onChange={(e) => setNewMarke(e.target.value)}
                      placeholder={tt('marke')}
                    />
                    <Input
                      value={newModell}
                      onChange={(e) => setNewModell(e.target.value)}
                      placeholder={tt('modell')}
                    />
                    <Input
                      type="number"
                      value={newBaujahr}
                      onChange={(e) => setNewBaujahr(e.target.value)}
                      placeholder={tt('baujahr')}
                      min={1900}
                      max={new Date().getFullYear()}
                    />
                    <Select value={newKraftKey} onValueChange={setNewKraftKey}>
                      <SelectTrigger>
                        <SelectValue placeholder={tt('kraftstoffart')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">{tt('kraftstoffart_waehlen')}</SelectItem>
                        {KRAFT_OPTIONS.map((o) => (
                          <SelectItem key={o.key} value={o.key}>
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <div className="flex gap-2">
                      <Button
                        disabled={!newKennzeichen || !newMarke || !newModell || creatingFahrzeug}
                        onClick={handleCreateFahrzeug}
                      >
                        <IconPlus size={16} className="mr-1" />
                        {(creatingFahrzeug ? tt('wird_angelegt') : tt('fahrzeug_anlegen'))}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => setShowCreateFahrzeug(false)}
                      >
                        {tt('abbrechen')}
                      </Button>
                    </div>
                  </div>
                ) : null
              }
            />
          )}
        </>
      )}

      {/* Schritt 3: Auftrag anlegen */}
      {step === 3 && (
        <div className="space-y-5">
          {(!state.kundeId || !state.fahrzeugId) ? (
            <div className="text-center space-y-3 py-8">
              <p className="text-muted-foreground">
                {(!state.kundeId ? tt('kein_kunde_ausgewaehlt') : tt('kein_fahrzeug_ausgewaehlt'))}
              </p>
              <Button variant="outline" onClick={() => setStep(!state.kundeId ? 1 : 2)}>
                {tt('zurueck')}
              </Button>
            </div>
          ) : (
            <>
              <div className="rounded-2xl border bg-secondary/40 p-4 space-y-1">
                <p className="text-sm font-medium flex items-center gap-2">
                  <IconClipboardList size={16} className="text-primary" />
                  {tt('auftrag')} {auftragsnummer} {tt('eingang')} {eingangsdatum} {tt('status_offen')}
                </p>
                <p className="text-xs text-muted-foreground">
                  {tt('fuer')} {selectedKunde ? kundeName(selectedKunde) : '—'} ·{' '}
                  {selectedFahrzeug
                    ? `${selectedFahrzeug.fields.kennzeichen ?? ''} ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                    : '—'}
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <label className="text-sm font-medium mb-1 block">
                    {tt('arbeitsbeschreibung')}
                  </label>
                  <Textarea
                    value={state.arbeitsbeschreibung}
                    onChange={(e) =>
                      setState((s) => ({ ...s, arbeitsbeschreibung: e.target.value }))
                    }
                    placeholder={tt('was_soll_an_gemacht_werden', { p0: selectedFahrzeug?.fields.kennzeichen ?? tt('dem_fahrzeug') })}
                    rows={3}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-1 block">
                    {tt('fertigstellungsdatum')}
                  </label>
                  <Input
                    type="date"
                    value={state.fertigstellungsdatum}
                    onChange={(e) =>
                      setState((s) => ({ ...s, fertigstellungsdatum: e.target.value }))
                    }
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-1 block">
                    {tt('ersatzteile_materialien')}
                  </label>
                  <Textarea
                    value={state.ersatzteile}
                    onChange={(e) =>
                      setState((s) => ({ ...s, ersatzteile: e.target.value }))
                    }
                    placeholder={tt('z_b_bremsbelaege_oelfilter')}
                    rows={2}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-1 block">
                    {tt('geschaetzte_arbeitszeit_stunden')}
                  </label>
                  <Input
                    type="number"
                    value={state.arbeitszeitStunden}
                    onChange={(e) =>
                      setState((s) => ({ ...s, arbeitszeitStunden: e.target.value }))
                    }
                    placeholder="z. B. 2"
                    min={0}
                    step={0.5}
                  />
                </div>

                <div>
                  <label className="text-sm font-medium mb-2 block">
                    {tt('mitarbeiter_zuweisen')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mitarbeiter.map((m) => {
                      const selected = state.mitarbeiterIds.includes(m.record_id);
                      return (
                        <button
                          key={m.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(m.record_id)}
                          className={`rounded-xl border p-3 text-left transition-colors w-full min-w-0 ${
                            selected
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-card hover:border-primary/50'
                          }`}
                        >
                          <p className="text-sm font-medium truncate">
                            {mitarbeiterName(m)}
                          </p>
                          <p className="text-xs text-muted-foreground truncate">
                            {m.fields.position?.label ?? '—'}
                          </p>
                          {selected && (
                            <IconCheck
                              size={14}
                              className="text-primary mt-1"
                              stroke={2}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {state.mitarbeiterIds.length > 0 && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {state.mitarbeiterIds.length} {tt('mitarbeiter_ausgewaehlt')}
                    </p>
                  )}
                </div>
              </div>

              <Button
                className="w-full"
                disabled={!state.arbeitsbeschreibung.trim()}
                onClick={() => setStep(4)}
              >
                {tt('weiter_zu_schritt_4_pruefen')}
              </Button>
            </>
          )}
        </div>
      )}

      {/* Schritt 4: Prüfen & bestätigen */}
      {step === 4 && !result && (
        <SummaryStep
          items={[
            {
              label: tt('kunde'),
              value: selectedKunde ? kundeName(selectedKunde) : '—',
              step: 1,
            },
            {
              label: tt('fahrzeug'),
              value: selectedFahrzeug
                ? `${selectedFahrzeug.fields.kennzeichen ?? ''} · ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                : '—',
              step: 2,
            },
            {
              label: tt('arbeitsbeschreibung_2'),
              value: state.arbeitsbeschreibung || '—',
              step: 3,
            },
            ...(state.fertigstellungsdatum
              ? [{ label: tt('fertigstellungsdatum'), value: state.fertigstellungsdatum, step: 3 as number }]
              : []),
            ...(state.arbeitszeitStunden
              ? [
                  {
                    label: tt('geschaetzte_arbeitszeit'),
                    value: `${state.arbeitszeitStunden} h`,
                    step: 3 as number,
                  },
                ]
              : []),
            ...(selectedMitarbeiterNames
              ? [{ label: tt('mitarbeiter'), value: selectedMitarbeiterNames, step: 3 as number }]
              : []),
            { label: tt('auftragsnummer'), value: auftragsnummer },
            { label: tt('eingangsdatum'), value: eingangsdatum },
            { label: tt('status'), value: 'Offen' },
          ]}
          onEdit={setStep}
          whatHappensNext={'Der Auftrag wird mit Status \u201eOffen\u201c angelegt und kann direkt weiterbearbeitet werden.'}
          confirmLabel="Auftrag anlegen"
          onConfirm={async () => {
            if (await submit()) setStep(5);
          }}
          submitting={submitting}
          missing={missing}
          error={submitError}
        />
      )}

      {/* Schritt 5: Fertig */}
      {step === 5 && result && (
        <SuccessStep
          title={tt('auftrag_angelegt', { p0: result.auftragsnummer })}
          details={[
            tt('kunde_2', { p0: result.kundeName }),
            tt('fahrzeug_2', { p0: result.fahrzeugLabel }),
            'Status „Offen" gesetzt',
            ...(state.mitarbeiterIds.length > 0
              ? [tt('mitarbeiter_zugewiesen', { p0: state.mitarbeiterIds.length })]
              : []),
          ]}
          actions={[
            {
              label: tt('weiter_auftrag_abschliessen'),
              href: `#/intents/auftrag-abschliessen?auftragId=${result.auftragId}`,
            },
            {
              label: tt('neue_werkstattaufnahme'),
              onClick: resetWizard,
            },
            {
              label: tt('zurueck_zum_dashboard'),
              href: '#/',
            },
          ]}
        />
      )}
    </IntentWizardShell>
  );
}
