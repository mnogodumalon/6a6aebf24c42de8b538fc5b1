/**
 * Neuer Auftrag — 4-Schritt-Wizard zum Anlegen eines Werkstattauftrags.
 * Steps: 1) Kunde auswählen/anlegen → 2) Fahrzeug auswählen/anlegen →
 *        3) Auftrag erfassen & erstellen → 4) Bestätigung.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: kunden (createKundenEntry),
 *        fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconCircleCheck,
  IconUsers,
  IconPlus,
  IconX,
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
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKundeId, setSelectedKundeId] = useState<string | null>(null);
  const [showKundeCreate, setShowKundeCreate] = useState(false);
  const [neuerVorname, setNeuerVorname] = useState('');
  const [neuerNachname, setNeuerNachname] = useState('');
  const [neueTelefon, setNeueTelefon] = useState('');
  const [neueEmail, setNeueEmail] = useState('');
  const [kundeLoading, setKundeLoading] = useState(false);

  // Step 2 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);
  const [showFahrzeugCreate, setShowFahrzeugCreate] = useState(false);
  const [neuesKennzeichen, setNeuesKennzeichen] = useState('');
  const [neueMarke, setNeueMarke] = useState('');
  const [neuesModell, setNeuesModell] = useState('');
  const [neuesBaujahr, setNeuesBaujahr] = useState('');
  const [neueKraftstoffart, setNeueKraftstoffart] = useState('');
  const [fahrzeugLoading, setFahrzeugLoading] = useState(false);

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
  const [auftragLoading, setAuftragLoading] = useState(false);

  // Step 4 — Ergebnis
  const [erstellterAuftragId, setErstellterAuftragId] = useState<string | null>(null);
  const [erstellteAuftragsnummer, setErstellteAuftragsnummer] = useState('');

  // Derived data
  const kundenList = useMemo(() => Object.values(kunden as unknown as Record<string, Kunden>), [kunden]);
  const fahrzeugeList = useMemo(() => Object.values(fahrzeuge as unknown as Record<string, Fahrzeuge>), [fahrzeuge]);
  const mitarbeiterList = useMemo(() => Object.values(mitarbeiter as unknown as Record<string, Mitarbeiter>), [mitarbeiter]);

  const selectedKunde = useMemo(
    () => (selectedKundeId ? kundenList.find(k => k.record_id === selectedKundeId) : null),
    [kundenList, selectedKundeId],
  );
  const selectedFahrzeug = useMemo(
    () => (selectedFahrzeugId ? fahrzeugeList.find(f => f.record_id === selectedFahrzeugId) : null),
    [fahrzeugeList, selectedFahrzeugId],
  );

  const kundenFahrzeuge = useMemo(
    () =>
      selectedKundeId
        ? fahrzeugeList.filter(
            f => extractRecordId(f.fields.kunde) === selectedKundeId,
          )
        : [],
    [fahrzeugeList, selectedKundeId],
  );

  const selectedMitarbeiterList = useMemo(
    () => mitarbeiterList.filter(m => selectedMitarbeiterIds.has(m.record_id)),
    [mitarbeiterList, selectedMitarbeiterIds],
  );

  // Handlers
  const handleKundeAnlegen = async () => {
    if (!neuerVorname.trim() || !neuerNachname.trim()) return;
    setKundeLoading(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: neuerVorname.trim(),
        nachname: neuerNachname.trim(),
        telefon: neueTelefon.trim() || undefined,
        email: neueEmail.trim() || undefined,
      });
      await fetchAll();
      setShowKundeCreate(false);
      setNeuerVorname('');
      setNeuerNachname('');
      setNeueTelefon('');
      setNeueEmail('');
      setSelectedKundeId(created.record_id);
      setStep(2);
    } finally {
      setKundeLoading(false);
    }
  };

  const handleFahrzeugAnlegen = async () => {
    if (!neuesKennzeichen.trim() || !neueMarke.trim() || !neuesModell.trim() || !selectedKundeId) return;
    setFahrzeugLoading(true);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: neuesKennzeichen.trim(),
        marke: neueMarke.trim(),
        modell: neuesModell.trim(),
        baujahr: neuesBaujahr ? Number(neuesBaujahr) : undefined,
        kraftstoffart: neueKraftstoffart && neueKraftstoffart !== 'none' ? neueKraftstoffart : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      });
      await fetchAll();
      setShowFahrzeugCreate(false);
      setNeuesKennzeichen('');
      setNeueMarke('');
      setNeuesModell('');
      setNeuesBaujahr('');
      setNeueKraftstoffart('');
      setSelectedFahrzeugId(created.record_id);
      setStep(3);
    } finally {
      setFahrzeugLoading(false);
    }
  };

  const handleAuftragErstellen = async () => {
    if (!auftragsnummer.trim() || !eingangsdatum || !statusKey || !arbeitsbeschreibung.trim()) return;
    if (!selectedKundeId || !selectedFahrzeugId) return;
    if (erstellterAuftragId) return; // idempotency guard

    setAuftragLoading(true);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id),
      );
      const created = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status: statusKey,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        ersatzteile: ersatzteile.trim() || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? Number(arbeitszeitStunden) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        interne_notizen: interneNotizen.trim() || undefined,
      });
      setErstellterAuftragId(created.record_id);
      setErstellteAuftragsnummer(auftragsnummer.trim());
      setStep(4);
    } finally {
      setAuftragLoading(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId(null);
    setSelectedFahrzeugId(null);
    setShowKundeCreate(false);
    setShowFahrzeugCreate(false);
    setNeuerVorname('');
    setNeuerNachname('');
    setNeueTelefon('');
    setNeueEmail('');
    setNeuesKennzeichen('');
    setNeueMarke('');
    setNeuesModell('');
    setNeuesBaujahr('');
    setNeueKraftstoffart('');
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setInterneNotizen('');
    setErstellterAuftragId(null);
    setErstellteAuftragsnummer('');
  };

  const handleWeiteresFahrzeug = () => {
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiterIds(new Set());
    setInterneNotizen('');
    setErstellterAuftragId(null);
    setErstellteAuftragsnummer('');
    setStep(3);
  };

  const toggleMitarbeiter = (id: string) => {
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

  const auftragFormValid =
    auftragsnummer.trim() &&
    eingangsdatum &&
    statusKey &&
    arbeitsbeschreibung.trim() &&
    selectedKundeId &&
    selectedFahrzeugId;

  return (
    <IntentWizardShell
      title="Neuer Werkstattauftrag"
      subtitle="Kunde und Fahrzeug auswählen, dann Auftrag anlegen"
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
      {/* ── Step 1: Kunde auswählen ── */}
      {step === 1 && (
        <EntitySelectStep
          items={kundenList.map(k => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(Kein Name)',
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · ') || undefined,
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={id => {
            setSelectedKundeId(id);
            setSelectedFahrzeugId(null);
            setStep(2);
          }}
          searchPlaceholder="Kunden suchen …"
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeCreate(true)}
          emptyText="Noch keine Kunden vorhanden"
          createDialog={
            showKundeCreate ? (
              <div className="rounded-2xl border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-foreground">Neuen Kunden anlegen</p>
                  <button
                    type="button"
                    onClick={() => setShowKundeCreate(false)}
                    className="text-muted-foreground hover:text-foreground"
                  >
                    <IconX size={18} />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="kunde-vorname">Vorname *</Label>
                    <Input
                      id="kunde-vorname"
                      value={neuerVorname}
                      onChange={e => setNeuerVorname(e.target.value)}
                      placeholder="Vorname"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kunde-nachname">Nachname *</Label>
                    <Input
                      id="kunde-nachname"
                      value={neuerNachname}
                      onChange={e => setNeuerNachname(e.target.value)}
                      placeholder="Nachname"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kunde-telefon">Telefon</Label>
                    <Input
                      id="kunde-telefon"
                      type="tel"
                      value={neueTelefon}
                      onChange={e => setNeueTelefon(e.target.value)}
                      placeholder="+49 …"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="kunde-email">E-Mail</Label>
                    <Input
                      id="kunde-email"
                      type="email"
                      value={neueEmail}
                      onChange={e => setNeueEmail(e.target.value)}
                      placeholder="name@beispiel.de"
                    />
                  </div>
                </div>
                <Button
                  onClick={handleKundeAnlegen}
                  disabled={!neuerVorname.trim() || !neuerNachname.trim() || kundeLoading}
                  className="w-full sm:w-auto"
                >
                  <IconPlus size={16} className="mr-1" />
                  {kundeLoading ? 'Wird angelegt …' : 'Kunden anlegen & auswählen'}
                </Button>
              </div>
            ) : undefined
          }
        />
      )}

      {/* ── Step 2: Fahrzeug auswählen ── */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 flex items-center gap-2">
              <IconUser size={16} className="text-muted-foreground shrink-0" />
              <span className="text-sm text-muted-foreground">
                Kunde:{' '}
                <strong className="text-foreground">
                  {selectedKunde
                    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                    : selectedKundeId}
                </strong>
              </span>
            </div>
            <EntitySelectStep
              items={kundenFahrzeuge.map(f => ({
                id: f.record_id,
                title: `${f.fields.kennzeichen ?? '(Kein Kennzeichen)'} — ${f.fields.marke ?? ''} ${f.fields.modell ?? ''}`.trim(),
                subtitle: [
                  f.fields.baujahr ? `Bj. ${f.fields.baujahr}` : null,
                  f.fields.kraftstoffart?.label,
                ]
                  .filter(Boolean)
                  .join(' · ') || undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={id => {
                setSelectedFahrzeugId(id);
                setStep(3);
              }}
              searchPlaceholder="Fahrzeug suchen …"
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugCreate(true)}
              emptyText="Keine Fahrzeuge für diesen Kunden"
              emptyIcon={<IconCar size={32} className="text-muted-foreground" />}
              createDialog={
                showFahrzeugCreate ? (
                  <div className="rounded-2xl border bg-card p-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-foreground">Neues Fahrzeug anlegen</p>
                      <button
                        type="button"
                        onClick={() => setShowFahrzeugCreate(false)}
                        className="text-muted-foreground hover:text-foreground"
                      >
                        <IconX size={18} />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label htmlFor="fz-kennzeichen">Kennzeichen *</Label>
                        <Input
                          id="fz-kennzeichen"
                          value={neuesKennzeichen}
                          onChange={e => setNeuesKennzeichen(e.target.value)}
                          placeholder="z.B. M-AB 1234"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-marke">Marke *</Label>
                        <Input
                          id="fz-marke"
                          value={neueMarke}
                          onChange={e => setNeueMarke(e.target.value)}
                          placeholder="z.B. BMW"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-modell">Modell *</Label>
                        <Input
                          id="fz-modell"
                          value={neuesModell}
                          onChange={e => setNeuesModell(e.target.value)}
                          placeholder="z.B. 3er"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="fz-baujahr">Baujahr</Label>
                        <Input
                          id="fz-baujahr"
                          type="number"
                          value={neuesBaujahr}
                          onChange={e => setNeuesBaujahr(e.target.value)}
                          placeholder="z.B. 2020"
                          min={1900}
                          max={2100}
                        />
                      </div>
                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                        <Select
                          value={neueKraftstoffart || 'none'}
                          onValueChange={v => setNeueKraftstoffart(v === 'none' ? '' : v)}
                        >
                          <SelectTrigger id="fz-kraftstoff">
                            <SelectValue placeholder="Kraftstoffart wählen" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="none">Keine Angabe</SelectItem>
                            {KRAFTSTOFF_OPTIONS.map(o => (
                              <SelectItem key={o.key} value={o.key}>
                                {o.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <Button
                      onClick={handleFahrzeugAnlegen}
                      disabled={
                        !neuesKennzeichen.trim() ||
                        !neueMarke.trim() ||
                        !neuesModell.trim() ||
                        fahrzeugLoading
                      }
                      className="w-full sm:w-auto"
                    >
                      <IconPlus size={16} className="mr-1" />
                      {fahrzeugLoading ? 'Wird angelegt …' : 'Fahrzeug anlegen & auswählen'}
                    </Button>
                  </div>
                ) : undefined
              }
            />
            <div className="pt-2">
              <Button variant="outline" onClick={() => setStep(1)} size="sm">
                ← Zurück zu Schritt 1
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt benötigt einen ausgewählten Kunden aus Schritt 1.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* ── Step 3: Auftrag erstellen ── */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-5">
            {/* Kontext-Banner */}
            <div className="rounded-xl border bg-secondary/40 px-4 py-3 flex flex-wrap gap-4">
              <div className="flex items-center gap-2">
                <IconUser size={16} className="text-muted-foreground shrink-0" />
                <span className="text-sm text-muted-foreground">
                  Kunde:{' '}
                  <strong className="text-foreground">
                    {selectedKunde
                      ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                      : selectedKundeId}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <IconCar size={16} className="text-muted-foreground shrink-0" />
                <span className="text-sm text-muted-foreground">
                  Fahrzeug:{' '}
                  <strong className="text-foreground">
                    {selectedFahrzeug
                      ? `${selectedFahrzeug.fields.kennzeichen ?? ''} ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                      : selectedFahrzeugId}
                  </strong>
                </span>
              </div>
            </div>

            {/* Auftragsformular */}
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <IconClipboardList size={20} className="text-primary" />
                <p className="font-semibold text-foreground">Auftragsdetails</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="auftrag-nr">Auftragsnummer *</Label>
                  <Input
                    id="auftrag-nr"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z.B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auftrag-status">Status *</Label>
                  <Select value={statusKey} onValueChange={setStatusKey}>
                    <SelectTrigger id="auftrag-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map(o => (
                        <SelectItem key={o.key} value={o.key}>
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auftrag-eingang">Eingangsdatum *</Label>
                  <Input
                    id="auftrag-eingang"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auftrag-fertig">Fertigstellungsdatum</Label>
                  <Input
                    id="auftrag-fertig"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="auftrag-stunden">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="auftrag-stunden"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z.B. 2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="auftrag-arbeit">Arbeitsbeschreibung *</Label>
                <Textarea
                  id="auftrag-arbeit"
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Beschreibe die durchzuführenden Arbeiten …"
                  rows={3}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="auftrag-teile">Ersatzteile</Label>
                <Textarea
                  id="auftrag-teile"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile (optional) …"
                  rows={2}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="auftrag-notizen">Interne Notizen</Label>
                <Textarea
                  id="auftrag-notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Anmerkungen (optional) …"
                  rows={2}
                />
              </div>
            </div>

            {/* Mitarbeiter-Auswahl */}
            <div className="rounded-2xl border bg-card p-5 space-y-3">
              <div className="flex items-center gap-2">
                <IconUsers size={20} className="text-primary" />
                <p className="font-semibold text-foreground">Mitarbeiter zuweisen</p>
                {selectedMitarbeiterIds.size > 0 && (
                  <span className="ml-auto text-xs text-muted-foreground">
                    {selectedMitarbeiterIds.size} ausgewählt
                  </span>
                )}
              </div>
              {mitarbeiterList.length === 0 ? (
                <p className="text-sm text-muted-foreground">Keine Mitarbeiter vorhanden.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mitarbeiterList.map(m => {
                    const isSelected = selectedMitarbeiterIds.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`flex items-center gap-3 rounded-xl border px-3 py-2 text-left transition-colors ${
                          isSelected
                            ? 'border-primary bg-primary/10'
                            : 'border-border bg-secondary/30 hover:bg-secondary/60'
                        }`}
                      >
                        <div
                          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                            isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                          }`}
                        >
                          {(m.fields.vorname?.[0] ?? '') + (m.fields.nachname?.[0] ?? '')}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                          </p>
                          {m.fields.position?.label && (
                            <p className="truncate text-xs text-muted-foreground">{m.fields.position.label}</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(2)} size="sm">
                ← Zurück zu Schritt 2
              </Button>
              <Button
                onClick={handleAuftragErstellen}
                disabled={!auftragFormValid || auftragLoading}
                className="flex-1 sm:flex-none"
              >
                <IconClipboardList size={16} className="mr-1" />
                {auftragLoading ? 'Wird erstellt …' : 'Auftrag anlegen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt benötigt einen ausgewählten Kunden und ein Fahrzeug aus den vorherigen Schritten.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* ── Step 4: Zusammenfassung ── */}
      {step === 4 && (
        erstellterAuftragId ? (
          <div className="space-y-6">
            <div className="rounded-2xl border bg-card p-6 space-y-4 text-center">
              <div className="flex justify-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary/10">
                  <IconCircleCheck size={36} className="text-primary" />
                </div>
              </div>
              <div>
                <h2 className="text-xl font-bold text-foreground">Auftrag angelegt!</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Auftragsnummer: <strong>{erstellteAuftragsnummer}</strong>
                </p>
              </div>

              <div className="rounded-xl border bg-secondary/40 p-4 text-left space-y-3">
                <div className="flex items-center gap-3">
                  <IconUser size={16} className="text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Kunde</p>
                    <p className="text-sm font-medium text-foreground truncate">
                      {selectedKunde
                        ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
                        : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <IconCar size={16} className="text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Fahrzeug</p>
                    <p className="text-sm font-medium text-foreground truncate">
                      {selectedFahrzeug
                        ? `${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
                        : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <IconClipboardList size={16} className="text-muted-foreground shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground">Status</p>
                    <StatusBadge
                      statusKey={statusKey}
                      label={STATUS_OPTIONS.find(o => o.key === statusKey)?.label ?? statusKey}
                    />
                  </div>
                </div>
                {selectedMitarbeiterList.length > 0 && (
                  <div className="flex items-start gap-3">
                    <IconUsers size={16} className="text-muted-foreground shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs text-muted-foreground">Mitarbeiter</p>
                      <p className="text-sm font-medium text-foreground">
                        {selectedMitarbeiterList
                          .map(m => `${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim())
                          .join(', ')}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button onClick={handleReset} variant="outline" className="flex-1">
                Neuen Auftrag anlegen
              </Button>
              <Button onClick={handleWeiteresFahrzeug} variant="outline" className="flex-1">
                Weiteren Auftrag für dieses Fahrzeug
              </Button>
              <a href="#/" className="flex-1">
                <Button className="w-full">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht einen abgeschlossenen Auftrag aus Schritt 3.
            </p>
            <Button variant="outline" onClick={() => setStep(3)}>
              Zurück zu Schritt 3
            </Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
