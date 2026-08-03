/**
 * Neuer Auftrag — 4-Schritt-Wizard zum Anlegen eines Werkstattauftrags.
 * Steps: 1) Kunde wählen → 2) Fahrzeug wählen → 3) Auftragsdetails erfassen → 4) Mitarbeiter zuweisen.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry, updateAuftraegeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { format } from 'date-fns';
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconUsers,
  IconCheck,
  IconArrowLeft,
  IconArrowRight,
} from '@tabler/icons-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';

const APP_ID_KUNDEN = '6a6aebc6e79326c051d9e3e8';
const APP_ID_FAHRZEUGE = '6a6aebca3a976c95f329f828';
const APP_ID_MITARBEITER = '6a6aebcb9497a0de6c8bfed6';

const STATUS_OPTIONS = (LOOKUP_OPTIONS['auftraege']?.['status'] ?? []) as { key: string; label: string }[];

const STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Details' },
  { label: 'Mitarbeiter' },
];

export default function NeuerAuftragPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialStep = Math.min(Math.max(parseInt(searchParams.get('step') ?? '1', 10), 1), 4);

  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  const [currentStep, setCurrentStep] = useState(initialStep);
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [selectedMitarbeiter, setSelectedMitarbeiter] = useState<Set<string>>(new Set());
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Step 3 form state
  const today = format(new Date(), 'yyyy-MM-dd');
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(today);
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [status, setStatus] = useState('offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');

  // New Kunde mini-form
  const [showCreateKunde, setShowCreateKunde] = useState(false);
  const [newKundeVorname, setNewKundeVorname] = useState('');
  const [newKundeNachname, setNewKundeNachname] = useState('');
  const [newKundeTelefon, setNewKundeTelefon] = useState('');
  const [newKundeEmail, setNewKundeEmail] = useState('');

  // New Fahrzeug mini-form
  const [showCreateFahrzeug, setShowCreateFahrzeug] = useState(false);
  const [newFzKennzeichen, setNewFzKennzeichen] = useState('');
  const [newFzMarke, setNewFzMarke] = useState('');
  const [newFzModell, setNewFzModell] = useState('');
  const [newFzBaujahr, setNewFzBaujahr] = useState('');

  const goToStep = (step: number) => {
    setCurrentStep(step);
    setSearchParams({ step: String(step) });
  };

  const filteredFahrzeuge = selectedKunde
    ? fahrzeuge.filter(
        (fz) => extractRecordId(fz.fields.kunde) === selectedKunde.record_id
      )
    : [];

  const handleCreateKunde = async () => {
    if (!newKundeVorname.trim() || !newKundeNachname.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await LivingAppsService.createKundenEntry({
        vorname: newKundeVorname.trim(),
        nachname: newKundeNachname.trim(),
        telefon: newKundeTelefon.trim() || undefined,
        email: newKundeEmail.trim() || undefined,
      });
      await fetchAll();
      setSelectedKunde({ record_id: result.record_id, fields: { vorname: newKundeVorname.trim(), nachname: newKundeNachname.trim(), telefon: newKundeTelefon.trim(), email: newKundeEmail.trim() } } as Kunden);
      setShowCreateKunde(false);
      setNewKundeVorname('');
      setNewKundeNachname('');
      setNewKundeTelefon('');
      setNewKundeEmail('');
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : 'Fehler beim Anlegen');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFahrzeug = async () => {
    if (!newFzKennzeichen.trim() || !selectedKunde) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await LivingAppsService.createFahrzeugeEntry({
        kennzeichen: newFzKennzeichen.trim(),
        marke: newFzMarke.trim() || undefined,
        modell: newFzModell.trim() || undefined,
        baujahr: newFzBaujahr ? parseInt(newFzBaujahr, 10) : undefined,
        kunde: createRecordUrl(APP_ID_KUNDEN, selectedKunde.record_id),
      });
      await fetchAll();
      setSelectedFahrzeug({ record_id: result.record_id, fields: { kennzeichen: newFzKennzeichen.trim(), marke: newFzMarke.trim(), modell: newFzModell.trim(), baujahr: newFzBaujahr ? parseInt(newFzBaujahr, 10) : undefined, kunde: createRecordUrl(APP_ID_KUNDEN, selectedKunde.record_id) } } as unknown as Fahrzeuge);
      setShowCreateFahrzeug(false);
      setNewFzKennzeichen('');
      setNewFzMarke('');
      setNewFzModell('');
      setNewFzBaujahr('');
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : 'Fehler beim Anlegen');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateAuftrag = async () => {
    if (!auftragsnummer.trim() || !eingangsdatum || !status || !arbeitsbeschreibung.trim() || !selectedKunde || !selectedFahrzeug) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const result = await LivingAppsService.createAuftraegeEntry({
        auftragsnummer: auftragsnummer.trim(),
        eingangsdatum,
        fertigstellungsdatum: fertigstellungsdatum || undefined,
        status,
        arbeitsbeschreibung: arbeitsbeschreibung.trim(),
        ersatzteile: ersatzteile.trim() || undefined,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        interne_notizen: interneNotizen.trim() || undefined,
        kunde: createRecordUrl(APP_ID_KUNDEN, selectedKunde.record_id),
        fahrzeug: createRecordUrl(APP_ID_FAHRZEUGE, selectedFahrzeug.record_id),
      });
      setCreatedAuftragId(result.record_id);
      goToStep(4);
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : 'Fehler beim Anlegen des Auftrags');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleMitarbeiter = (id: string) => {
    setSelectedMitarbeiter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAssignMitarbeiter = async () => {
    if (!createdAuftragId) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const urls = Array.from(selectedMitarbeiter).map((id) =>
        createRecordUrl(APP_ID_MITARBEITER, id)
      );
      await LivingAppsService.updateAuftraegeEntry(createdAuftragId, {
        mitarbeiter: urls.length > 0 ? urls : undefined,
      });
      goToStep(5 as number);
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : 'Fehler beim Zuweisen der Mitarbeiter');
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMitarbeiterList = mitarbeiter.filter((m) =>
    selectedMitarbeiter.has(m.record_id)
  );

  const isStep3Valid =
    auftragsnummer.trim() &&
    eingangsdatum &&
    status &&
    arbeitsbeschreibung.trim() &&
    selectedKunde &&
    selectedFahrzeug;

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      steps={STEPS}
      currentStep={currentStep - 1}
      onStepChange={(s) => setCurrentStep(s + 1)}
      loading={loading}
      error={error}
    >
      {/* Step 1: Kunde wählen */}
      {currentStep === 1 && (
        <div className="space-y-4">
          <EntitySelectStep
            items={kunden.map((k) => ({
              id: k.record_id,
              title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim(),
              subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            }))}
            onSelect={(id: string) => {
              const found = kunden.find((k) => k.record_id === id) ?? null;
              setSelectedKunde(found);
              setSelectedFahrzeug(null);
            }}
            searchPlaceholder="Kunde suchen…"
            createLabel="Neuen Kunden anlegen"
            onCreateNew={() => setShowCreateKunde(true)}
          />

          {showCreateKunde && (
            <div className="rounded-2xl border p-4 space-y-3 bg-muted/30">
              <p className="font-medium text-sm">Neuen Kunden anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Vorname *</Label>
                  <Input value={newKundeVorname} onChange={(e) => setNewKundeVorname(e.target.value)} placeholder="Vorname" />
                </div>
                <div className="space-y-1">
                  <Label>Nachname *</Label>
                  <Input value={newKundeNachname} onChange={(e) => setNewKundeNachname(e.target.value)} placeholder="Nachname" />
                </div>
                <div className="space-y-1">
                  <Label>Telefon</Label>
                  <Input value={newKundeTelefon} onChange={(e) => setNewKundeTelefon(e.target.value)} placeholder="Telefonnummer" />
                </div>
                <div className="space-y-1">
                  <Label>E-Mail</Label>
                  <Input type="email" value={newKundeEmail} onChange={(e) => setNewKundeEmail(e.target.value)} placeholder="email@beispiel.de" />
                </div>
              </div>
              {submitError && <p className="text-sm text-destructive">{submitError}</p>}
              <div className="flex gap-2">
                <Button onClick={handleCreateKunde} disabled={submitting || !newKundeVorname.trim() || !newKundeNachname.trim()}>
                  Anlegen
                </Button>
                <Button variant="ghost" onClick={() => setShowCreateKunde(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <Button
              onClick={() => goToStep(2)}
              disabled={!selectedKunde}
              className="gap-2"
            >
              Weiter <IconArrowRight size={16} />
            </Button>
          </div>
        </div>
      )}

      {/* Step 2: Fahrzeug wählen */}
      {currentStep === 2 && (
        <div className="space-y-4">
          {selectedKunde && (
            <div className="rounded-xl bg-muted/40 px-4 py-2 text-sm flex items-center gap-2">
              <IconUser size={14} className="text-muted-foreground" />
              <span className="text-muted-foreground">Kunde:</span>
              <span className="font-medium">{`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}</span>
            </div>
          )}

          <EntitySelectStep
            items={filteredFahrzeuge.map((fz) => ({
              id: fz.record_id,
              title: fz.fields.kennzeichen ?? '—',
              subtitle: [fz.fields.marke, fz.fields.modell, fz.fields.baujahr ? String(fz.fields.baujahr) : ''].filter(Boolean).join(' · '),
            }))}
            onSelect={(id: string) => {
              const found = filteredFahrzeuge.find((fz) => fz.record_id === id) ?? null;
              setSelectedFahrzeug(found);
            }}
            searchPlaceholder="Kennzeichen oder Modell suchen…"
            createLabel="Neues Fahrzeug anlegen"
            onCreateNew={() => setShowCreateFahrzeug(true)}
          />

          {showCreateFahrzeug && (
            <div className="rounded-2xl border p-4 space-y-3 bg-muted/30">
              <p className="font-medium text-sm">Neues Fahrzeug anlegen</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label>Kennzeichen *</Label>
                  <Input value={newFzKennzeichen} onChange={(e) => setNewFzKennzeichen(e.target.value)} placeholder="z.B. B-AB 1234" />
                </div>
                <div className="space-y-1">
                  <Label>Marke</Label>
                  <Input value={newFzMarke} onChange={(e) => setNewFzMarke(e.target.value)} placeholder="z.B. VW" />
                </div>
                <div className="space-y-1">
                  <Label>Modell</Label>
                  <Input value={newFzModell} onChange={(e) => setNewFzModell(e.target.value)} placeholder="z.B. Golf" />
                </div>
                <div className="space-y-1">
                  <Label>Baujahr</Label>
                  <Input type="number" value={newFzBaujahr} onChange={(e) => setNewFzBaujahr(e.target.value)} placeholder="z.B. 2020" min="1900" max="2100" />
                </div>
              </div>
              {submitError && <p className="text-sm text-destructive">{submitError}</p>}
              <div className="flex gap-2">
                <Button onClick={handleCreateFahrzeug} disabled={submitting || !newFzKennzeichen.trim()}>
                  Anlegen
                </Button>
                <Button variant="ghost" onClick={() => setShowCreateFahrzeug(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => goToStep(1)} className="gap-2">
              <IconArrowLeft size={16} /> Zurück
            </Button>
            <Button onClick={() => goToStep(3)} disabled={!selectedFahrzeug} className="gap-2">
              Weiter <IconArrowRight size={16} />
            </Button>
          </div>
        </div>
      )}

      {/* Step 3: Auftragsdetails */}
      {currentStep === 3 && (
        <div className="space-y-4">
          {selectedKunde && selectedFahrzeug && (
            <div className="rounded-xl bg-muted/40 px-4 py-2 text-sm flex flex-wrap gap-4">
              <span className="flex items-center gap-1">
                <IconUser size={14} className="text-muted-foreground" />
                <span className="text-muted-foreground">Kunde:</span>
                <span className="font-medium">{`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}</span>
              </span>
              <span className="flex items-center gap-1">
                <IconCar size={14} className="text-muted-foreground" />
                <span className="text-muted-foreground">Fahrzeug:</span>
                <span className="font-medium">{selectedFahrzeug.fields.kennzeichen}</span>
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1">
              <Label>Auftragsnummer *</Label>
              <Input value={auftragsnummer} onChange={(e) => setAuftragsnummer(e.target.value)} placeholder="z.B. AU-2026-001" />
            </div>
            <div className="space-y-1">
              <Label>Status *</Label>
              <Select value={status} onValueChange={setStatus}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Status wählen" />
                </SelectTrigger>
                <SelectContent>
                  {STATUS_OPTIONS.map((opt) => (
                    <SelectItem key={opt.key} value={opt.key}>
                      {opt.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Eingangsdatum *</Label>
              <Input type="date" value={eingangsdatum} onChange={(e) => setEingangsdatum(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Fertigstellungsdatum</Label>
              <Input type="date" value={fertigstellungsdatum} onChange={(e) => setFertigstellungsdatum(e.target.value)} />
            </div>
            <div className="space-y-1">
              <Label>Arbeitszeit (Stunden)</Label>
              <Input type="number" value={arbeitszeitStunden} onChange={(e) => setArbeitszeitStunden(e.target.value)} placeholder="z.B. 2.5" min="0" step="0.5" />
            </div>
          </div>

          <div className="space-y-1">
            <Label>Arbeitsbeschreibung *</Label>
            <Textarea value={arbeitsbeschreibung} onChange={(e) => setArbeitsbeschreibung(e.target.value)} placeholder="Was soll gemacht werden?" rows={3} />
          </div>

          <div className="space-y-1">
            <Label>Ersatzteile</Label>
            <Textarea value={ersatzteile} onChange={(e) => setErsatzteile(e.target.value)} placeholder="Benötigte Ersatzteile auflisten…" rows={2} />
          </div>

          <div className="space-y-1">
            <Label>Interne Notizen</Label>
            <Textarea value={interneNotizen} onChange={(e) => setInterneNotizen(e.target.value)} placeholder="Interne Anmerkungen…" rows={2} />
          </div>

          {submitError && <p className="text-sm text-destructive">{submitError}</p>}

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => goToStep(2)} className="gap-2">
              <IconArrowLeft size={16} /> Zurück
            </Button>
            <Button onClick={handleCreateAuftrag} disabled={submitting || !isStep3Valid} className="gap-2">
              {submitting ? 'Wird gespeichert…' : <>Auftrag anlegen <IconArrowRight size={16} /></>}
            </Button>
          </div>
        </div>
      )}

      {/* Step 4: Mitarbeiter zuweisen */}
      {currentStep === 4 && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Wähle einen oder mehrere Mitarbeiter für diesen Auftrag aus.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mitarbeiter.map((m) => {
              const isSelected = selectedMitarbeiter.has(m.record_id);
              const positionLabel = typeof m.fields.position === 'object' && m.fields.position !== null
                ? (m.fields.position as { label: string }).label
                : String(m.fields.position ?? '');
              return (
                <button
                  key={m.record_id}
                  type="button"
                  onClick={() => toggleMitarbeiter(m.record_id)}
                  className={`rounded-xl border p-4 text-left transition-colors w-full ${
                    isSelected
                      ? 'border-primary bg-primary/5 ring-1 ring-primary'
                      : 'border-border hover:border-primary/50'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium truncate">
                        {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim()}
                      </p>
                      {positionLabel && (
                        <p className="text-sm text-muted-foreground truncate">{positionLabel}</p>
                      )}
                    </div>
                    {isSelected && (
                      <IconCheck size={18} className="text-primary shrink-0 mt-0.5" />
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {submitError && <p className="text-sm text-destructive">{submitError}</p>}

          <div className="flex justify-between pt-2">
            <Button variant="outline" onClick={() => goToStep(3)} className="gap-2">
              <IconArrowLeft size={16} /> Zurück
            </Button>
            <Button onClick={handleAssignMitarbeiter} disabled={submitting} className="gap-2">
              {submitting ? 'Wird gespeichert…' : <>Abschließen <IconCheck size={16} /></>}
            </Button>
          </div>
        </div>
      )}

      {/* Success state (step 5) */}
      {(currentStep as number) >= 5 && (
        <div className="space-y-6 text-center py-4">
          <div className="flex justify-center">
            <div className="rounded-full bg-green-100 p-4">
              <IconCheck size={32} className="text-green-600" />
            </div>
          </div>
          <div>
            <h2 className="text-xl font-semibold">Auftrag angelegt!</h2>
            <p className="text-muted-foreground mt-1 text-sm">Der Werkstattauftrag wurde erfolgreich erstellt.</p>
          </div>

          <div className="rounded-xl border p-4 text-left space-y-2 max-w-sm mx-auto">
            <div className="flex items-center gap-2 text-sm">
              <IconClipboardList size={14} className="text-muted-foreground" />
              <span className="text-muted-foreground">Auftragsnummer:</span>
              <span className="font-medium">{auftragsnummer}</span>
            </div>
            {selectedKunde && (
              <div className="flex items-center gap-2 text-sm">
                <IconUser size={14} className="text-muted-foreground" />
                <span className="text-muted-foreground">Kunde:</span>
                <span className="font-medium">{`${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()}</span>
              </div>
            )}
            {selectedFahrzeug && (
              <div className="flex items-center gap-2 text-sm">
                <IconCar size={14} className="text-muted-foreground" />
                <span className="text-muted-foreground">Fahrzeug:</span>
                <span className="font-medium">{selectedFahrzeug.fields.kennzeichen}</span>
              </div>
            )}
            {selectedMitarbeiterList.length > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <IconUsers size={14} className="text-muted-foreground" />
                <span className="text-muted-foreground">Mitarbeiter:</span>
                <span className="font-medium">{selectedMitarbeiterList.length} zugewiesen</span>
              </div>
            )}
          </div>

          {selectedMitarbeiterList.length > 0 && (
            <div className="flex flex-wrap justify-center gap-2">
              {selectedMitarbeiterList.map((m) => (
                <Badge key={m.record_id} variant="secondary">
                  {`${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim()}
                </Badge>
              ))}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
            <Button
              onClick={() => {
                setCurrentStep(1);
                setSelectedKunde(null);
                setSelectedFahrzeug(null);
                setSelectedMitarbeiter(new Set());
                setCreatedAuftragId(null);
                setAuftragsnummer('');
                setEingangsdatum(today);
                setFertigstellungsdatum('');
                setStatus('offen');
                setArbeitsbeschreibung('');
                setErsatzteile('');
                setArbeitszeitStunden('');
                setInterneNotizen('');
                setSubmitError(null);
                setSearchParams({ step: '1' });
              }}
              variant="outline"
            >
              Neuen Auftrag anlegen
            </Button>
            <Button asChild>
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
