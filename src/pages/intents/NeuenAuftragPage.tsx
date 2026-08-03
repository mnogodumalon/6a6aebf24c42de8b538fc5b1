/**
 * Neuen Auftrag anlegen — 3-Schritt-Wizard.
 * Steps: 1) Kunde wählen/anlegen → 2) Fahrzeug wählen/anlegen → 3) Auftrag erfassen & anlegen.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IconUser, IconCar, IconClipboardList, IconCheck, IconPlus, IconUserSearch, IconCarSuv } from '@tabler/icons-react';

const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];
const AUFTRAG_STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Auftrag' },
];

export default function NeuenAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Step state
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeOrt, setKundeOrt] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);
  const [kundeCreateError, setKundeCreateError] = useState<string | null>(null);

  // Step 2 — Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzKraftstoffart, setFzKraftstoffart] = useState('');
  const [fzCreating, setFzCreating] = useState(false);
  const [fzCreateError, setFzCreateError] = useState<string | null>(null);

  // Step 3 — Auftrag
  const [auftragNummer, setAuftragNummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatus, setAuftragStatus] = useState(AUFTRAG_STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [auftragSubmitting, setAuftragSubmitting] = useState(false);
  const [auftragSubmitError, setAuftragSubmitError] = useState<string | null>(null);
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);

  // Filter Fahrzeuge belonging to the selected Kunde
  const kundeFahrzeuge = useMemo(() => {
    if (!selectedKunde) return [];
    return fahrzeuge.filter(fz => extractRecordId(fz.fields.kunde) === selectedKunde.record_id);
  }, [fahrzeuge, selectedKunde]);

  // Handle Kunde creation
  const handleKundeCreate = async () => {
    if (!kundeNachname.trim()) return;
    setKundeCreating(true);
    setKundeCreateError(null);
    try {
      const created = await LivingAppsService.createKundenEntry({
        nachname: kundeNachname.trim(),
        vorname: kundeVorname.trim() || undefined,
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
        ort: kundeOrt.trim() || undefined,
      });
      await fetchAll();
      setShowKundeCreate(false);
      setKundeNachname('');
      setKundeVorname('');
      setKundeTelefon('');
      setKundeEmail('');
      setKundeOrt('');
      // Auto-select the newly created Kunde
      const newKunde: Kunden = {
        record_id: created.record_id,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          nachname: kundeNachname.trim(),
          vorname: kundeVorname.trim() || undefined,
          telefon: kundeTelefon.trim() || undefined,
          email: kundeEmail.trim() || undefined,
          ort: kundeOrt.trim() || undefined,
        },
      };
      setSelectedKunde(newKunde);
      setStep(2);
    } catch (err) {
      setKundeCreateError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Kunden');
    } finally {
      setKundeCreating(false);
    }
  };

  const handleKundeSelect = (id: string) => {
    const k = kunden.find(c => c.record_id === id) ?? null;
    setSelectedKunde(k);
    setSelectedFahrzeug(null);
    setStep(2);
  };

  // Handle Fahrzeug creation
  const handleFahrzeugCreate = async () => {
    if (!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || !selectedKunde) return;
    setFzCreating(true);
    setFzCreateError(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0] = {
        kennzeichen: fzKennzeichen.trim(),
        marke: fzMarke.trim(),
        modell: fzModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      };
      if (fzBaujahr) payload.baujahr = parseInt(fzBaujahr, 10);
      if (fzKraftstoffart && fzKraftstoffart !== 'none') payload.kraftstoffart = fzKraftstoffart;

      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugCreate(false);
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      setFzBaujahr('');
      setFzKraftstoffart('');
      const newFz: Fahrzeuge = {
        record_id: created.record_id,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          kennzeichen: fzKennzeichen.trim(),
          marke: fzMarke.trim(),
          modell: fzModell.trim(),
          baujahr: fzBaujahr ? parseInt(fzBaujahr, 10) : undefined,
        },
      };
      setSelectedFahrzeug(newFz);
      setStep(3);
    } catch (err) {
      setFzCreateError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Fahrzeugs');
    } finally {
      setFzCreating(false);
    }
  };

  const handleFahrzeugSelect = (id: string) => {
    const fz = fahrzeuge.find(f => f.record_id === id) ?? null;
    setSelectedFahrzeug(fz);
    setStep(3);
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Handle Auftrag submission
  const handleAuftragSubmit = async () => {
    if (!selectedKunde || !selectedFahrzeug || !auftragNummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim()) return;
    if (createdAuftragId) return; // idempotency guard

    setAuftragSubmitting(true);
    setAuftragSubmitError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      const payload: Parameters<typeof LivingAppsService.createAuftraegeEntry>[0] = {
        auftragsnummer: auftragNummer.trim(),
        eingangsdatum,
        status: auftragStatus,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
      };

      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();
      if (mitarbeiterUrls.length > 0) payload.mitarbeiter = mitarbeiterUrls;

      const created = await LivingAppsService.createAuftraegeEntry(payload);
      setCreatedAuftragId(created.record_id);
    } catch (err) {
      setAuftragSubmitError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Auftrags');
    } finally {
      setAuftragSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKunde(null);
    setSelectedFahrzeug(null);
    setShowKundeCreate(false);
    setShowFahrzeugCreate(false);
    setAuftragNummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragStatus(AUFTRAG_STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setSelectedMitarbeiterIds(new Set());
    setAuftragSubmitError(null);
    setCreatedAuftragId(null);
  };

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Kunden und Fahrzeug wählen, dann Auftrag erfassen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Step 1: Kunde wählen ── */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k) => ({
            id: k.record_id,
            title: [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || '(Ohne Name)',
            subtitle: [k.fields.telefon, k.fields.ort].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          searchPlaceholder="Kunden suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          emptyText="Kein Kunde gefunden"
          emptyIcon={<IconUserSearch size={32} className="text-muted-foreground" />}
          createDialog={
            showKundeCreate ? (
              <div className="rounded-2xl border bg-card p-5 space-y-4">
                <h3 className="font-semibold text-base flex items-center gap-2">
                  <IconPlus size={18} className="text-primary" />
                  Neuen Kunden anlegen
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-sm font-medium">
                      Nachname <span className="text-destructive">*</span>
                    </label>
                    <Input
                      value={kundeNachname}
                      onChange={e => setKundeNachname(e.target.value)}
                      placeholder="Mustermann"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Vorname</label>
                    <Input
                      value={kundeVorname}
                      onChange={e => setKundeVorname(e.target.value)}
                      placeholder="Max"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Telefon</label>
                    <Input
                      type="tel"
                      value={kundeTelefon}
                      onChange={e => setKundeTelefon(e.target.value)}
                      placeholder="+49 …"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">E-Mail</label>
                    <Input
                      type="email"
                      value={kundeEmail}
                      onChange={e => setKundeEmail(e.target.value)}
                      placeholder="max@beispiel.de"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-sm font-medium">Ort</label>
                    <Input
                      value={kundeOrt}
                      onChange={e => setKundeOrt(e.target.value)}
                      placeholder="München"
                    />
                  </div>
                </div>
                {kundeCreateError && (
                  <p className="text-sm text-destructive">{kundeCreateError}</p>
                )}
                <div className="flex gap-2 pt-1">
                  <Button
                    disabled={!kundeNachname.trim() || kundeCreating}
                    onClick={handleKundeCreate}
                  >
                    {kundeCreating ? 'Wird angelegt …' : 'Kunden anlegen'}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setShowKundeCreate(false);
                      setKundeCreateError(null);
                    }}
                  >
                    Abbrechen
                  </Button>
                </div>
              </div>
            ) : null
          }
        />
      )}

      {/* ── Step 2: Fahrzeug wählen ── */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            {/* Kontext-Banner */}
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 flex items-center gap-3">
              <IconUser size={18} className="text-primary shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Ausgewählter Kunde</p>
                <p className="font-medium truncate">
                  {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ') || '(Ohne Name)'}
                  {selectedKunde.fields.telefon && (
                    <span className="text-muted-foreground font-normal"> · {selectedKunde.fields.telefon}</span>
                  )}
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto shrink-0"
                onClick={() => { setSelectedKunde(null); setStep(1); }}
              >
                Ändern
              </Button>
            </div>

            <EntitySelectStep
              items={kundeFahrzeuge.map((fz) => ({
                id: fz.record_id,
                title: [fz.fields.kennzeichen, fz.fields.marke, fz.fields.modell].filter(Boolean).join(' · ') || '(Ohne Bezeichnung)',
                subtitle: [
                  fz.fields.baujahr ? `Bj. ${fz.fields.baujahr}` : '',
                  fz.fields.kraftstoffart?.label ?? '',
                ].filter(Boolean).join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              searchPlaceholder="Fahrzeug suchen …"
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              emptyIcon={<IconCarSuv size={32} className="text-muted-foreground" />}
              createDialog={
                showFahrzeugCreate ? (
                  <div className="rounded-2xl border bg-card p-5 space-y-4">
                    <h3 className="font-semibold text-base flex items-center gap-2">
                      <IconPlus size={18} className="text-primary" />
                      Neues Fahrzeug anlegen
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <label className="text-sm font-medium">
                          Kennzeichen <span className="text-destructive">*</span>
                        </label>
                        <Input
                          value={fzKennzeichen}
                          onChange={e => setFzKennzeichen(e.target.value)}
                          placeholder="M-AB 1234"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-sm font-medium">
                          Marke <span className="text-destructive">*</span>
                        </label>
                        <Input
                          value={fzMarke}
                          onChange={e => setFzMarke(e.target.value)}
                          placeholder="BMW"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-sm font-medium">
                          Modell <span className="text-destructive">*</span>
                        </label>
                        <Input
                          value={fzModell}
                          onChange={e => setFzModell(e.target.value)}
                          placeholder="3er"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-sm font-medium">Baujahr</label>
                        <Input
                          type="number"
                          value={fzBaujahr}
                          onChange={e => setFzBaujahr(e.target.value)}
                          placeholder="2018"
                          min={1900}
                          max={2099}
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <label className="text-sm font-medium">Kraftstoffart</label>
                        <Select
                          value={fzKraftstoffart || 'none'}
                          onValueChange={val => setFzKraftstoffart(val === 'none' ? '' : val)}
                        >
                          <SelectTrigger className="w-full">
                            <SelectValue placeholder="Kraftstoffart wählen …" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Nicht angegeben</SelectItem>
                            {KRAFTSTOFF_OPTIONS.map(opt => (
                              <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {fzCreateError && (
                      <p className="text-sm text-destructive">{fzCreateError}</p>
                    )}
                    <div className="flex gap-2 pt-1">
                      <Button
                        disabled={!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || fzCreating}
                        onClick={handleFahrzeugCreate}
                      >
                        {fzCreating ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setShowFahrzeugCreate(false);
                          setFzCreateError(null);
                        }}
                      >
                        Abbrechen
                      </Button>
                    </div>
                  </div>
                ) : null
              }
            />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Step 3: Auftrag anlegen ── */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          createdAuftragId ? (
            /* Erfolgsanzeige */
            <div className="flex flex-col items-center text-center py-10 space-y-5">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <IconCheck size={36} stroke={2} className="text-primary" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-semibold">Auftrag angelegt!</h2>
                <p className="text-muted-foreground text-sm">
                  Auftragsnummer: <span className="font-medium text-foreground">{auftragNummer}</span>
                </p>
                <p className="text-muted-foreground text-sm">
                  Kunde: {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ')}
                </p>
                <p className="text-muted-foreground text-sm">
                  Fahrzeug: {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' ')}
                </p>
              </div>
              <div className="flex gap-3 pt-2">
                <Button onClick={handleReset}>Neuen Auftrag anlegen</Button>
                <Button variant="outline" asChild>
                  <a href="#/">Zurück zum Dashboard</a>
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Kontext-Banner */}
              <div className="rounded-xl border bg-secondary/40 px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex items-start gap-3">
                  <IconUser size={18} className="text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Kunde</p>
                    <p className="font-medium truncate">
                      {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ') || '(Ohne Name)'}
                    </p>
                    {selectedKunde.fields.telefon && (
                      <p className="text-xs text-muted-foreground">{selectedKunde.fields.telefon}</p>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={() => setStep(1)}>
                    Ändern
                  </Button>
                </div>
                <div className="flex items-start gap-3">
                  <IconCar size={18} className="text-primary shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Fahrzeug</p>
                    <p className="font-medium truncate">
                      {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' ') || '(Ohne Bezeichnung)'}
                    </p>
                    {selectedFahrzeug.fields.baujahr && (
                      <p className="text-xs text-muted-foreground">Bj. {selectedFahrzeug.fields.baujahr}</p>
                    )}
                  </div>
                  <Button variant="ghost" size="sm" className="ml-auto shrink-0" onClick={() => setStep(2)}>
                    Ändern
                  </Button>
                </div>
              </div>

              {/* Auftragsformular */}
              <div className="rounded-2xl border bg-card overflow-hidden">
                <div className="px-5 py-4 border-b flex items-center gap-2">
                  <IconClipboardList size={20} className="text-primary" />
                  <h3 className="font-semibold">Auftragsdetails</h3>
                </div>
                <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <label className="text-sm font-medium">
                      Auftragsnummer <span className="text-destructive">*</span>
                    </label>
                    <Input
                      value={auftragNummer}
                      onChange={e => setAuftragNummer(e.target.value)}
                      placeholder="AU-2026-001"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">
                      Status <span className="text-destructive">*</span>
                    </label>
                    <Select value={auftragStatus} onValueChange={setAuftragStatus}>
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {AUFTRAG_STATUS_OPTIONS.map(opt => (
                          <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">
                      Eingangsdatum <span className="text-destructive">*</span>
                    </label>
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
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-sm font-medium">
                      Arbeitsbeschreibung <span className="text-destructive">*</span>
                    </label>
                    <Textarea
                      value={arbeitsbeschreibung}
                      onChange={e => setArbeitsbeschreibung(e.target.value)}
                      placeholder="Welche Arbeiten sollen durchgeführt werden?"
                      rows={3}
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-sm font-medium">Ersatzteile</label>
                    <Textarea
                      value={ersatzteile}
                      onChange={e => setErsatzteile(e.target.value)}
                      placeholder="Benötigte Ersatzteile …"
                      rows={2}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                    <Input
                      type="number"
                      value={arbeitszeitStunden}
                      onChange={e => setArbeitszeitStunden(e.target.value)}
                      placeholder="z.B. 2.5"
                      min={0}
                      step={0.5}
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-sm font-medium">Interne Notizen</label>
                    <Input
                      value={interneNotizen}
                      onChange={e => setInterneNotizen(e.target.value)}
                      placeholder="Nur für interne Zwecke …"
                    />
                  </div>
                </div>
              </div>

              {/* Mitarbeiter-Auswahl */}
              {mitarbeiter.length > 0 && (
                <div className="rounded-2xl border bg-card overflow-hidden">
                  <div className="px-5 py-4 border-b">
                    <h3 className="font-semibold">Mitarbeiter zuweisen</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Optional — mehrere auswählbar</p>
                  </div>
                  <div className="p-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                      {mitarbeiter.map((ma: Mitarbeiter) => {
                        const isSelected = selectedMitarbeiterIds.has(ma.record_id);
                        return (
                          <button
                            key={ma.record_id}
                            type="button"
                            onClick={() => toggleMitarbeiter(ma.record_id)}
                            className={[
                              'flex items-center gap-3 rounded-xl border p-3 text-left transition-colors w-full',
                              isSelected
                                ? 'border-primary bg-primary/10 text-primary'
                                : 'border-border bg-background hover:bg-secondary/40',
                            ].join(' ')}
                          >
                            <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                              <IconUser size={16} className="text-primary" />
                            </div>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">
                                {[ma.fields.vorname, ma.fields.nachname].filter(Boolean).join(' ') || '(Ohne Name)'}
                              </p>
                              {ma.fields.position?.label && (
                                <p className="text-xs text-muted-foreground truncate">{ma.fields.position.label}</p>
                              )}
                            </div>
                            {isSelected && (
                              <IconCheck size={16} className="ml-auto shrink-0 text-primary" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {auftragSubmitError && (
                <div className="rounded-xl border border-destructive/50 bg-destructive/10 px-4 py-3">
                  <p className="text-sm text-destructive">{auftragSubmitError}</p>
                </div>
              )}

              <div className="flex gap-3 pt-1">
                <Button
                  disabled={
                    !auftragNummer.trim() ||
                    !eingangsdatum ||
                    !arbeitsbeschreibung.trim() ||
                    auftragSubmitting
                  }
                  onClick={handleAuftragSubmit}
                  className="flex-1 sm:flex-none"
                >
                  {auftragSubmitting ? 'Wird angelegt …' : 'Auftrag anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setStep(2)}>
                  Zurück
                </Button>
              </div>
            </div>
          )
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
