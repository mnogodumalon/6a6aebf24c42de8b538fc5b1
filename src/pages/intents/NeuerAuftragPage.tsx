/**
 * Neuer Auftrag — 4-Schritt-Wizard zum Anlegen eines Werkstattauftrags.
 * Steps: 1) Kunde wählen oder neu anlegen → 2) Fahrzeug wählen oder neu anlegen
 *        → 3) Auftragsdaten & Mitarbeiter erfassen → 4) Zusammenfassung.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry),
 *        kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconCircleCheck,
  IconPlus,
  IconX,
  IconUserCheck,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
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
import { useDashboardData } from '@/hooks/useDashboardData';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Auftrag' },
  { label: 'Fertig' },
];

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showCreateKunde, setShowCreateKunde] = useState(false);
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeStrasse, setKundeStrasse] = useState('');
  const [kundeHausnummer, setKundeHausnummer] = useState('');
  const [kundePlz, setKundePlz] = useState('');
  const [kundeOrt, setKundeOrt] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [fahrzeugKennzeichen, setFahrzeugKennzeichen] = useState('');
  const [fahrzeugMarke, setFahrzeugMarke] = useState('');
  const [fahrzeugModell, setFahrzeugModell] = useState('');
  const [fahrzeugBaujahr, setFahrzeugBaujahr] = useState('');
  const [fahrzeugKm, setFahrzeugKm] = useState('');
  const [fahrzeugKraftstoff, setFahrzeugKraftstoff] = useState('');
  const [fahrzeugFahrgestellnr, setFahrzeugFahrgestellnr] = useState('');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatus, setAuftragStatus] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [auftragSubmitting, setAuftragSubmitting] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState<string | null>(null);

  const kundenList = kunden;
  const fahrzeugeList = fahrzeuge;
  const mitarbeiterList = mitarbeiter;

  const selectedKunde = useMemo(
    () => kundenList.find(k => k.record_id === selectedKundeId) ?? null,
    [kundenList, selectedKundeId]
  );

  const selectedFahrzeug = useMemo(
    () => fahrzeugeList.find(f => f.record_id === selectedFahrzeugId) ?? null,
    [fahrzeugeList, selectedFahrzeugId]
  );

  const filteredFahrzeuge = useMemo(() => {
    if (!selectedKundeId) return [];
    return fahrzeugeList.filter(f => {
      const kundeUrl = f.fields.kunde ?? '';
      const kundeId = extractRecordId(kundeUrl);
      return kundeId === selectedKundeId;
    });
  }, [fahrzeugeList, selectedKundeId]);

  const handleCreateKunde = async () => {
    if (!kundeVorname.trim() || !kundeNachname.trim()) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: kundeVorname.trim(),
        nachname: kundeNachname.trim(),
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
        strasse: kundeStrasse.trim() || undefined,
        hausnummer: kundeHausnummer.trim() || undefined,
        postleitzahl: kundePlz.trim() || undefined,
        ort: kundeOrt.trim() || undefined,
      });
      await fetchAll();
      setShowCreateKunde(false);
      setKundeVorname('');
      setKundeNachname('');
      setKundeTelefon('');
      setKundeEmail('');
      setKundeStrasse('');
      setKundeHausnummer('');
      setKundePlz('');
      setKundeOrt('');
      setSelectedKundeId(created.record_id);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleCreateFahrzeug = async () => {
    if (!fahrzeugKennzeichen.trim() || !fahrzeugMarke.trim() || !fahrzeugModell.trim() || !selectedKundeId) return;
    setFahrzeugCreating(true);
    try {
      const payload: Record<string, unknown> = {
        kennzeichen: fahrzeugKennzeichen.trim(),
        marke: fahrzeugMarke.trim(),
        modell: fahrzeugModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      };
      if (fahrzeugBaujahr) payload.baujahr = parseInt(fahrzeugBaujahr, 10);
      if (fahrzeugKm) payload.kilometerstand = parseInt(fahrzeugKm, 10);
      if (fahrzeugKraftstoff && fahrzeugKraftstoff !== 'none') payload.kraftstoffart = fahrzeugKraftstoff;
      if (fahrzeugFahrgestellnr.trim()) payload.fahrgestellnummer = fahrzeugFahrgestellnr.trim();

      const created = await LivingAppsService.createFahrzeugeEntry(payload as Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0]);
      await fetchAll();
      setShowCreateFahrzeug(false);
      setFahrzeugKennzeichen('');
      setFahrzeugMarke('');
      setFahrzeugModell('');
      setFahrzeugBaujahr('');
      setFahrzeugKm('');
      setFahrzeugKraftstoff('');
      setFahrzeugFahrgestellnr('');
      setSelectedFahrzeugId(created.record_id);
      setStep(3);
    } finally {
      setFahrzeugCreating(false);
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

  const handleCreateAuftrag = async () => {
    if (!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim() || !selectedKundeId || !selectedFahrzeugId) return;

    // Idempotency guard — skip create if already done, only retry the rest
    let aid = createdAuftragId;
    if (aid) {
      setStep(4);
      return;
    }

    setAuftragSubmitting(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      const payload: Record<string, unknown> = {
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        status: auftragStatus,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
      };
      if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
      if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
      if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
      if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();
      if (mitarbeiterUrls.length > 0) payload.mitarbeiter = mitarbeiterUrls;

      const created = await LivingAppsService.createAuftraegeEntry(payload as Parameters<typeof LivingAppsService.createAuftraegeEntry>[0]);
      aid = created.record_id;
      setCreatedAuftragId(aid);
      setCreatedAuftragsnummer(auftragsnummer.trim());
      setStep(4);
    } catch (err) {
      setAuftragError(err instanceof Error ? err.message : 'Unbekannter Fehler beim Anlegen des Auftrags.');
    } finally {
      setAuftragSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setShowCreateKunde(false);
    setShowCreateFahrzeug(false);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragStatus(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setSelectedMitarbeiterIds(new Set());
    setAuftragError(null);
    setCreatedAuftragId(null);
    setCreatedAuftragsnummer(null);
  };

  return (
    <IntentWizardShell
      title="Neuer Werkstattauftrag"
      subtitle="Schritt für Schritt zum fertigen Auftrag"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ───────────── Step 1: Kunde wählen ───────────── */}
      {step === 1 && (
        <EntitySelectStep
          items={kundenList.map(k => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || k.record_id,
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={(id) => {
            setSelectedKundeId(id);
            setSelectedFahrzeugId(null);
            setStep(2);
          }}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowCreateKunde(true)}
          searchPlaceholder="Kunden suchen …"
          emptyText="Kein Kunde gefunden"
          emptyIcon={<IconUser size={32} className="text-muted-foreground" />}
          createDialog={showCreateKunde && (
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <p className="font-semibold text-sm">Neuen Kunden anlegen</p>
                <button
                  onClick={() => setShowCreateKunde(false)}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <IconX size={16} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Vorname *</Label>
                  <Input
                    value={kundeVorname}
                    onChange={e => setKundeVorname(e.target.value)}
                    placeholder="Max"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Nachname *</Label>
                  <Input
                    value={kundeNachname}
                    onChange={e => setKundeNachname(e.target.value)}
                    placeholder="Mustermann"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Telefon</Label>
                  <Input
                    type="tel"
                    value={kundeTelefon}
                    onChange={e => setKundeTelefon(e.target.value)}
                    placeholder="+49 123 456789"
                  />
                </div>
                <div className="space-y-1">
                  <Label>E-Mail</Label>
                  <Input
                    type="email"
                    value={kundeEmail}
                    onChange={e => setKundeEmail(e.target.value)}
                    placeholder="max@beispiel.de"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Straße</Label>
                  <Input
                    value={kundeStrasse}
                    onChange={e => setKundeStrasse(e.target.value)}
                    placeholder="Musterstraße"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Hausnummer</Label>
                  <Input
                    value={kundeHausnummer}
                    onChange={e => setKundeHausnummer(e.target.value)}
                    placeholder="42"
                  />
                </div>
                <div className="space-y-1">
                  <Label>PLZ</Label>
                  <Input
                    value={kundePlz}
                    onChange={e => setKundePlz(e.target.value)}
                    placeholder="12345"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Ort</Label>
                  <Input
                    value={kundeOrt}
                    onChange={e => setKundeOrt(e.target.value)}
                    placeholder="Musterstadt"
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-1">
                <Button
                  disabled={!kundeVorname.trim() || !kundeNachname.trim() || kundeCreating}
                  onClick={handleCreateKunde}
                  className="flex-1"
                >
                  <IconPlus size={16} className="mr-1" />
                  {kundeCreating ? 'Wird angelegt …' : 'Kunden anlegen & auswählen'}
                </Button>
                <Button variant="outline" onClick={() => setShowCreateKunde(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        />
      )}

      {/* ───────────── Step 2: Fahrzeug wählen ───────────── */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 flex items-center gap-3">
              <IconUser size={16} className="text-muted-foreground shrink-0" />
              <p className="text-sm text-muted-foreground">
                Kunde:{' '}
                <span className="font-medium text-foreground">
                  {selectedKunde
                    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                    : selectedKundeId}
                </span>
              </p>
            </div>
            <EntitySelectStep
              items={filteredFahrzeuge.map(f => ({
                id: f.record_id,
                title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · '),
                subtitle: [
                  f.fields.baujahr ? `Baujahr ${f.fields.baujahr}` : null,
                  f.fields.kilometerstand ? `${f.fields.kilometerstand.toLocaleString('de-DE')} km` : null,
                ].filter(Boolean).join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={(id) => {
                setSelectedFahrzeugId(id);
                setStep(3);
              }}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowCreateFahrzeug(true)}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              emptyIcon={<IconCar size={32} className="text-muted-foreground" />}
              createDialog={showCreateFahrzeug && (
                <div className="rounded-2xl border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <p className="font-semibold text-sm">Neues Fahrzeug anlegen</p>
                    <button
                      onClick={() => setShowCreateFahrzeug(false)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <IconX size={16} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label>Kennzeichen *</Label>
                      <Input
                        value={fahrzeugKennzeichen}
                        onChange={e => setFahrzeugKennzeichen(e.target.value)}
                        placeholder="M-AB 1234"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Marke *</Label>
                      <Input
                        value={fahrzeugMarke}
                        onChange={e => setFahrzeugMarke(e.target.value)}
                        placeholder="VW"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Modell *</Label>
                      <Input
                        value={fahrzeugModell}
                        onChange={e => setFahrzeugModell(e.target.value)}
                        placeholder="Golf"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Baujahr</Label>
                      <Input
                        type="number"
                        value={fahrzeugBaujahr}
                        onChange={e => setFahrzeugBaujahr(e.target.value)}
                        placeholder="2020"
                        min={1900}
                        max={2099}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Kilometerstand</Label>
                      <Input
                        type="number"
                        value={fahrzeugKm}
                        onChange={e => setFahrzeugKm(e.target.value)}
                        placeholder="75000"
                        min={0}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label>Kraftstoffart</Label>
                      <Select value={fahrzeugKraftstoff} onValueChange={setFahrzeugKraftstoff}>
                        <SelectTrigger>
                          <SelectValue placeholder="Bitte wählen" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Keine Angabe</SelectItem>
                          {KRAFTSTOFF_OPTIONS.map(opt => (
                            <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label>Fahrgestellnummer</Label>
                      <Input
                        value={fahrzeugFahrgestellnr}
                        onChange={e => setFahrzeugFahrgestellnr(e.target.value)}
                        placeholder="WVW123456789"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button
                      disabled={
                        !fahrzeugKennzeichen.trim() ||
                        !fahrzeugMarke.trim() ||
                        !fahrzeugModell.trim() ||
                        fahrzeugCreating
                      }
                      onClick={handleCreateFahrzeug}
                      className="flex-1"
                    >
                      <IconPlus size={16} className="mr-1" />
                      {fahrzeugCreating ? 'Wird angelegt …' : 'Fahrzeug anlegen & auswählen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowCreateFahrzeug(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              )}
            />
            <div className="pt-2">
              <Button variant="ghost" size="sm" onClick={() => setStep(1)}>
                ← Zurück zu Schritt 1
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

      {/* ───────────── Step 3: Auftrag erfassen ───────────── */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-6">
            {/* Context bar */}
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 flex flex-wrap gap-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <IconUser size={15} className="shrink-0" />
                <span>
                  {selectedKunde
                    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                    : selectedKundeId}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <IconCar size={15} className="shrink-0" />
                <span>
                  {selectedFahrzeug
                    ? [selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' · ')
                    : selectedFahrzeugId}
                </span>
              </div>
            </div>

            {/* Auftragsdaten */}
            <div className="space-y-4">
              <p className="font-semibold text-sm flex items-center gap-2">
                <IconClipboardList size={16} className="text-primary" />
                Auftragsdaten
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label>Auftragsnummer *</Label>
                  <Input
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label>Status</Label>
                  <Select value={auftragStatus} onValueChange={setAuftragStatus}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label>Eingangsdatum *</Label>
                  <Input
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Fertigstellungsdatum</Label>
                  <Input
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Arbeitsbeschreibung *</Label>
                  <Textarea
                    value={arbeitsbeschreibung}
                    onChange={e => setArbeitsbeschreibung(e.target.value)}
                    placeholder="Beschreibe die durchzuführenden Arbeiten …"
                    rows={3}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Ersatzteile</Label>
                  <Textarea
                    value={ersatzteile}
                    onChange={e => setErsatzteile(e.target.value)}
                    placeholder="Benötigte Ersatzteile …"
                    rows={2}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Arbeitszeit (Stunden)</Label>
                  <Input
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
                <div className="space-y-1">
                  {/* Spacer */}
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Interne Notizen</Label>
                  <Textarea
                    value={interneNotizen}
                    onChange={e => setInterneNotizen(e.target.value)}
                    placeholder="Notizen für das Team …"
                    rows={2}
                  />
                </div>
              </div>
            </div>

            {/* Mitarbeiter-Zuweisung */}
            <div className="space-y-3">
              <p className="font-semibold text-sm flex items-center gap-2">
                <IconUserCheck size={16} className="text-primary" />
                Mitarbeiter zuweisen
              </p>
              {mitarbeiterList.length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Mitarbeiter vorhanden.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {mitarbeiterList.map(m => {
                    const isSelected = selectedMitarbeiterIds.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={[
                          'rounded-xl border p-3 text-left transition-colors',
                          isSelected
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-card text-foreground',
                        ].join(' ')}
                      >
                        <p className="font-medium text-sm truncate">
                          {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || m.record_id}
                        </p>
                        {m.fields.position && (
                          <p className="text-xs text-muted-foreground truncate mt-0.5">
                            {m.fields.position.label}
                          </p>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
              {selectedMitarbeiterIds.size > 0 && (
                <p className="text-xs text-muted-foreground">
                  {selectedMitarbeiterIds.size} Mitarbeiter ausgewählt
                </p>
              )}
            </div>

            {auftragError && (
              <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                {auftragError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                disabled={
                  !auftragsnummer.trim() ||
                  !eingangsdatum ||
                  !arbeitsbeschreibung.trim() ||
                  auftragSubmitting
                }
                onClick={handleCreateAuftrag}
                className="flex-1"
              >
                <IconCircleCheck size={16} className="mr-1" />
                {auftragSubmitting ? 'Wird angelegt …' : 'Auftrag anlegen'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                ← Zurück
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1 und 2.</p>
            <Button variant="outline" onClick={() => setStep(selectedKundeId ? 2 : 1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ───────────── Step 4: Zusammenfassung ───────────── */}
      {step === 4 && (
        createdAuftragId ? (
          <div className="space-y-6">
            <div className="flex flex-col items-center text-center py-6 gap-3">
              <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
                <IconCircleCheck size={32} className="text-primary" />
              </div>
              <div>
                <p className="text-lg font-bold">Auftrag angelegt</p>
                <p className="text-muted-foreground text-sm mt-1">
                  Werkstattauftrag <span className="font-mono font-semibold text-foreground">{createdAuftragsnummer}</span> wurde erfolgreich erstellt.
                </p>
              </div>
            </div>

            <div className="rounded-2xl border bg-card overflow-hidden">
              <div className="px-5 py-4 border-b bg-secondary/30">
                <p className="font-semibold text-sm">Auftragsdetails</p>
              </div>
              <div className="px-5 py-4 space-y-3">
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
                  <div>
                    <p className="text-muted-foreground text-xs mb-0.5">Auftragsnummer</p>
                    <p className="font-mono font-medium">{createdAuftragsnummer}</p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-0.5">Status</p>
                    <StatusBadge
                      statusKey={auftragStatus}
                      label={STATUS_OPTIONS.find(s => s.key === auftragStatus)?.label ?? auftragStatus}
                    />
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-0.5">Kunde</p>
                    <p className="font-medium">
                      {selectedKunde
                        ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                        : selectedKundeId}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-0.5">Fahrzeug</p>
                    <p className="font-medium">
                      {selectedFahrzeug
                        ? [selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' · ')
                        : selectedFahrzeugId}
                    </p>
                  </div>
                  <div>
                    <p className="text-muted-foreground text-xs mb-0.5">Eingangsdatum</p>
                    <p className="font-medium">{eingangsdatum}</p>
                  </div>
                  {fertigstellungsdatum && (
                    <div>
                      <p className="text-muted-foreground text-xs mb-0.5">Fertigstellungsdatum</p>
                      <p className="font-medium">{fertigstellungsdatum}</p>
                    </div>
                  )}
                  {selectedMitarbeiterIds.size > 0 && (
                    <div className="col-span-2">
                      <p className="text-muted-foreground text-xs mb-1">Zugewiesene Mitarbeiter</p>
                      <div className="flex flex-wrap gap-1">
                        {Array.from(selectedMitarbeiterIds).map(id => {
                          const m = mitarbeiterList.find(x => x.record_id === id);
                          return (
                            <span key={id} className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">
                              {m ? `${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() : id}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button onClick={handleReset} className="flex-1">
                <IconPlus size={16} className="mr-1" />
                Neuen Auftrag anlegen
              </Button>
              <a href="#/" className="flex-1">
                <Button variant="outline" className="w-full">
                  Zurück zum Dashboard
                </Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 3.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
