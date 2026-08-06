/**
 * Neuen Auftrag — 3-Schritt-Wizard.
 * Steps: 1) Kunden wählen → 2) Fahrzeug wählen (gefiltert nach Kunde, Neu anlegen möglich) → 3) Auftrag erfassen & anlegen.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: fahrzeuge (createFahrzeugeEntry), auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IconCar, IconUser, IconClipboardList, IconCheck, IconPlus, IconUserCheck } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function NeuenAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);

  // Schritt 1 — Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);

  // Schritt 2 — Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [fzKennzeichen, setFzKennzeichen] = useState('');
  const [fzMarke, setFzMarke] = useState('');
  const [fzModell, setFzModell] = useState('');
  const [fzKraftstoffKey, setFzKraftstoffKey] = useState(KRAFTSTOFF_OPTIONS[0]?.key ?? 'benzin');
  const [savingFahrzeug, setSavingFahrzeug] = useState(false);

  // Schritt 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [interneNotizen, setInterneNotizen] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);

  // Fahrzeuge gefiltert auf gewählten Kunden
  const kundenFahrzeuge = useMemo(() => {
    if (!selectedKunde) return [];
    return fahrzeuge.filter(f => {
      if (!f.fields.kunde) return false;
      const rid = extractRecordId(f.fields.kunde);
      return rid === selectedKunde.record_id;
    });
  }, [fahrzeuge, selectedKunde]);

  const handleKundeSelect = (id: string) => {
    const k = kunden.find(k => k.record_id === id) ?? null;
    setSelectedKunde(k);
    setSelectedFahrzeug(null);
    setShowCreateFahrzeug(false);
    setStep(2);
  };

  const handleFahrzeugSelect = (id: string) => {
    const f = fahrzeuge.find(f => f.record_id === id) ?? null;
    setSelectedFahrzeug(f);
    setStep(3);
  };

  const handleCreateFahrzeug = async () => {
    if (!selectedKunde || !fzKennzeichen || !fzMarke || !fzModell) return;
    setSavingFahrzeug(true);
    try {
      const created = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: fzKennzeichen,
        marke: fzMarke,
        modell: fzModell,
        kraftstoffart: fzKraftstoffKey,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      });
      await fetchAll();
      setShowCreateFahrzeug(false);
      setFzKennzeichen('');
      setFzMarke('');
      setFzModell('');
      // auto-select the newly created vehicle
      setSelectedFahrzeug({ record_id: created.record_id, created_at: '', updated_at: null, createdat: '', updatedat: null, fields: { kennzeichen: fzKennzeichen, marke: fzMarke, modell: fzModell, kraftstoffart: { key: fzKraftstoffKey, label: fzKraftstoffKey }, kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id) } } as Fahrzeuge);
      setStep(3);
    } finally {
      setSavingFahrzeug(false);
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
    if (!selectedKunde || !selectedFahrzeug) return;
    if (!auftragsnummer || !eingangsdatum || !arbeitsbeschreibung) return;
    if (createdAuftragId) return; // idempotency guard

    setSaving(true);
    setSaveError(null);
    try {
      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
        createRecordUrl(APP_IDS.MITARBEITER, id)
      );

      const result = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer,
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status: statusKey,
        arbeitsbeschreibung,
        ersatzteile: ersatzteile || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        interne_notizen: interneNotizen || undefined,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
      });

      setCreatedAuftragId(result.record_id);
      setStep(4);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Unbekannter Fehler');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSelectedKunde(null);
    setSelectedFahrzeug(null);
    setShowCreateFahrzeug(false);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setSelectedMitarbeiter(new Set());
    setInterneNotizen('');
    setSaveError(null);
    setCreatedAuftragId(null);
    setStep(1);
  };

  const summaryBar = (selectedKunde || selectedFahrzeug) ? (
    <div className="flex flex-wrap gap-2 items-center px-4 py-2 bg-secondary rounded-xl mb-4 text-sm min-w-0">
      {selectedKunde && (
        <span className="flex items-center gap-1 text-foreground font-medium truncate">
          <IconUser size={14} className="text-primary shrink-0" />
          <span className="truncate">{selectedKunde.fields.vorname} {selectedKunde.fields.nachname}</span>
        </span>
      )}
      {selectedKunde && selectedFahrzeug && <span className="text-muted-foreground">·</span>}
      {selectedFahrzeug && (
        <span className="flex items-center gap-1 text-foreground font-medium truncate">
          <IconCar size={14} className="text-primary shrink-0" />
          <span className="truncate">{selectedFahrzeug.fields.kennzeichen} — {selectedFahrzeug.fields.marke} {selectedFahrzeug.fields.modell}</span>
        </span>
      )}
    </div>
  ) : null;

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Kunden und Fahrzeug wählen, dann Auftrag erfassen"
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
      {/* Schritt 1 — Kunden wählen */}
      {step === 1 && (
        <div className="space-y-4">
          <EntitySelectStep
            items={kunden.map((k: Kunden) => ({
              id: k.record_id,
              title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || '(Unbenannt)',
              subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · ') || undefined,
              icon: <IconUser size={20} className="text-primary" />,
            }))}
            onSelect={handleKundeSelect}
            searchPlaceholder="Kunden suchen …"
            emptyText="Kein Kunde gefunden"
          />
        </div>
      )}

      {/* Schritt 2 — Fahrzeug wählen */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            {summaryBar}
            <EntitySelectStep
              items={kundenFahrzeuge.map((f: Fahrzeuge) => ({
                id: f.record_id,
                title: f.fields.kennzeichen ?? '(Kein Kennzeichen)',
                subtitle: [f.fields.marke, f.fields.modell, f.fields.baujahr ? String(f.fields.baujahr) : null].filter(Boolean).join(' ') || undefined,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowCreateFahrzeug(true)}
              createDialog={showCreateFahrzeug ? (
                <div className="rounded-2xl border p-4 space-y-3 bg-card">
                  <p className="text-sm font-semibold text-foreground">Fahrzeug anlegen</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      value={fzKennzeichen}
                      onChange={e => setFzKennzeichen(e.target.value)}
                      placeholder="Kennzeichen *"
                    />
                    <Input
                      value={fzMarke}
                      onChange={e => setFzMarke(e.target.value)}
                      placeholder="Marke *"
                    />
                    <Input
                      value={fzModell}
                      onChange={e => setFzModell(e.target.value)}
                      placeholder="Modell *"
                    />
                    <Select value={fzKraftstoffKey} onValueChange={setFzKraftstoffKey}>
                      <SelectTrigger>
                        <SelectValue placeholder="Kraftstoffart" />
                      </SelectTrigger>
                      <SelectContent>
                        {KRAFTSTOFF_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      disabled={!fzKennzeichen || !fzMarke || !fzModell || savingFahrzeug}
                      onClick={handleCreateFahrzeug}
                    >
                      {savingFahrzeug ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowCreateFahrzeug(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : undefined}
            />
            <Button variant="outline" onClick={() => setStep(1)} className="w-full sm:w-auto">
              Zurück zu Schritt 1
            </Button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen gewählten Kunden aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Schritt 3 — Auftrag erfassen */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          <div className="space-y-4">
            {summaryBar}
            <div className="rounded-2xl border p-4 sm:p-6 space-y-5 bg-card overflow-hidden">
              <p className="text-sm font-semibold text-foreground">Auftragsdetails</p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Auftragsnummer *</label>
                  <Input
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z. B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Status *</label>
                  <Select value={statusKey} onValueChange={setStatusKey}>
                    <SelectTrigger>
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
                  <label className="text-xs text-muted-foreground">Eingangsdatum *</label>
                  <Input
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-muted-foreground">Fertigstellungsdatum</label>
                  <Input
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Arbeitsbeschreibung *</label>
                <Textarea
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Was soll gemacht werden?"
                  rows={3}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Ersatzteile</label>
                <Textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile"
                  rows={2}
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  min="0"
                  step="0.5"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                  placeholder="z. B. 2.5"
                />
              </div>

              {/* Mitarbeiter wählen */}
              <div className="space-y-2">
                <label className="text-xs text-muted-foreground flex items-center gap-1">
                  <IconUserCheck size={14} />
                  Mitarbeiter zuweisen
                </label>
                <div className="flex flex-wrap gap-2">
                  {(mitarbeiter as Mitarbeiter[]).map(m => {
                    const name = `${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || '(Unbenannt)';
                    const isSelected = selectedMitarbeiter.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-sm transition-colors cursor-pointer ${
                          isSelected
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background text-foreground border-border hover:border-primary'
                        }`}
                      >
                        {isSelected && <IconCheck size={13} stroke={2.5} />}
                        {name}
                        {m.fields.position && (
                          <span className={`text-xs ${isSelected ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                            · {m.fields.position.label}
                          </span>
                        )}
                      </button>
                    );
                  })}
                  {mitarbeiter.length === 0 && (
                    <p className="text-sm text-muted-foreground">Keine Mitarbeiter vorhanden.</p>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-muted-foreground">Interne Notizen</label>
                <Textarea
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Nur intern sichtbar"
                  rows={2}
                />
              </div>

              {saveError && (
                <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{saveError}</p>
              )}

              <div className="flex flex-col sm:flex-row gap-2 pt-1">
                <Button
                  disabled={!auftragsnummer || !eingangsdatum || !arbeitsbeschreibung || saving || !!createdAuftragId}
                  onClick={handleCreateAuftrag}
                  className="w-full sm:w-auto"
                >
                  <IconClipboardList size={16} className="mr-1.5" />
                  {saving ? 'Wird angelegt …' : 'Auftrag anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setStep(2)} className="w-full sm:w-auto">
                  Zurück zu Schritt 2
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt Kunde und Fahrzeug aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Schritt 4 — Fertig */}
      {step === 4 && (
        createdAuftragId ? (
          <div className="text-center py-12 space-y-6">
            <div className="flex justify-center">
              <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                <IconCheck size={32} className="text-primary" stroke={2.5} />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-foreground">Auftrag angelegt!</h2>
              <p className="text-sm text-muted-foreground max-w-sm mx-auto">
                Auftrag <span className="font-medium text-foreground">{auftragsnummer}</span> wurde erfolgreich für{' '}
                <span className="font-medium text-foreground">
                  {selectedKunde?.fields.vorname} {selectedKunde?.fields.nachname}
                </span>{' '}
                und Fahrzeug{' '}
                <span className="font-medium text-foreground">{selectedFahrzeug?.fields.kennzeichen}</span> angelegt.
              </p>
            </div>
            {selectedMitarbeiter.size > 0 && (
              <div className="flex flex-wrap justify-center gap-2">
                {Array.from(selectedMitarbeiter).map(id => {
                  const m = (mitarbeiter as Mitarbeiter[]).find(m => m.record_id === id);
                  if (!m) return null;
                  return (
                    <Badge key={id} variant="secondary">
                      {m.fields.vorname} {m.fields.nachname}
                    </Badge>
                  );
                })}
              </div>
            )}
            <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
              <Button onClick={handleReset} variant="outline">
                <IconPlus size={16} className="mr-1.5" />
                Neuen Auftrag anlegen
              </Button>
              <a href="#/">
                <Button className="w-full sm:w-auto">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt ist nur nach erfolgreichem Anlegen erreichbar.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
