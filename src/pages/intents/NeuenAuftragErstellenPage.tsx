/**
 * Neuen Auftrag erstellen — 4-Schritt-Wizard.
 * Steps: 1) Kunde wählen → 2) Fahrzeug wählen → 3) Auftrag anlegen → 4) Zusammenfassung.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry), kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconCheck,
  IconPlus,
  IconUserPlus,
  IconCarSuv,
  IconTools,
} from '@tabler/icons-react';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

export default function NeuenAuftragErstellenPage() {
  const [searchParams] = useSearchParams();
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Step state — read from URL or default to 1
  const initialStep = parseInt(searchParams.get('step') ?? '1', 10);
  const [step, setStep] = useState(isNaN(initialStep) || initialStep < 1 || initialStep > 4 ? 1 : initialStep);

  // Step 1: Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);
  const [showCreateKunde, setShowCreateKunde] = useState(false);
  const [neuerKundeVorname, setNeuerKundeVorname] = useState('');
  const [neuerKundeNachname, setNeuerKundeNachname] = useState('');
  const [neuerKundeTelefon, setNeuerKundeTelefon] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Step 2: Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [neuesFahrzeugKennzeichen, setNeuesFahrzeugKennzeichen] = useState('');
  const [neuesFahrzeugMarke, setNeuesFahrzeugMarke] = useState('');
  const [neuesFahrzeugModell, setNeuesFahrzeugModell] = useState('');
  const [neuesFahrzeugBaujahr, setNeuesFahrzeugBaujahr] = useState('');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  // Step 3: Auftrag form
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

  // Step 4: Created Auftrag
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);

  // Deep-link: pre-select kunde from ?kundeId=
  useEffect(() => {
    const kundeId = searchParams.get('kundeId');
    if (kundeId && kunden.length > 0 && !selectedKunde) {
      const found = kunden.find(k => k.record_id === kundeId);
      if (found) {
        setSelectedKunde(found);
        if (step === 1) setStep(2);
      }
    }
  }, [kunden, searchParams, selectedKunde, step]);

  // Deep-link: pre-select fahrzeug from ?fahrzeugId=
  useEffect(() => {
    const fahrzeugId = searchParams.get('fahrzeugId');
    if (fahrzeugId && fahrzeuge.length > 0 && !selectedFahrzeug) {
      const found = fahrzeuge.find(f => f.record_id === fahrzeugId);
      if (found) {
        setSelectedFahrzeug(found);
        if (step === 2) setStep(3);
      }
    }
  }, [fahrzeuge, searchParams, selectedFahrzeug, step]);

  // Fahrzeuge filtered to selected Kunde
  const kundenFahrzeuge = useMemo(() => {
    if (!selectedKunde) return fahrzeuge;
    return fahrzeuge.filter(f => extractRecordId(f.fields.kunde) === selectedKunde.record_id);
  }, [fahrzeuge, selectedKunde]);

  // Mitarbeiter lookup
  const mitarbeiterList: Mitarbeiter[] = mitarbeiter;

  const handleKundeSelect = (id: string) => {
    const kunde = kunden.find(k => k.record_id === id) ?? null;
    setSelectedKunde(kunde);
    setSelectedFahrzeug(null);
    setStep(2);
  };

  const handleCreateKunde = async () => {
    if (!neuerKundeVorname.trim() || !neuerKundeNachname.trim()) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({
        vorname: neuerKundeVorname.trim(),
        nachname: neuerKundeNachname.trim(),
        telefon: neuerKundeTelefon.trim() || undefined,
      });
      await fetchAll();
      setShowCreateKunde(false);
      setNeuerKundeVorname('');
      setNeuerKundeNachname('');
      setNeuerKundeTelefon('');
      const newKunde: Kunden = {
        record_id: created.record_id,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          vorname: neuerKundeVorname.trim(),
          nachname: neuerKundeNachname.trim(),
          telefon: neuerKundeTelefon.trim() || undefined,
        },
      };
      setSelectedKunde(newKunde);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleFahrzeugSelect = (id: string) => {
    const fahrzeug = fahrzeuge.find(f => f.record_id === id) ?? null;
    setSelectedFahrzeug(fahrzeug);
    setStep(3);
  };

  const handleCreateFahrzeug = async () => {
    if (!neuesFahrzeugKennzeichen.trim() || !selectedKunde) return;
    setFahrzeugCreating(true);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: neuesFahrzeugKennzeichen.trim(),
        marke: neuesFahrzeugMarke.trim() || undefined,
        modell: neuesFahrzeugModell.trim() || undefined,
        baujahr: neuesFahrzeugBaujahr ? parseInt(neuesFahrzeugBaujahr, 10) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      });
      await fetchAll();
      setShowCreateFahrzeug(false);
      setNeuesFahrzeugKennzeichen('');
      setNeuesFahrzeugMarke('');
      setNeuesFahrzeugModell('');
      setNeuesFahrzeugBaujahr('');
      const newFahrzeug: Fahrzeuge = {
        record_id: created.record_id,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          kennzeichen: neuesFahrzeugKennzeichen.trim(),
          marke: neuesFahrzeugMarke.trim() || undefined,
          modell: neuesFahrzeugModell.trim() || undefined,
          baujahr: neuesFahrzeugBaujahr ? parseInt(neuesFahrzeugBaujahr, 10) : undefined,
          kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        },
      };
      setSelectedFahrzeug(newFahrzeug);
      setStep(3);
    } finally {
      setFahrzeugCreating(false);
    }
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCreateAuftrag = async () => {
    if (!selectedKunde || !selectedFahrzeug || !auftragsnummer.trim() || !arbeitsbeschreibung.trim()) return;
    // Guard against double-submit
    if (createdAuftragId) {
      setStep(4);
      return;
    }
    setAuftragSubmitting(true);
    setAuftragError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );
      const created = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status: statusKey,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        ersatzteile: ersatzteile.trim() || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        interne_notizen: interneNotizen.trim() || undefined,
      });
      setCreatedAuftragId(created.record_id);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setAuftragError(err instanceof Error ? err.message : 'Fehler beim Erstellen des Auftrags');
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
    setCreatedAuftragId(null);
    setAuftragError(null);
    setStep(1);
  };

  const canSubmitAuftrag =
    !!selectedKunde &&
    !!selectedFahrzeug &&
    auftragsnummer.trim().length > 0 &&
    arbeitsbeschreibung.trim().length > 0;

  const statusLabel = STATUS_OPTIONS.find(s => s.key === statusKey)?.label ?? statusKey;

  return (
    <IntentWizardShell
      title="Neuen Auftrag erstellen"
      subtitle="Kunde, Fahrzeug und Auftragsdetails in einem Durchgang erfassen"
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
          items={kunden.map(k => ({
            id: k.record_id,
            title: [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)',
            subtitle: [k.fields.telefon, k.fields.ort].filter(Boolean).join(' · ') || undefined,
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowCreateKunde(true)}
          searchPlaceholder="Kunde suchen …"
          emptyText="Keine Kunden gefunden"
          emptyIcon={<IconUser size={32} className="text-muted-foreground" />}
          createDialog={showCreateKunde && (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <IconUserPlus size={18} className="text-primary" />
                <span className="font-semibold text-sm">Neuen Kunden anlegen</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  value={neuerKundeVorname}
                  onChange={e => setNeuerKundeVorname(e.target.value)}
                  placeholder="Vorname *"
                />
                <Input
                  value={neuerKundeNachname}
                  onChange={e => setNeuerKundeNachname(e.target.value)}
                  placeholder="Nachname *"
                />
              </div>
              <Input
                value={neuerKundeTelefon}
                onChange={e => setNeuerKundeTelefon(e.target.value)}
                placeholder="Telefon (optional)"
                type="tel"
              />
              <div className="flex gap-2">
                <Button
                  disabled={!neuerKundeVorname.trim() || !neuerKundeNachname.trim() || kundeCreating}
                  onClick={handleCreateKunde}
                  className="flex-1"
                >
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

      {/* Step 2: Fahrzeug wählen */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 px-1">
              <IconUser size={16} className="text-muted-foreground" />
              <span className="text-sm text-muted-foreground">
                Kunde:{' '}
                <span className="font-medium text-foreground">
                  {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                </span>
              </span>
            </div>
            <EntitySelectStep
              items={kundenFahrzeuge.map(f => ({
                id: f.record_id,
                title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · ') || '(Unbekannt)',
                subtitle: f.fields.baujahr ? `Baujahr ${f.fields.baujahr}` : undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowCreateFahrzeug(true)}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Keine Fahrzeuge für diesen Kunden"
              emptyIcon={<IconCarSuv size={32} className="text-muted-foreground" />}
              createDialog={showCreateFahrzeug && (
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <IconCarSuv size={18} className="text-primary" />
                    <span className="font-semibold text-sm">Neues Fahrzeug anlegen</span>
                  </div>
                  <Input
                    value={neuesFahrzeugKennzeichen}
                    onChange={e => setNeuesFahrzeugKennzeichen(e.target.value)}
                    placeholder="Kennzeichen * (z. B. M-AB 1234)"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={neuesFahrzeugMarke}
                      onChange={e => setNeuesFahrzeugMarke(e.target.value)}
                      placeholder="Marke (z. B. VW)"
                    />
                    <Input
                      value={neuesFahrzeugModell}
                      onChange={e => setNeuesFahrzeugModell(e.target.value)}
                      placeholder="Modell (z. B. Golf)"
                    />
                  </div>
                  <Input
                    value={neuesFahrzeugBaujahr}
                    onChange={e => setNeuesFahrzeugBaujahr(e.target.value)}
                    placeholder="Baujahr (z. B. 2019)"
                    type="number"
                    min="1900"
                    max="2099"
                  />
                  <div className="flex gap-2">
                    <Button
                      disabled={!neuesFahrzeugKennzeichen.trim() || fahrzeugCreating}
                      onClick={handleCreateFahrzeug}
                      className="flex-1"
                    >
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
              <Button variant="outline" onClick={() => setStep(1)}>
                Zurück: Kunde ändern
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

      {/* Step 3: Auftrag anlegen */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          <div className="space-y-5">
            {/* Context summary */}
            <div className="rounded-xl border bg-secondary/50 px-4 py-3 flex flex-wrap gap-4 text-sm">
              <div className="flex items-center gap-2 min-w-0">
                <IconUser size={15} className="text-muted-foreground shrink-0" />
                <span className="truncate text-muted-foreground">Kunde:</span>
                <span className="truncate font-medium">
                  {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                </span>
              </div>
              <div className="flex items-center gap-2 min-w-0">
                <IconCar size={15} className="text-muted-foreground shrink-0" />
                <span className="truncate text-muted-foreground">Fahrzeug:</span>
                <span className="truncate font-medium">
                  {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' · ') || '(Unbekannt)'}
                </span>
              </div>
            </div>

            {/* Auftrag form */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Auftragsnummer *</label>
                  <Input
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z. B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">Status *</label>
                  <Select value={statusKey} onValueChange={setStatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Status wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      {STATUS_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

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

              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitsbeschreibung *</label>
                <textarea
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Was soll repariert oder geprüft werden?"
                  rows={3}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Ersatzteile</label>
                <textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile (optional)"
                  rows={2}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 2.5"
                  min="0"
                  step="0.5"
                />
              </div>

              {/* Mitarbeiter multi-select tiles */}
              {mitarbeiterList.length > 0 && (
                <div className="space-y-2">
                  <label className="text-sm font-medium">Zuständige Mitarbeiter</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {mitarbeiterList.map(m => {
                      const isSelected = selectedMitarbeiter.has(m.record_id);
                      return (
                        <button
                          key={m.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(m.record_id)}
                          className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors ${
                            isSelected
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'border-border bg-card hover:bg-secondary/50'
                          }`}
                        >
                          <IconTools size={16} className={isSelected ? 'text-primary' : 'text-muted-foreground'} />
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">
                              {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || '(Unbekannt)'}
                            </div>
                            {m.fields.position && (
                              <div className="truncate text-xs text-muted-foreground">
                                {m.fields.position.label}
                              </div>
                            )}
                          </div>
                          {isSelected && <IconCheck size={16} className="text-primary shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-sm font-medium">Interne Notizen</label>
                <textarea
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Anmerkungen (optional)"
                  rows={2}
                  className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring resize-none"
                />
              </div>
            </div>

            {auftragError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                {auftragError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3 pt-2">
              <Button
                onClick={handleCreateAuftrag}
                disabled={!canSubmitAuftrag || auftragSubmitting}
                className="flex-1"
              >
                <IconClipboardList size={16} className="mr-2" />
                {auftragSubmitting ? 'Auftrag wird angelegt …' : 'Auftrag anlegen'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück: Fahrzeug ändern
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

      {/* Step 4: Zusammenfassung */}
      {step === 4 && (
        createdAuftragId && selectedKunde && selectedFahrzeug ? (
          <div className="space-y-6">
            <div className="rounded-2xl border bg-card shadow-lg overflow-hidden">
              <div className="bg-primary/10 px-6 py-4 flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-primary/20 flex items-center justify-center">
                  <IconCheck size={22} className="text-primary" stroke={2} />
                </div>
                <div>
                  <div className="font-semibold text-foreground">Auftrag erfolgreich angelegt</div>
                  <div className="text-sm text-muted-foreground">Alle Daten wurden gespeichert</div>
                </div>
              </div>
              <div className="px-6 py-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Auftragsnummer</div>
                    <div className="font-semibold text-lg">{auftragsnummer}</div>
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Status</div>
                    <StatusBadge statusKey={statusKey} label={statusLabel} />
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Kunde</div>
                    <div className="flex items-center gap-2">
                      <IconUser size={16} className="text-muted-foreground" />
                      <span className="font-medium">
                        {[selectedKunde.fields.vorname, selectedKunde.fields.nachname].filter(Boolean).join(' ') || '(Kein Name)'}
                      </span>
                    </div>
                    {selectedKunde.fields.telefon && (
                      <div className="text-sm text-muted-foreground">{selectedKunde.fields.telefon}</div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Fahrzeug</div>
                    <div className="flex items-center gap-2">
                      <IconCar size={16} className="text-muted-foreground" />
                      <span className="font-medium">
                        {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell].filter(Boolean).join(' · ') || '(Unbekannt)'}
                      </span>
                    </div>
                    {selectedFahrzeug.fields.baujahr && (
                      <div className="text-sm text-muted-foreground">Baujahr {selectedFahrzeug.fields.baujahr}</div>
                    )}
                  </div>
                </div>

                {eingangsdatum && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Eingangsdatum</div>
                    <div className="text-sm">{eingangsdatum}</div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Arbeitsbeschreibung</div>
                  <div className="text-sm rounded-lg bg-secondary/50 px-3 py-2 whitespace-pre-wrap">{arbeitsbeschreibung}</div>
                </div>

                {ersatzteile && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Ersatzteile</div>
                    <div className="text-sm rounded-lg bg-secondary/50 px-3 py-2 whitespace-pre-wrap">{ersatzteile}</div>
                  </div>
                )}

                {arbeitszeitStunden && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Arbeitszeit</div>
                    <div className="text-sm">{arbeitszeitStunden} Stunden</div>
                  </div>
                )}

                {selectedMitarbeiter.size > 0 && (
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Zuständige Mitarbeiter</div>
                    <div className="flex flex-wrap gap-2">
                      {Array.from(selectedMitarbeiter).map(id => {
                        const m = mitarbeiterList.find(ma => ma.record_id === id);
                        if (!m) return null;
                        return (
                          <span key={id} className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 text-xs font-medium">
                            <IconTools size={12} />
                            {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ')}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <Button onClick={handleReset} className="flex-1">
                <IconPlus size={16} className="mr-2" />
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
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
