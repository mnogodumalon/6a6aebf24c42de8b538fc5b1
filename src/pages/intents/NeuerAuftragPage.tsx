/**
 * Neuer Auftrag — 3-Schritt-Wizard.
 * Steps: 1) Fahrzeug wählen → 2) Auftragsdetails erfassen → 3) Mitarbeiter zuweisen & speichern.
 * Reads: fahrzeuge (mit Kundenname via EnrichedFahrzeuge), mitarbeiter, kunden.
 * Writes: auftraege (createAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */

import { useState } from 'react';
import { format } from 'date-fns';
import {
  IconCar,
  IconClipboardList,
  IconUsers,
  IconCheck,
  IconUser,
} from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { EnrichedFahrzeuge } from '@/types/enriched';
import type { Mitarbeiter } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

export default function NeuerAuftragPage() {
  const { fahrzeuge, mitarbeiter, kunden, fetchAll, loading, error } = useDashboardData();

  const [step, setStep] = useState(1);

  // Step 1 — Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState<string | null>(null);

  // Step 2 — Auftragsdetails
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');

  // Step 3 — Mitarbeiter
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [createdAuftragsnummer, setCreatedAuftragsnummer] = useState<string | null>(null);

  // Enrich fahrzeuge with Kundenname
  const enrichedFahrzeuge: EnrichedFahrzeuge[] = fahrzeuge.map(f => {
    const kundeUrl = f.fields.kunde;
    let kundeName = '';
    if (kundeUrl) {
      const kundeRecord = kunden.find(k => kundeUrl.includes(k.record_id));
      if (kundeRecord) {
        kundeName = [kundeRecord.fields.vorname, kundeRecord.fields.nachname]
          .filter(Boolean)
          .join(' ');
      }
    }
    return { ...f, kundeName };
  });

  const selectedFahrzeug = enrichedFahrzeuge.find(f => f.record_id === selectedFahrzeugId);

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const handleSave = async () => {
    if (!selectedFahrzeugId || !auftragsnummer || !eingangsdatum || !arbeitsbeschreibung) return;

    setSaving(true);
    setSaveError(null);

    try {
      // Resolve Kunden-ID from Fahrzeug
      const fahrzeugRecord = fahrzeuge.find(f => f.record_id === selectedFahrzeugId);
      const kundeUrl = fahrzeugRecord?.fields.kunde;
      let kundeId: string | undefined;
      if (kundeUrl) {
        const kundeRecord = kunden.find(k => kundeUrl.includes(k.record_id));
        kundeId = kundeRecord?.record_id;
      }

      const mitarbeiterUrls = Array.from(selectedMitarbeiter).map(id =>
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
        interne_notizen: interneNotizen || undefined,
        fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
        kunde: kundeId ? createRecordUrl(APP_IDS.KUNDEN, kundeId) : undefined,
        mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
      });

      setCreatedAuftragsnummer(auftragsnummer);
      await fetchAll();
      setStep(4);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSelectedFahrzeugId(null);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setSelectedMitarbeiter(new Set());
    setSaveError(null);
    setCreatedAuftragsnummer(null);
    setStep(1);
  };

  const step2Valid = auftragsnummer.trim() && eingangsdatum && arbeitsbeschreibung.trim();

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      subtitle="Werkstattauftrag in 3 Schritten anlegen"
      steps={[
        { label: 'Fahrzeug' },
        { label: 'Details' },
        { label: 'Mitarbeiter' },
        { label: 'Fertig' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1 — Fahrzeug wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={enrichedFahrzeuge.map(f => ({
            id: f.record_id,
            title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell]
              .filter(Boolean)
              .join(' · '),
            subtitle: f.kundeName ? `Kunde: ${f.kundeName}` : 'Kein Kunde zugeordnet',
            icon: <IconCar size={20} className="text-primary" />,
          }))}
          onSelect={(id) => {
            setSelectedFahrzeugId(id);
            setStep(2);
          }}
          searchPlaceholder="Kennzeichen, Marke oder Modell suchen …"
          emptyText="Kein Fahrzeug gefunden"
          emptyIcon={<IconCar size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2 — Auftragsdetails */}
      {step === 2 && (
        selectedFahrzeugId ? (
          <div className="space-y-6">
            {/* Fahrzeug-Kontext */}
            {selectedFahrzeug && (
              <div className="rounded-2xl border bg-secondary/50 p-4 flex items-center gap-3">
                <IconCar size={20} className="text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="font-medium truncate">
                    {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  {selectedFahrzeug.kundeName && (
                    <p className="text-sm text-muted-foreground truncate">
                      Kunde: {selectedFahrzeug.kundeName}
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Auftragsnummer <span className="text-destructive">*</span>
                  </label>
                  <Input
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z.B. AU-2026-001"
                  />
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
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Fertigstellungsdatum</label>
                  <Input
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-sm font-medium">
                    Status <span className="text-destructive">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {STATUS_OPTIONS.map(opt => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => setStatusKey(opt.key)}
                        className={`px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                          statusKey === opt.key
                            ? 'bg-primary text-primary-foreground border-primary'
                            : 'bg-background border-border hover:bg-secondary'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">
                  Arbeitsbeschreibung <span className="text-destructive">*</span>
                </label>
                <Textarea
                  value={arbeitsbeschreibung}
                  onChange={e => setArbeitsbeschreibung(e.target.value)}
                  placeholder="Welche Arbeiten sollen durchgeführt werden?"
                  rows={4}
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Ersatzteile</label>
                <Textarea
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Benötigte Ersatzteile (optional)"
                  rows={3}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.5"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z.B. 2.5"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium">Interne Notizen</label>
                <Textarea
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Interne Hinweise (optional)"
                  rows={3}
                />
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(1)}>
                Zurück
              </Button>
              <Button
                disabled={!step2Valid}
                onClick={() => setStep(3)}
                className="flex-1"
              >
                Weiter zu Mitarbeitern
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht die Fahrzeugauswahl aus Schritt 1.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* Step 3 — Mitarbeiter zuweisen */}
      {step === 3 && (
        selectedFahrzeugId && auftragsnummer ? (
          <div className="space-y-6">
            {/* Zusammenfassung */}
            <div className="rounded-2xl border bg-secondary/50 p-4 space-y-2">
              <div className="flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary shrink-0" />
                <span className="font-medium">Auftrag {auftragsnummer}</span>
              </div>
              {selectedFahrzeug && (
                <p className="text-sm text-muted-foreground pl-6">
                  {[selectedFahrzeug.fields.kennzeichen, selectedFahrzeug.fields.marke, selectedFahrzeug.fields.modell]
                    .filter(Boolean)
                    .join(' · ')}
                  {selectedFahrzeug.kundeName ? ` · ${selectedFahrzeug.kundeName}` : ''}
                </p>
              )}
            </div>

            {/* Mitarbeiter auswählen */}
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <IconUsers size={18} className="text-primary" />
                <h3 className="font-medium">Mitarbeiter zuweisen</h3>
                {selectedMitarbeiter.size > 0 && (
                  <Badge variant="secondary">{selectedMitarbeiter.size} ausgewählt</Badge>
                )}
              </div>
              <p className="text-sm text-muted-foreground">
                Wähle einen oder mehrere Mitarbeiter für diesen Auftrag aus (optional).
              </p>

              {mitarbeiter.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground text-sm">
                  Keine Mitarbeiter gefunden.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(mitarbeiter as Mitarbeiter[]).map(m => {
                    const isSelected = selectedMitarbeiter.has(m.record_id);
                    const name = [m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ');
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`rounded-2xl border p-4 text-left transition-colors flex items-center gap-3 ${
                          isSelected
                            ? 'border-primary bg-primary/5'
                            : 'border-border bg-card hover:bg-secondary/50'
                        }`}
                      >
                        <div className={`rounded-full p-2 shrink-0 ${isSelected ? 'bg-primary/10' : 'bg-secondary'}`}>
                          <IconUser size={16} className={isSelected ? 'text-primary' : 'text-muted-foreground'} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="font-medium truncate">{name || 'Unbekannter Mitarbeiter'}</p>
                          {m.fields.position?.label && (
                            <p className="text-xs text-muted-foreground truncate">
                              {m.fields.position.label}
                            </p>
                          )}
                        </div>
                        {isSelected && (
                          <IconCheck size={16} className="text-primary shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {saveError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 p-3 text-sm text-destructive">
                Fehler beim Speichern: {saveError}
              </div>
            )}

            <div className="flex gap-3 pt-2">
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück
              </Button>
              <Button
                onClick={handleSave}
                disabled={saving}
                className="flex-1"
              >
                {saving ? 'Wird gespeichert …' : 'Auftrag anlegen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Dieser Schritt braucht die Daten aus Schritt 1 und 2.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}

      {/* Step 4 — Erfolg */}
      {step === 4 && (
        createdAuftragsnummer ? (
          <div className="text-center py-12 space-y-6">
            <div className="flex justify-center">
              <div className="rounded-full bg-primary/10 p-6">
                <IconCheck size={40} className="text-primary" />
              </div>
            </div>
            <div className="space-y-2">
              <h2 className="text-2xl font-bold">Auftrag angelegt!</h2>
              <p className="text-muted-foreground">
                Auftrag <span className="font-semibold text-foreground">{createdAuftragsnummer}</span> wurde erfolgreich erstellt.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={handleReset} variant="outline">
                Neuen Auftrag anlegen
              </Button>
              <Button asChild>
                <a href="#/">Zurück zum Dashboard</a>
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">
              Kein abgeschlossener Auftrag gefunden.
            </p>
            <Button variant="outline" onClick={() => setStep(1)}>
              Neu starten
            </Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
