/**
 * Auftrag abschliessen — 2-Schritt-Wizard.
 * Steps: 1) Auftrag wählen (nur offen/in_bearbeitung) → 2) Abschlussdetails & Rechnung erstellen.
 * Reads: auftraege, rechnungen. Writes: auftraege (updateAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */

import { useState, useMemo } from 'react';
import { format } from 'date-fns';
import { IconCheckbox, IconFileInvoice, IconAlertTriangle } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { Auftraege } from '@/types/app';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';

const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];
const AUFTRAG_STATUS_OPTIONS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];

const ELIGIBLE_STATUS_KEYS = new Set(['offen', 'in_bearbeitung']);

export default function AuftragAbschliessenPage() {
  const { auftraege, rechnungen, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedAuftragId, setSelectedAuftragId] = useState<string | null>(null);

  // Step 2 form state
  const today = format(new Date(), 'yyyy-MM-dd');
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(today);
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [betragNetto, setBetragNetto] = useState('');
  const [zahlungsartKey, setZahlungsartKey] = useState(ZAHLUNGSART_OPTIONS[0]?.key ?? '');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [rechnungId, setRechnungId] = useState<string | null>(null);

  // Eligible auftraege: only offen or in_bearbeitung
  const eligibleAuftraege = useMemo(
    () => auftraege.filter(a => ELIGIBLE_STATUS_KEYS.has(a.fields.status?.key ?? '')),
    [auftraege]
  );

  // Count rechnungen per auftrag
  const rechnungenCountByAuftrag = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of rechnungen) {
      const auftragUrl = r.fields.auftrag;
      if (auftragUrl) {
        const id = extractRecordId(auftragUrl);
        if (id) counts[id] = (counts[id] ?? 0) + 1;
      }
    }
    return counts;
  }, [rechnungen]);

  const selectedAuftrag: Auftraege | undefined = useMemo(
    () => auftraege.find(a => a.record_id === selectedAuftragId),
    [auftraege, selectedAuftragId]
  );

  function handleSelectAuftrag(id: string) {
    const auftrag = auftraege.find(a => a.record_id === id);
    setSelectedAuftragId(id);
    if (auftrag) {
      setArbeitszeitStunden(auftrag.fields.arbeitszeit_stunden != null ? String(auftrag.fields.arbeitszeit_stunden) : '');
      setErsatzteile(auftrag.fields.ersatzteile ?? '');
    }
    setStep(2);
  }

  const nettoNum = parseFloat(betragNetto);
  const bruttoNum = isNaN(nettoNum) ? 0 : Math.round(nettoNum * 1.19 * 100) / 100;

  // Derived rechnungsnummer
  const rechnungsnummer = useMemo(() => {
    const dateStr = format(new Date(), 'yyyy-MM-dd');
    const nextNum = rechnungen.length + 1;
    return `RE-${dateStr}-${nextNum}`;
  }, [rechnungen.length]);

  async function handleAbschliessen() {
    if (!selectedAuftragId) return;
    if (!betragNetto || isNaN(nettoNum) || nettoNum <= 0) {
      setSaveError('Bitte einen gültigen Nettobetrag eingeben.');
      return;
    }

    setSaving(true);
    setSaveError(null);

    try {
      // Guard: don't create Rechnung twice on retry
      let currentRechnungId = rechnungId;

      // Step 1: update Auftrag
      await LivingAppsService.updateAuftraegeEntry(selectedAuftragId, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        arbeitszeit_stunden: arbeitszeitStunden ? parseFloat(arbeitszeitStunden) : undefined,
        ersatzteile: ersatzteile || undefined,
        interne_notizen: interneNotizen || undefined,
      });

      // Step 2: create Rechnung (only if not already created)
      if (!currentRechnungId) {
        const rechnung = await LivingAppsService.createRechnungenEntry({
          rechnungsnummer,
          rechnungsdatum: today,
          betrag_netto: nettoNum,
          betrag_brutto: bruttoNum,
          zahlungsstatus: 'offen',
          zahlungsart: zahlungsartKey || undefined,
          faelligkeitsdatum: faelligkeitsdatum || undefined,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftragId),
          notizen: '',
        });
        currentRechnungId = rechnung.record_id;
        setRechnungId(currentRechnungId);
      }

      await fetchAll();
      setStep(3);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : 'Unbekannter Fehler';
      setSaveError(`Fehler beim Speichern: ${msg}`);
    } finally {
      setSaving(false);
    }
  }

  function handleReset() {
    setStep(1);
    setSelectedAuftragId(null);
    setFertigstellungsdatum(today);
    setArbeitszeitStunden('');
    setErsatzteile('');
    setInterneNotizen('');
    setBetragNetto('');
    setZahlungsartKey(ZAHLUNGSART_OPTIONS[0]?.key ?? '');
    setFaelligkeitsdatum('');
    setSaveError(null);
    setRechnungId(null);
  }

  const statusLabel = (key: string) => AUFTRAG_STATUS_OPTIONS.find(o => o.key === key)?.label ?? key;

  return (
    <IntentWizardShell
      title="Auftrag abschliessen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={[{ label: 'Auftrag wählen' }, { label: 'Abschluss & Rechnung' }, { label: 'Fertig' }]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map(a => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
            subtitle: a.fields.arbeitsbeschreibung
              ? a.fields.arbeitsbeschreibung.slice(0, 80) + (a.fields.arbeitsbeschreibung.length > 80 ? '…' : '')
              : 'Keine Beschreibung',
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            stats: [
              {
                label: 'Rechnungen',
                value: rechnungenCountByAuftrag[a.record_id] ?? 0,
              },
              {
                label: 'Eingangsdatum',
                value: a.fields.eingangsdatum ?? '–',
              },
            ],
            icon: <IconCheckbox size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen oder laufenden Aufträge gefunden."
          emptyIcon={<IconCheckbox size={32} className="text-muted-foreground" />}
        />
      )}

      {/* Step 2: Abschlussdetails & Rechnung */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Auftrag summary */}
            <div className="rounded-2xl border bg-card p-4 space-y-1">
              <div className="flex items-center gap-2">
                <IconCheckbox size={18} className="text-primary" />
                <span className="font-medium">
                  {selectedAuftrag.fields.auftragsnummer ?? `Auftrag ${selectedAuftragId?.slice(-6)}`}
                </span>
                {selectedAuftrag.fields.status && (
                  <StatusBadge statusKey={selectedAuftrag.fields.status.key} label={selectedAuftrag.fields.status.label} />
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-sm text-muted-foreground line-clamp-2">
                  {selectedAuftrag.fields.arbeitsbeschreibung}
                </p>
              )}
            </div>

            {/* Abschlussdetails */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Abschlussdetails</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="fertigstellungsdatum">Fertigstellungsdatum</Label>
                  <Input
                    id="fertigstellungsdatum"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="arbeitszeit">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="arbeitszeit"
                    type="number"
                    min="0"
                    step="0.5"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z. B. 2.5"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="ersatzteile">Ersatzteile</Label>
                <Textarea
                  id="ersatzteile"
                  value={ersatzteile}
                  onChange={e => setErsatzteile(e.target.value)}
                  placeholder="Verwendete Ersatzteile …"
                  rows={3}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="interne_notizen">Interne Notizen</Label>
                <Textarea
                  id="interne_notizen"
                  value={interneNotizen}
                  onChange={e => setInterneNotizen(e.target.value)}
                  placeholder="Nur intern sichtbar …"
                  rows={2}
                />
              </div>
            </div>

            {/* Rechnung */}
            <div className="rounded-2xl border bg-card p-4 space-y-4">
              <div className="flex items-center gap-2">
                <IconFileInvoice size={18} className="text-primary" />
                <h3 className="font-semibold text-sm uppercase tracking-wide text-muted-foreground">Rechnung</h3>
              </div>

              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <span>Rechnungsnummer:</span>
                <span className="font-mono font-medium text-foreground">{rechnungsnummer}</span>
                <span>· Datum: {today}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="betrag_netto">Betrag netto (€) *</Label>
                  <Input
                    id="betrag_netto"
                    type="number"
                    min="0"
                    step="0.01"
                    value={betragNetto}
                    onChange={e => setBetragNetto(e.target.value)}
                    placeholder="0.00"
                  />
                  {betragNetto && !isNaN(nettoNum) && (
                    <p className="text-xs text-muted-foreground">
                      Brutto (inkl. 19 % MwSt.): <b>{bruttoNum.toFixed(2)} €</b>
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger id="zahlungsart">
                      <SelectValue placeholder="Zahlungsart wählen …" />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSART_OPTIONS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1 max-w-xs">
                <Label htmlFor="faelligkeitsdatum">Fälligkeitsdatum</Label>
                <Input
                  id="faelligkeitsdatum"
                  type="date"
                  value={faelligkeitsdatum}
                  onChange={e => setFaelligkeitsdatum(e.target.value)}
                />
              </div>
            </div>

            {saveError && (
              <div className="flex items-start gap-2 rounded-xl bg-destructive/10 p-3">
                <IconAlertTriangle size={16} className="text-destructive mt-0.5 shrink-0" />
                <p className="text-sm text-destructive">{saveError}</p>
              </div>
            )}

            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setStep(1)} disabled={saving}>
                Zurück
              </Button>
              <Button
                onClick={handleAbschliessen}
                disabled={saving || !betragNetto || isNaN(nettoNum) || nettoNum <= 0}
                className="flex-1"
              >
                {saving ? 'Wird gespeichert …' : 'Auftrag abschliessen & Rechnung erstellen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt die Auswahl aus Schritt 1.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Erfolg */}
      {step === 3 && (
        <div className="text-center py-12 space-y-6">
          <div className="flex flex-col items-center gap-3">
            <div className="rounded-full bg-primary/10 p-4">
              <IconCheckbox size={40} className="text-primary" />
            </div>
            <h2 className="text-xl font-semibold">Auftrag abgeschlossen</h2>
            <p className="text-sm text-muted-foreground max-w-sm">
              Der Auftrag wurde auf <b>Abgeschlossen</b> gesetzt und die Rechnung{' '}
              <b>{rechnungsnummer}</b> wurde erstellt.
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <Button onClick={handleReset} variant="outline">
              Weiteren Auftrag abschliessen
            </Button>
            <a href="#/">
              <Button>Zurück zum Dashboard</Button>
            </a>
          </div>
        </div>
      )}
    </IntentWizardShell>
  );
}
