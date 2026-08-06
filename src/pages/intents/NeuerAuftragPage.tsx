/**
 * Neuer Auftrag — 4-Schritt-Wizard zum Anlegen eines Werkstattauftrags.
 * Steps: 1) Kunde wählen/anlegen → 2) Fahrzeug wählen/anlegen → 3) Auftragsdaten erfassen → 4) Mitarbeiter zuweisen & Auftrag erstellen.
 * Reads: kunden, fahrzeuge, mitarbeiter. Writes: auftraege (createAuftraegeEntry), kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IconCar, IconUser, IconUserPlus, IconBuildingFactory2, IconCheck, IconUsers } from '@tabler/icons-react';

const STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const KRAFTSTOFF_OPTIONS = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

const WIZARD_STEPS = [
  { label: 'Kunde' },
  { label: 'Fahrzeug' },
  { label: 'Auftrag' },
  { label: 'Mitarbeiter' },
];

export default function NeuerAuftragPage() {
  const { kunden, fahrzeuge, mitarbeiter, fetchAll, loading, error } = useDashboardData();

  const [step, setStep] = useState(1);

  // Schritt 1: Kunde
  const [selectedKundeId, setSelectedKundeId] = useState('');
  const [showKundeForm, setShowKundeForm] = useState(false);
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);

  // Schritt 2: Fahrzeug
  const [selectedFahrzeugId, setSelectedFahrzeugId] = useState('');
  const [showFahrzeugForm, setShowFahrzeugForm] = useState(false);
  const [fahrzeugKennzeichen, setFahrzeugKennzeichen] = useState('');
  const [fahrzeugMarke, setFahrzeugMarke] = useState('');
  const [fahrzeugModell, setFahrzeugModell] = useState('');
  const [fahrzeugKraftstoffKey, setFahrzeugKraftstoffKey] = useState('none');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);

  // Schritt 3: Auftragsdaten
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [statusKey, setStatusKey] = useState(STATUS_OPTIONS[0]?.key ?? 'offen');

  // Schritt 4: Mitarbeiter & Erstellen
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdAuftragId, setCreatedAuftragId] = useState('');

  const handleKundeCreate = async () => {
    if (!kundeVorname || !kundeNachname) return;
    setKundeCreating(true);
    try {
      const created = await LivingAppsService.createKundenEntry({ vorname: kundeVorname, nachname: kundeNachname, telefon: kundeTelefon || undefined, email: kundeEmail || undefined });
      await fetchAll();
      setShowKundeForm(false);
      setKundeVorname('');
      setKundeNachname('');
      setKundeTelefon('');
      setKundeEmail('');
      setSelectedKundeId(created.record_id);
      setStep(2);
    } finally {
      setKundeCreating(false);
    }
  };

  const handleFahrzeugCreate = async () => {
    if (!fahrzeugKennzeichen || !fahrzeugMarke || !fahrzeugModell) return;
    setFahrzeugCreating(true);
    try {
      const payload: Record<string, unknown> = {
        kennzeichen: fahrzeugKennzeichen,
        marke: fahrzeugMarke,
        modell: fahrzeugModell,
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
      };
      if (fahrzeugKraftstoffKey && fahrzeugKraftstoffKey !== 'none') {
        payload.kraftstoffart = fahrzeugKraftstoffKey;
      }
      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugForm(false);
      setFahrzeugKennzeichen('');
      setFahrzeugMarke('');
      setFahrzeugModell('');
      setFahrzeugKraftstoffKey('none');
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

  const handleSubmit = async () => {
    if (!auftragsnummer || !arbeitsbeschreibung || !eingangsdatum || !statusKey) return;
    setSubmitting(true);
    setSubmitError('');
    try {
      let aid = createdAuftragId;
      if (!aid) {
        const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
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
          interne_notizen: interneNotizen || undefined,
          kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKundeId),
          fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeugId),
          mitarbeiter: mitarbeiterUrls.length > 0 ? mitarbeiterUrls : undefined,
        });
        aid = result.record_id;
        setCreatedAuftragId(aid);
      }
    } catch (e: unknown) {
      setSubmitError(e instanceof Error ? e.message : 'Fehler beim Anlegen des Auftrags.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedKundeId('');
    setSelectedFahrzeugId('');
    setAuftragsnummer('');
    setArbeitsbeschreibung('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setStatusKey(STATUS_OPTIONS[0]?.key ?? 'offen');
    setSelectedMitarbeiterIds(new Set());
    setCreatedAuftragId('');
    setSubmitError('');
  };

  const kundeForStep2 = kunden.find(k => k.record_id === selectedKundeId);
  const fahrzeugForStep4 = fahrzeuge.find(f => f.record_id === selectedFahrzeugId);

  const filteredFahrzeuge = fahrzeuge.filter(f =>
    selectedKundeId ? extractRecordId(f.fields.kunde) === selectedKundeId : true
  );

  return (
    <IntentWizardShell
      title="Neuer Auftrag"
      subtitle="Werkstattauftrag in 4 Schritten anlegen"
      steps={WIZARD_STEPS}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Schritt 1: Kunde wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map(k => ({
            id: k.record_id,
            title: [k.fields.vorname, k.fields.nachname].filter(Boolean).join(' ') || k.record_id,
            subtitle: [k.fields.telefon, k.fields.email].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={(id) => { setSelectedKundeId(id); setStep(2); }}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => setShowKundeForm(true)}
          searchPlaceholder="Kunde suchen …"
          emptyText="Kein Kunde gefunden"
          createDialog={showKundeForm && (
            <div className="rounded-2xl border bg-card p-4 space-y-3">
              <div className="flex items-center gap-2 mb-1">
                <IconUserPlus size={18} className="text-primary" />
                <span className="font-semibold text-sm">Neuen Kunden anlegen</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input
                  placeholder="Vorname *"
                  value={kundeVorname}
                  onChange={e => setKundeVorname(e.target.value)}
                />
                <Input
                  placeholder="Nachname *"
                  value={kundeNachname}
                  onChange={e => setKundeNachname(e.target.value)}
                />
                <Input
                  placeholder="Telefon"
                  type="tel"
                  value={kundeTelefon}
                  onChange={e => setKundeTelefon(e.target.value)}
                />
                <Input
                  placeholder="E-Mail"
                  type="email"
                  value={kundeEmail}
                  onChange={e => setKundeEmail(e.target.value)}
                />
              </div>
              <div className="flex gap-2">
                <Button
                  disabled={!kundeVorname || !kundeNachname || kundeCreating}
                  onClick={handleKundeCreate}
                >
                  {kundeCreating ? 'Wird angelegt …' : 'Anlegen & weiter'}
                </Button>
                <Button variant="outline" onClick={() => setShowKundeForm(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          )}
        />
      )}

      {/* Schritt 2: Fahrzeug wählen */}
      {step === 2 && (
        selectedKundeId ? (
          <div className="space-y-4">
            {kundeForStep2 && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground bg-secondary rounded-xl px-4 py-2">
                <IconUser size={15} />
                <span>Kunde: <strong className="text-foreground">{[kundeForStep2.fields.vorname, kundeForStep2.fields.nachname].filter(Boolean).join(' ')}</strong></span>
              </div>
            )}
            <EntitySelectStep
              items={filteredFahrzeuge.map(f => ({
                id: f.record_id,
                title: [f.fields.kennzeichen, f.fields.marke, f.fields.modell].filter(Boolean).join(' · ') || f.record_id,
                subtitle: f.fields.kraftstoffart?.label,
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={(id) => { setSelectedFahrzeugId(id); setStep(3); }}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugForm(true)}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText="Kein Fahrzeug für diesen Kunden gefunden"
              createDialog={showFahrzeugForm && (
                <div className="rounded-2xl border bg-card p-4 space-y-3">
                  <div className="flex items-center gap-2 mb-1">
                    <IconCar size={18} className="text-primary" />
                    <span className="font-semibold text-sm">Neues Fahrzeug anlegen</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Input
                      placeholder="Kennzeichen *"
                      value={fahrzeugKennzeichen}
                      onChange={e => setFahrzeugKennzeichen(e.target.value)}
                    />
                    <Input
                      placeholder="Marke *"
                      value={fahrzeugMarke}
                      onChange={e => setFahrzeugMarke(e.target.value)}
                    />
                    <Input
                      placeholder="Modell *"
                      value={fahrzeugModell}
                      onChange={e => setFahrzeugModell(e.target.value)}
                    />
                    <Select value={fahrzeugKraftstoffKey} onValueChange={setFahrzeugKraftstoffKey}>
                      <SelectTrigger>
                        <SelectValue placeholder="Kraftstoffart" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Keine Angabe</SelectItem>
                        {KRAFTSTOFF_OPTIONS.map(o => (
                          <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      disabled={!fahrzeugKennzeichen || !fahrzeugMarke || !fahrzeugModell || fahrzeugCreating}
                      onClick={handleFahrzeugCreate}
                    >
                      {fahrzeugCreating ? 'Wird angelegt …' : 'Anlegen & weiter'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowFahrzeugForm(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              )}
            />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Zurück zu Schritt 1</Button>
          </div>
        )
      )}

      {/* Schritt 3: Auftragsdaten erfassen */}
      {step === 3 && (
        selectedKundeId && selectedFahrzeugId ? (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
              {kundeForStep2 && (
                <span className="bg-secondary rounded-xl px-3 py-1 flex items-center gap-1">
                  <IconUser size={13} />
                  {[kundeForStep2.fields.vorname, kundeForStep2.fields.nachname].filter(Boolean).join(' ')}
                </span>
              )}
              {fahrzeugForStep4 && (
                <span className="bg-secondary rounded-xl px-3 py-1 flex items-center gap-1">
                  <IconCar size={13} />
                  {[fahrzeugForStep4.fields.kennzeichen, fahrzeugForStep4.fields.marke, fahrzeugForStep4.fields.modell].filter(Boolean).join(' · ')}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium">Auftragsnummer *</label>
                <Input
                  placeholder="z. B. AU-2026-001"
                  value={auftragsnummer}
                  onChange={e => setAuftragsnummer(e.target.value)}
                />
              </div>
              <div className="space-y-1">
                <label className="text-sm font-medium">Status *</label>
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
              <div className="space-y-1">
                <label className="text-sm font-medium">Arbeitszeit (Stunden)</label>
                <Input
                  type="number"
                  placeholder="z. B. 2.5"
                  min="0"
                  step="0.5"
                  value={arbeitszeitStunden}
                  onChange={e => setArbeitszeitStunden(e.target.value)}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Arbeitsbeschreibung *</label>
              <Textarea
                placeholder="Welche Arbeiten sollen durchgeführt werden?"
                rows={3}
                value={arbeitsbeschreibung}
                onChange={e => setArbeitsbeschreibung(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Ersatzteile</label>
              <Textarea
                placeholder="Benötigte Ersatzteile auflisten …"
                rows={2}
                value={ersatzteile}
                onChange={e => setErsatzteile(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-sm font-medium">Interne Notizen</label>
              <Textarea
                placeholder="Nur für interne Zwecke …"
                rows={2}
                value={interneNotizen}
                onChange={e => setInterneNotizen(e.target.value)}
              />
            </div>
            <Button
              disabled={!auftragsnummer || !arbeitsbeschreibung || !eingangsdatum}
              onClick={() => setStep(4)}
              className="w-full sm:w-auto"
            >
              Weiter zu Schritt 4
            </Button>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Auswahl aus den Schritten 1 und 2.</p>
            <Button variant="outline" onClick={() => setStep(selectedKundeId ? 2 : 1)}>Zurück</Button>
          </div>
        )
      )}

      {/* Schritt 4: Mitarbeiter zuweisen & Auftrag erstellen */}
      {step === 4 && (
        selectedKundeId && selectedFahrzeugId && auftragsnummer && arbeitsbeschreibung ? (
          createdAuftragId ? (
            <div className="text-center py-12 space-y-4">
              <div className="flex justify-center">
                <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
                  <IconCheck size={32} className="text-primary" stroke={2} />
                </div>
              </div>
              <h2 className="text-xl font-bold">Auftrag angelegt!</h2>
              <p className="text-muted-foreground text-sm">
                Auftrag <strong>{auftragsnummer}</strong> wurde erfolgreich erstellt.
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-center pt-2">
                <Button onClick={handleReset}>Neuen Auftrag anlegen</Button>
                <a href="#/">
                  <Button variant="outline" className="w-full">Zurück zum Dashboard</Button>
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Zusammenfassung */}
              <div className="rounded-2xl border bg-card p-4 space-y-2">
                <h3 className="font-semibold text-sm">Zusammenfassung</h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                  <div className="flex items-center gap-2">
                    <IconUser size={16} className="text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">Kunde</div>
                      <div className="font-medium truncate">
                        {kundeForStep2 ? [kundeForStep2.fields.vorname, kundeForStep2.fields.nachname].filter(Boolean).join(' ') : selectedKundeId}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconCar size={16} className="text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">Fahrzeug</div>
                      <div className="font-medium truncate">
                        {fahrzeugForStep4 ? [fahrzeugForStep4.fields.kennzeichen, fahrzeugForStep4.fields.marke].filter(Boolean).join(' · ') : selectedFahrzeugId}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <IconUsers size={16} className="text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs text-muted-foreground">Mitarbeiter</div>
                      <div className="font-medium">{selectedMitarbeiterIds.size} ausgewählt</div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Mitarbeiter-Auswahl */}
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <IconBuildingFactory2 size={18} className="text-primary" />
                  <h3 className="font-semibold">Mitarbeiter zuweisen</h3>
                  <span className="text-xs text-muted-foreground ml-auto">Optional — mehrere möglich</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mitarbeiter.map(m => {
                    const selected = selectedMitarbeiterIds.has(m.record_id);
                    return (
                      <button
                        key={m.record_id}
                        type="button"
                        onClick={() => toggleMitarbeiter(m.record_id)}
                        className={`flex items-center gap-3 rounded-xl border p-3 text-left transition-colors w-full ${selected ? 'border-primary bg-primary/5' : 'border-border bg-card hover:bg-secondary'}`}
                      >
                        <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${selected ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground'}`}>
                          {selected ? <IconCheck size={16} stroke={2.5} /> : <IconUser size={16} />}
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium truncate text-sm">
                            {[m.fields.vorname, m.fields.nachname].filter(Boolean).join(' ') || m.record_id}
                          </div>
                          {m.fields.position && (
                            <div className="text-xs text-muted-foreground truncate">{m.fields.position.label}</div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {mitarbeiter.length === 0 && (
                  <p className="text-sm text-muted-foreground py-4 text-center">Keine Mitarbeiter vorhanden. Der Auftrag kann trotzdem angelegt werden.</p>
                )}
              </div>

              {submitError && (
                <p className="text-sm text-destructive bg-destructive/10 rounded-xl px-4 py-2">{submitError}</p>
              )}

              <Button
                disabled={submitting}
                onClick={handleSubmit}
                className="w-full sm:w-auto"
                size="lg"
              >
                {submitting ? 'Auftrag wird angelegt …' : 'Auftrag anlegen'}
              </Button>
            </div>
          )
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht Angaben aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
