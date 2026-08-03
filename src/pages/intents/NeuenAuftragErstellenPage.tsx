/**
 * Neuen Auftrag erstellen — 4-Schritt-Wizard.
 * Steps: 1) Kunde auswählen → 2) Fahrzeug auswählen / anlegen →
 *        3) Auftrag anlegen → 4) Rechnung ausstellen (optional).
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: fahrzeuge (createFahrzeugeEntry),
 *        auftraege (createAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconReceipt,
  IconCheck,
  IconAlertCircle,
  IconPlus,
  IconX,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import {
  LivingAppsService,
  createRecordUrl,
  extractRecordId,
} from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];
const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Auftrag' },
  { label: 'Rechnung' },
];

export default function NeuenAuftragErstellenPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard navigation
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);

  // Step 2 — Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzBaujahr, setFzBaujahr] = useState('');
  const [fzKraftstoffKey, setFzKraftstoffKey] = useState('none');
  const [fahrzeugSaving, setFahrzeugSaving] = useState(false);
  const [fahrzeugError, setFahrzeugError] = useState<string | null>(null);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatusKey, setAuftragStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [auftragSaving, setAuftragSaving] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);
  const [newAuftragId, setNewAuftragId] = useState<string | null>(null);

  // Step 4 — Rechnung
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [rechnungSaving, setRechnungSaving] = useState(false);
  const [rechnungError, setRechnungError] = useState<string | null>(null);
  const [newRechnungId, setNewRechnungId] = useState<string | null>(null);
  const [wizardDone, setWizardDone] = useState(false);

  // ─── Step 1: Kundenauswahl ───────────────────────────────────────────────
  function handleKundeSelect(id: string) {
    const k = kunden.find(k => k.record_id === id) ?? null;
    setSelectedKunde(k);
    setSelectedFahrzeug(null);
    setShowFahrzeugCreate(false);
    setStep(2);
  }

  // ─── Step 2: Fahrzeugauswahl / Neuanlage ────────────────────────────────
  const kundeFahrzeuge = fahrzeuge.filter(f => {
    const fKundeId = extractRecordId(f.fields.kunde);
    return fKundeId === selectedKunde?.record_id;
  });

  async function handleFahrzeugCreate() {
    if (!selectedKunde) return;
    if (!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim()) {
      setFahrzeugError('Kennzeichen, Marke und Modell sind Pflichtfelder.');
      return;
    }
    setFahrzeugSaving(true);
    setFahrzeugError(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0] = {
        kennzeichen: fzKennzeichen.trim(),
        marke: fzMarke.trim(),
        modell: fzModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      };
      if (fzBaujahr) payload.baujahr = parseInt(fzBaujahr, 10);
      if (fzKraftstoffKey !== 'none') payload.kraftstoffart = fzKraftstoffKey;

      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugCreate(false);
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      setFzBaujahr('');
      setFzKraftstoffKey('none');

      // Auto-select the newly created vehicle
      const newFahrzeug = fahrzeuge.find(f => f.record_id === created.record_id);
      if (newFahrzeug) {
        setSelectedFahrzeug(newFahrzeug);
        setStep(3);
      } else {
        // fahrzeuge state may not yet reflect new record — we'll proceed anyway
        setSelectedFahrzeug({ record_id: created.record_id, created_at: '', updated_at: null, createdat: '', updatedat: null, fields: { kennzeichen: fzKennzeichen, marke: fzMarke, modell: fzModell } });
        setStep(3);
      }
    } catch (err) {
      setFahrzeugError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Fahrzeugs.');
    } finally {
      setFahrzeugSaving(false);
    }
  }

  function handleFahrzeugSelect(id: string) {
    const f = fahrzeuge.find(f => f.record_id === id) ?? null;
    setSelectedFahrzeug(f);
    setStep(3);
  }

  // ─── Step 3: Auftrag anlegen ─────────────────────────────────────────────
  function toggleMitarbeiter(id: string) {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleAuftragCreate() {
    if (!selectedKunde || !selectedFahrzeug) return;
    if (!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim()) {
      setAuftragError('Auftragsnummer, Eingangsdatum und Arbeitsbeschreibung sind Pflichtfelder.');
      return;
    }

    // Idempotency guard — don't create twice on retry
    if (newAuftragId) {
      setStep(4);
      return;
    }

    setAuftragSaving(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      const payload: Parameters<typeof LivingAppsService.createAuftraegeEntry>[0] = {
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        status: auftragStatusKey,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();

      const created = await LivingAppsService.createAuftraegeEntry(payload);
      setNewAuftragId(created.record_id);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setAuftragError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Auftrags.');
    } finally {
      setAuftragSaving(false);
    }
  }

  // ─── Step 4: Rechnung ausstellen ─────────────────────────────────────────
  async function handleRechnungCreate() {
    if (!newAuftragId) return;
    if (!rechnungsnummer.trim() || !rechnungsdatum || !betragNetto) {
      setRechnungError('Rechnungsnummer, Rechnungsdatum und Nettobetrag sind Pflichtfelder.');
      return;
    }

    // Idempotency guard
    if (newRechnungId) {
      setWizardDone(true);
      return;
    }

    setRechnungSaving(true);
    setRechnungError(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
        rechnungsnummer: rechnungsnummer.trim(),
        rechnungsdatum,
        betrag_netto: parseFloat(betragNetto),
        zahlungsstatus: zahlungsstatusKey,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, newAuftragId),
      };
      if (betragBrutto) payload.betrag_brutto = parseFloat(betragBrutto);
      if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
      if (zahlungsartKey !== 'none') payload.zahlungsart = zahlungsartKey;
      if (rechnungNotizen.trim()) payload.notizen = rechnungNotizen.trim();

      const created = await LivingAppsService.createRechnungenEntry(payload);
      setNewRechnungId(created.record_id);
      await fetchAll();
      setWizardDone(true);
    } catch (err) {
      setRechnungError(err instanceof Error ? err.message : 'Fehler beim Erstellen der Rechnung.');
    } finally {
      setRechnungSaving(false);
    }
  }

  function handleReset() {
    setStep(1);
    setSelectedKunde(null);
    setSelectedFahrzeug(null);
    setShowFahrzeugCreate(false);
    setFzKennzeichen('');
    setFzMarke('');
    setFzModell('');
    setFzBaujahr('');
    setFzKraftstoffKey('none');
    setFahrzeugError(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setInterneNotizen('');
    setAuftragError(null);
    setNewAuftragId(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setFaelligkeitsdatum('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setRechnungNotizen('');
    setRechnungError(null);
    setNewRechnungId(null);
    setWizardDone(false);
  }

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <IntentWizardShell
      title="Neuen Auftrag erstellen"
      subtitle="Führe dich in 4 Schritten durch die vollständige Auftragsanlage"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ── Schritt 1: Kunde auswählen ──────────────────────────────────── */}
      {step === 1 && (
        <div className="space-y-4">
          <div className="rounded-2xl border bg-card p-4">
            <h2 className="font-semibold text-base mb-1 flex items-center gap-2">
              <IconUser size={18} className="text-primary" />
              Kunde auswählen
            </h2>
            <p className="text-sm text-muted-foreground mb-4">
              Wähle den Kunden aus, für den der Auftrag erstellt werden soll.
            </p>
            <EntitySelectStep
              items={kunden.map((k: Kunden) => ({
                id: k.record_id,
                title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(Kein Name)',
                subtitle: [k.fields.telefon, k.fields.email, k.fields.ort].filter(Boolean).join(' · '),
                icon: <IconUser size={18} className="text-primary" />,
              }))}
              onSelect={handleKundeSelect}
              searchPlaceholder="Kunden suchen..."
              emptyText="Keine Kunden gefunden."
              emptyIcon={<IconUser size={32} />}
            />
          </div>
        </div>
      )}

      {/* ── Schritt 2: Fahrzeug auswählen ───────────────────────────────── */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            {/* Context card */}
            <div className="rounded-2xl border bg-secondary/40 p-3 flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                <IconUser size={16} className="text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Ausgewählter Kunde</p>
                <p className="text-sm font-medium truncate">
                  {`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}
                </p>
              </div>
              <button
                onClick={() => setStep(1)}
                className="ml-auto text-xs text-muted-foreground hover:text-foreground transition-colors shrink-0"
              >
                Ändern
              </button>
            </div>

            <div className="rounded-2xl border bg-card p-4">
              <h2 className="font-semibold text-base mb-1 flex items-center gap-2">
                <IconCar size={18} className="text-primary" />
                Fahrzeug auswählen
              </h2>
              <p className="text-sm text-muted-foreground mb-4">
                Wähle ein Fahrzeug dieses Kunden oder lege ein neues an.
              </p>

              <EntitySelectStep
                items={kundeFahrzeuge.map((f: Fahrzeuge) => ({
                  id: f.record_id,
                  title: `${f.fields.kennzeichen ?? ''} — ${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim(),
                  subtitle: [
                    f.fields.baujahr ? `Bj. ${f.fields.baujahr}` : null,
                    f.fields.kraftstoffart?.label,
                    f.fields.kilometerstand ? `${f.fields.kilometerstand.toLocaleString('de-DE')} km` : null,
                  ].filter(Boolean).join(' · '),
                  icon: <IconCar size={18} className="text-primary" />,
                }))}
                onSelect={handleFahrzeugSelect}
                searchPlaceholder="Fahrzeug suchen..."
                emptyText="Noch kein Fahrzeug für diesen Kunden vorhanden."
                emptyIcon={<IconCar size={32} />}
                createLabel="Neues Fahrzeug anlegen"
                onCreateNew={() => setShowFahrzeugCreate(v => !v)}
                createDialog={showFahrzeugCreate && (
                  <div className="rounded-2xl border bg-secondary/30 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">Neues Fahrzeug anlegen</h3>
                      <button onClick={() => setShowFahrzeugCreate(false)} className="text-muted-foreground hover:text-foreground">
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
                          placeholder="z.B. B-AB 1234"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-marke">Marke *</Label>
                        <Input
                          id="fz-marke"
                          value={fzMarke}
                          onChange={e => setFzMarke(e.target.value)}
                          placeholder="z.B. Volkswagen"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-modell">Modell *</Label>
                        <Input
                          id="fz-modell"
                          value={fzModell}
                          onChange={e => setFzModell(e.target.value)}
                          placeholder="z.B. Golf"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-baujahr">Baujahr</Label>
                        <Input
                          id="fz-baujahr"
                          type="number"
                          value={fzBaujahr}
                          onChange={e => setFzBaujahr(e.target.value)}
                          placeholder="z.B. 2018"
                          min={1900}
                          max={new Date().getFullYear()}
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                        <Select value={fzKraftstoffKey} onValueChange={setFzKraftstoffKey}>
                          <SelectTrigger id="fz-kraftstoff" className="w-full">
                            <SelectValue placeholder="Kraftstoff wählen" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Keine Angabe</SelectItem>
                            {KRAFTSTOFF_OPTIONS.map(o => (
                              <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    {fahrzeugError && (
                      <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                        <IconAlertCircle size={15} />
                        {fahrzeugError}
                      </div>
                    )}
                    <div className="flex justify-end gap-2">
                      <Button variant="outline" size="sm" onClick={() => setShowFahrzeugCreate(false)}>Abbrechen</Button>
                      <Button
                        size="sm"
                        disabled={!fzKennzeichen.trim() || !fzMarke.trim() || !fzModell.trim() || fahrzeugSaving}
                        onClick={handleFahrzeugCreate}
                        className="gap-1.5"
                      >
                        <IconPlus size={14} />
                        {fahrzeugSaving ? 'Wird angelegt…' : 'Fahrzeug anlegen'}
                      </Button>
                    </div>
                  </div>
                )}
              />
            </div>

            <div className="flex justify-start">
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                Zurück zu Schritt 1
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ── Schritt 3: Auftrag anlegen ───────────────────────────────────── */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          <div className="space-y-4">
            {/* Context summary */}
            <div className="rounded-2xl border bg-secondary/40 p-3 grid grid-cols-2 gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <IconUser size={16} className="text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Kunde</p>
                  <p className="text-sm font-medium truncate">
                    {`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <IconCar size={16} className="text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Fahrzeug</p>
                  <p className="text-sm font-medium truncate">
                    {`${selectedFahrzeug.fields.kennzeichen ?? ''} ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()}
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <h2 className="font-semibold text-base flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary" />
                Auftrag anlegen
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="auftragsnummer">Auftragsnummer *</Label>
                  <Input
                    id="auftragsnummer"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z.B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="status">Status *</Label>
                  <Select value={auftragStatusKey} onValueChange={setAuftragStatusKey}>
                    <SelectTrigger id="status" className="w-full">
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
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="arbeitsbeschreibung">Arbeitsbeschreibung *</Label>
                  <textarea
                    id="arbeitsbeschreibung"
                    value={arbeitsbeschreibung}
                    onChange={e => setArbeitsbeschreibung(e.target.value)}
                    placeholder="Beschreibe die durchzuführenden Arbeiten..."
                    rows={3}
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="ersatzteile">Ersatzteile</Label>
                  <textarea
                    id="ersatzteile"
                    value={ersatzteile}
                    onChange={e => setErsatzteile(e.target.value)}
                    placeholder="Benötigte Ersatzteile auflisten..."
                    rows={2}
                    className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z.B. 2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              {/* Mitarbeiter-Mehrfachauswahl */}
              {mitarbeiter.length > 0 && (
                <div className="space-y-2">
                  <Label>Mitarbeiter zuweisen</Label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {mitarbeiter.map(m => {
                      const isSelected = selectedMitarbeiterIds.has(m.record_id);
                      return (
                        <button
                          key={m.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(m.record_id)}
                          className={`flex items-center gap-3 p-3 rounded-xl border text-left transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/5 text-primary'
                              : 'border-input bg-card hover:bg-accent'
                          }`}
                        >
                          <div className={`w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected ? 'border-primary bg-primary' : 'border-muted-foreground'
                          }`}>
                            {isSelected && <IconCheck size={12} stroke={3} className="text-primary-foreground" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium truncate">
                              {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim()}
                            </p>
                            {m.fields.position?.label && (
                              <p className="text-xs text-muted-foreground truncate">{m.fields.position.label}</p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  {selectedMitarbeiterIds.size > 0 && (
                    <p className="text-xs text-muted-foreground">{selectedMitarbeiterIds.size} Mitarbeiter ausgewählt</p>
                  )}
                </div>
              )}

              <div className="space-y-1">
                <Label htmlFor="interne-notizen">Interne Notizen</Label>
                <textarea
                  id="interne-notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Anmerkungen..."
                  rows={2}
                  className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                />
              </div>

              {auftragError && (
                <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                  <IconAlertCircle size={15} />
                  {auftragError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2 justify-between pt-2">
                <Button variant="ghost" size="sm" onClick={() => setStep(2)}>
                  Zurück zu Schritt 2
                </Button>
                <Button
                  disabled={!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim() || auftragSaving}
                  onClick={handleAuftragCreate}
                  className="gap-1.5"
                >
                  <IconClipboardList size={16} />
                  {auftragSaving ? 'Auftrag wird angelegt…' : 'Auftrag anlegen & weiter'}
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

      {/* ── Schritt 4: Rechnung ausstellen ──────────────────────────────── */}
      {step === 4 && (
        newAuftragId ? (
          wizardDone ? (
            /* ── Abschluss-Screen ───────────────────────────────────────── */
            <div className="rounded-2xl border bg-card p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto">
                <IconCheck size={32} className="text-primary" />
              </div>
              <div>
                <h2 className="text-xl font-bold">Auftrag erfolgreich erstellt!</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  {newRechnungId
                    ? 'Auftrag und Rechnung wurden erfolgreich angelegt.'
                    : 'Der Auftrag wurde erfolgreich angelegt.'}
                </p>
              </div>
              <div className="rounded-xl bg-secondary/40 p-4 text-left space-y-2">
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Kunde:</span>
                  <span className="font-medium">{`${selectedKunde?.fields.vorname ?? ''} ${selectedKunde?.fields.nachname ?? ''}`.trim()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Fahrzeug:</span>
                  <span className="font-medium">{`${selectedFahrzeug?.fields.kennzeichen ?? ''} ${selectedFahrzeug?.fields.marke ?? ''} ${selectedFahrzeug?.fields.modell ?? ''}`.trim()}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-muted-foreground">Auftragsnummer:</span>
                  <span className="font-medium">{auftragsnummer}</span>
                </div>
              </div>
              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                <Button onClick={handleReset} variant="outline" className="gap-1.5">
                  <IconPlus size={15} />
                  Neuen Auftrag anlegen
                </Button>
                <Button asChild>
                  <a href="#/">Zurück zum Dashboard</a>
                </Button>
              </div>
            </div>
          ) : (
            /* ── Rechnungsformular ─────────────────────────────────────── */
            <div className="space-y-4">
              {/* Context summary */}
              <div className="rounded-2xl border bg-secondary/40 p-3 flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                  <IconClipboardList size={16} className="text-primary" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Angelegter Auftrag</p>
                  <p className="text-sm font-medium truncate">{auftragsnummer}</p>
                </div>
              </div>

              <div className="rounded-2xl border bg-card p-4 space-y-4">
                <div>
                  <h2 className="font-semibold text-base flex items-center gap-2">
                    <IconReceipt size={18} className="text-primary" />
                    Rechnung ausstellen
                  </h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Optional: Erstelle direkt eine Rechnung für diesen Auftrag.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <Label htmlFor="rechnungsnummer">Rechnungsnummer *</Label>
                    <Input
                      id="rechnungsnummer"
                      value={rechnungsnummer}
                      onChange={e => setRechnungsnummer(e.target.value)}
                      placeholder="z.B. RE-2026-001"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="rechnungsdatum">Rechnungsdatum *</Label>
                    <Input
                      id="rechnungsdatum"
                      type="date"
                      value={rechnungsdatum}
                      onChange={e => setRechnungsdatum(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="betrag-netto">Betrag Netto (€) *</Label>
                    <Input
                      id="betrag-netto"
                      type="number"
                      value={betragNetto}
                      onChange={e => setBetragNetto(e.target.value)}
                      placeholder="0.00"
                      min={0}
                      step={0.01}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="betrag-brutto">Betrag Brutto (€)</Label>
                    <Input
                      id="betrag-brutto"
                      type="number"
                      value={betragBrutto}
                      onChange={e => setBetragBrutto(e.target.value)}
                      placeholder="0.00"
                      min={0}
                      step={0.01}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                    <Input
                      id="faelligkeitsdatum"
                      type="date"
                      value={faelligkeitsdatum}
                      onChange={e => setFaelligkeitsdatum(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="zahlungsstatus">Zahlungsstatus *</Label>
                    <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                      <SelectTrigger id="zahlungsstatus" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {ZAHLUNGSSTATUS_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="zahlungsart">Zahlungsart</Label>
                    <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                      <SelectTrigger id="zahlungsart" className="w-full">
                        <SelectValue placeholder="Zahlungsart wählen" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Keine Angabe</SelectItem>
                        {ZAHLUNGSART_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label htmlFor="rechnung-notizen">Notizen</Label>
                    <textarea
                      id="rechnung-notizen"
                      value={rechnungNotizen}
                      onChange={e => setRechnungNotizen(e.target.value)}
                      placeholder="Anmerkungen zur Rechnung..."
                      rows={2}
                      className="flex w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring resize-none"
                    />
                  </div>
                </div>

                {rechnungError && (
                  <div className="flex items-center gap-2 text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
                    <IconAlertCircle size={15} />
                    {rechnungError}
                  </div>
                )}

                <div className="flex flex-col sm:flex-row gap-2 justify-between pt-2">
                  <Button
                    variant="outline"
                    onClick={() => setWizardDone(true)}
                    className="sm:order-first"
                  >
                    Ohne Rechnung abschließen
                  </Button>
                  <Button
                    disabled={!rechnungsnummer.trim() || !rechnungsdatum || !betragNetto || rechnungSaving}
                    onClick={handleRechnungCreate}
                    className="gap-1.5"
                  >
                    <IconReceipt size={16} />
                    {rechnungSaving ? 'Rechnung wird erstellt…' : 'Rechnung erstellen & abschließen'}
                  </Button>
                </div>
              </div>
            </div>
          )
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht den Auftrag aus Schritt 3.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
