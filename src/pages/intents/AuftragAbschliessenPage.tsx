/**
 * Auftrag abschließen & Rechnung erstellen — 3-Schritt-Wizard.
 * Steps: 1) Offenen Auftrag wählen → 2) Auftrag abschließen (Status + Fertigstellungsdatum) →
 *        3) Rechnung anlegen (verknüpft mit Auftrag) → Erfolgsübersicht.
 * Reads: auftraege (gefiltert: offen|in_bearbeitung|warten_auf_teile), enriched via kundeName.
 * Writes: updateAuftraegeEntry (status→abgeschlossen), createRechnungenEntry (verknüpft).
 * Composes: IntentWizardShell, EntitySelectStep, StatusBadge.
 */
import { useState } from 'react';
import { format } from 'date-fns';
import { IconCheck, IconFileInvoice, IconTool, IconAlertCircle } from '@tabler/icons-react';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { StatusBadge } from '@/components/blocks/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useDashboardData } from '@/hooks/useDashboardData';
import type { EnrichedAuftraege } from '@/types/enriched';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import { LivingAppsService, createRecordUrl } from '@/services/livingAppsService';

const ZAHLUNGSSTATUS_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const ZAHLUNGSART_OPTIONS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];

const TODAY = format(new Date(), 'yyyy-MM-dd');

export default function AuftragAbschliessenPage() {
  const { auftraege, loading, error, fetchAll } = useDashboardData();

  const [step, setStep] = useState(1);
  const [selectedAuftrag, setSelectedAuftrag] = useState<EnrichedAuftraege | null>(null);

  // Step 2 state
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState(TODAY);
  const [interneNotizen, setInterneNotizen] = useState('');
  const [abschliessenLoading, setAbschliessenLoading] = useState(false);
  const [abschliessenError, setAbschliessenError] = useState<string | null>(null);
  const [auftragAbgeschlossen, setAuftragAbgeschlossen] = useState(false);

  // Step 3 state
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(TODAY);
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatusKey, setZahlungsstatusKey] = useState(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
  const [zahlungsartKey, setZahlungsartKey] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [notizen, setNotizen] = useState('');
  const [rechnungLoading, setRechnungLoading] = useState(false);
  const [rechnungError, setRechnungError] = useState<string | null>(null);
  const [createdRechnung, setCreatedRechnung] = useState<{ id: string; rechnungsnummer: string; betrag: number; zahlungsstatusKey: string; zahlungsstatusLabel: string } | null>(null);

  const eligibleAuftraege = (auftraege as EnrichedAuftraege[]).filter(
    (a) => {
      const key = a.fields.status?.key;
      return key === 'offen' || key === 'in_bearbeitung' || key === 'warten_auf_teile';
    }
  );

  const handleSelectAuftrag = (id: string) => {
    const found = eligibleAuftraege.find((a) => a.record_id === id) ?? null;
    setSelectedAuftrag(found);
    setAuftragAbgeschlossen(false);
    setAbschliessenError(null);
    setStep(2);
  };

  const handleAbschliessen = async () => {
    if (!selectedAuftrag) return;
    setAbschliessenLoading(true);
    setAbschliessenError(null);
    try {
      await LivingAppsService.updateAuftraegeEntry(selectedAuftrag.record_id, {
        status: 'abgeschlossen',
        fertigstellungsdatum,
        interne_notizen: interneNotizen || undefined,
      });
      setAuftragAbgeschlossen(true);
      await fetchAll();
      setStep(3);
    } catch (err) {
      setAbschliessenError(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setAbschliessenLoading(false);
    }
  };

  const handleRechnungErstellen = async () => {
    if (!selectedAuftrag || !rechnungsnummer || !rechnungsdatum || !betragNetto) return;
    if (createdRechnung) {
      setStep(4);
      return;
    }
    setRechnungLoading(true);
    setRechnungError(null);
    try {
      const nettoNum = parseFloat(betragNetto);
      const bruttoNum = betragBrutto ? parseFloat(betragBrutto) : undefined;
      const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
        rechnungsnummer,
        rechnungsdatum,
        betrag_netto: nettoNum,
        betrag_brutto: bruttoNum,
        zahlungsstatus: zahlungsstatusKey,
        notizen: notizen || undefined,
        auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, selectedAuftrag.record_id),
      };
      if (zahlungsartKey !== 'none') {
        payload.zahlungsart = zahlungsartKey;
      }
      if (faelligkeitsdatum) {
        payload.faelligkeitsdatum = faelligkeitsdatum;
      }
      const result = await LivingAppsService.createRechnungenEntry(payload);
      const statusLabel = ZAHLUNGSSTATUS_OPTIONS.find((o) => o.key === zahlungsstatusKey)?.label ?? zahlungsstatusKey;
      setCreatedRechnung({
        id: result.record_id,
        rechnungsnummer,
        betrag: nettoNum,
        zahlungsstatusKey,
        zahlungsstatusLabel: statusLabel,
      });
      await fetchAll();
      setStep(4);
    } catch (err) {
      setRechnungError(err instanceof Error ? err.message : 'Unbekannter Fehler');
    } finally {
      setRechnungLoading(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setSelectedAuftrag(null);
    setFertigstellungsdatum(TODAY);
    setInterneNotizen('');
    setAbschliessenLoading(false);
    setAbschliessenError(null);
    setAuftragAbgeschlossen(false);
    setRechnungsnummer('');
    setRechnungsdatum(TODAY);
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatusKey(ZAHLUNGSSTATUS_OPTIONS[0]?.key ?? 'offen');
    setZahlungsartKey('none');
    setFaelligkeitsdatum('');
    setNotizen('');
    setRechnungLoading(false);
    setRechnungError(null);
    setCreatedRechnung(null);
  };

  return (
    <IntentWizardShell
      title="Auftrag abschließen"
      subtitle="Auftrag fertigstellen und Rechnung erstellen"
      steps={[
        { label: 'Auftrag wählen' },
        { label: 'Abschließen' },
        { label: 'Rechnung' },
        { label: 'Fertig' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* Step 1: Auftrag wählen */}
      {step === 1 && (
        <EntitySelectStep
          items={eligibleAuftraege.map((a) => ({
            id: a.record_id,
            title: a.fields.auftragsnummer ?? `Auftrag ${a.record_id.slice(-6)}`,
            subtitle: [
              a.kundeName,
              a.fields.eingangsdatum ? `Eingang: ${a.fields.eingangsdatum}` : null,
              a.fields.arbeitsbeschreibung ? a.fields.arbeitsbeschreibung.slice(0, 60) : null,
            ]
              .filter(Boolean)
              .join(' · '),
            status: a.fields.status
              ? { key: a.fields.status.key, label: a.fields.status.label }
              : undefined,
            icon: <IconTool size={20} className="text-primary" />,
          }))}
          onSelect={handleSelectAuftrag}
          searchPlaceholder="Auftrag suchen …"
          emptyText="Keine offenen Aufträge gefunden"
        />
      )}

      {/* Step 2: Auftrag abschließen */}
      {step === 2 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Summary card */}
            <div className="rounded-2xl border bg-card p-5 space-y-3 overflow-hidden">
              <div className="flex items-start justify-between gap-3 min-w-0">
                <div className="min-w-0">
                  <p className="font-semibold truncate">{selectedAuftrag.fields.auftragsnummer ?? '–'}</p>
                  <p className="text-sm text-muted-foreground truncate">{selectedAuftrag.kundeName}</p>
                </div>
                {selectedAuftrag.fields.status && (
                  <StatusBadge
                    statusKey={selectedAuftrag.fields.status.key}
                    label={selectedAuftrag.fields.status.label}
                  />
                )}
              </div>
              {selectedAuftrag.fields.arbeitsbeschreibung && (
                <p className="text-sm text-muted-foreground line-clamp-2">{selectedAuftrag.fields.arbeitsbeschreibung}</p>
              )}
              <div className="grid grid-cols-2 gap-3 pt-1">
                {selectedAuftrag.fields.arbeitszeit_stunden != null && (
                  <div className="rounded-xl bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Arbeitszeit</p>
                    <p className="font-medium">{selectedAuftrag.fields.arbeitszeit_stunden} Std.</p>
                  </div>
                )}
                {selectedAuftrag.fields.ersatzteile && (
                  <div className="rounded-xl bg-secondary p-3">
                    <p className="text-xs text-muted-foreground">Ersatzteile</p>
                    <p className="font-medium text-sm line-clamp-2">{selectedAuftrag.fields.ersatzteile}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Mini-form */}
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Fertigstellungsdatum</label>
                <Input
                  type="date"
                  value={fertigstellungsdatum}
                  onChange={(e) => setFertigstellungsdatum(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Interne Notizen</label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="Optionale Notizen zur Fertigstellung …"
                  value={interneNotizen}
                  onChange={(e) => setInterneNotizen(e.target.value)}
                />
              </div>
            </div>

            {abschliessenError && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                <IconAlertCircle size={16} />
                {abschliessenError}
              </div>
            )}

            <div className="flex gap-3">
              <Button variant="outline" onClick={() => setStep(1)}>Zurück</Button>
              <Button
                className="flex-1"
                disabled={!fertigstellungsdatum || abschliessenLoading}
                onClick={handleAbschliessen}
              >
                {abschliessenLoading ? 'Wird abgeschlossen …' : 'Auftrag abschließen'}
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Kein Auftrag ausgewählt.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* Step 3: Rechnung erstellen */}
      {step === 3 && (
        selectedAuftrag ? (
          <div className="space-y-6">
            {/* Context summary */}
            <div className="rounded-2xl border bg-secondary/40 p-4 flex items-center gap-3 overflow-hidden">
              <div className="rounded-full bg-primary/10 p-2">
                <IconCheck size={18} className="text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">
                  Auftrag {selectedAuftrag.fields.auftragsnummer ?? '–'} abgeschlossen
                </p>
                <p className="text-xs text-muted-foreground truncate">{selectedAuftrag.kundeName}</p>
              </div>
            </div>

            {/* Rechnung mini-form */}
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Rechnungsnummer *</label>
                  <Input
                    placeholder="RE-2026-001"
                    value={rechnungsnummer}
                    onChange={(e) => setRechnungsnummer(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Rechnungsdatum *</label>
                  <Input
                    type="date"
                    value={rechnungsdatum}
                    onChange={(e) => setRechnungsdatum(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Betrag Netto (€) *</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={betragNetto}
                    onChange={(e) => setBetragNetto(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Betrag Brutto (€)</label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    placeholder="0.00"
                    value={betragBrutto}
                    onChange={(e) => setBetragBrutto(e.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Zahlungsstatus *</label>
                  <Select value={zahlungsstatusKey} onValueChange={setZahlungsstatusKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {ZAHLUNGSSTATUS_OPTIONS.map((o) => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium">Zahlungsart</label>
                  <Select value={zahlungsartKey} onValueChange={setZahlungsartKey}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Keine Angabe" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {ZAHLUNGSART_OPTIONS.map((o) => (
                        <SelectItem key={o.key} value={o.key}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium">Fälligkeitsdatum</label>
                <Input
                  type="date"
                  value={faelligkeitsdatum}
                  onChange={(e) => setFaelligkeitsdatum(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium">Notizen</label>
                <textarea
                  className="w-full min-h-[80px] rounded-md border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="Optionale Notizen zur Rechnung …"
                  value={notizen}
                  onChange={(e) => setNotizen(e.target.value)}
                />
              </div>
            </div>

            {rechnungError && (
              <div className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
                <IconAlertCircle size={16} />
                {rechnungError}
              </div>
            )}

            <div className="flex gap-3">
              <Button
                variant="outline"
                onClick={() => setStep(2)}
                disabled={auftragAbgeschlossen}
              >
                Zurück
              </Button>
              <Button
                className="flex-1"
                disabled={!rechnungsnummer || !rechnungsdatum || !betragNetto || rechnungLoading}
                onClick={handleRechnungErstellen}
              >
                {rechnungLoading ? 'Rechnung wird erstellt …' : 'Rechnung erstellen'}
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

      {/* Step 4: Erfolg */}
      {step === 4 && (
        createdRechnung && selectedAuftrag ? (
          <div className="space-y-6">
            <div className="rounded-2xl border bg-card p-6 space-y-5 overflow-hidden text-center">
              <div className="flex justify-center">
                <div className="rounded-full bg-primary/10 p-4">
                  <IconFileInvoice size={32} className="text-primary" />
                </div>
              </div>
              <div>
                <h2 className="text-lg font-semibold">Auftrag abgeschlossen &amp; Rechnung erstellt</h2>
                <p className="text-sm text-muted-foreground mt-1">
                  Auftrag {selectedAuftrag.fields.auftragsnummer ?? '–'} · {selectedAuftrag.kundeName}
                </p>
              </div>
              <div className="rounded-xl bg-secondary p-4 space-y-3 text-left">
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Rechnungsnummer</span>
                  <span className="font-medium">{createdRechnung.rechnungsnummer}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Betrag Netto</span>
                  <span className="font-medium">
                    {createdRechnung.betrag.toLocaleString('de-DE', { style: 'currency', currency: 'EUR' })}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm text-muted-foreground">Zahlungsstatus</span>
                  <StatusBadge statusKey={createdRechnung.zahlungsstatusKey} label={createdRechnung.zahlungsstatusLabel} />
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <Button onClick={handleReset}>Weiteren Auftrag abschließen</Button>
              <a href="#/" className="w-full">
                <Button variant="outline" className="w-full">Zurück zum Dashboard</Button>
              </a>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht die Daten aus Schritt 3.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
