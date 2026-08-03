/**
 * Neuen Auftrag anlegen — 4-Schritt-Wizard.
 * Steps: 1) Kunde wählen oder neu anlegen → 2) Fahrzeug wählen oder neu anlegen
 *        → 3) Auftrag erstellen → 4) Rechnung erstellen (optional).
 * Reads: kunden, fahrzeuge, mitarbeiter.
 * Writes: kunden (createKundenEntry), fahrzeuge (createFahrzeugeEntry),
 *         auftraege (createAuftraegeEntry), rechnungen (createRechnungenEntry).
 * Composes: IntentWizardShell, EntitySelectStep.
 */
import { useState, useCallback } from 'react';
import { format } from 'date-fns';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import { EntitySelectStep } from '@/components/blocks/EntitySelectStep';
import { useDashboardData } from '@/hooks/useDashboardData';
import { APP_IDS, LOOKUP_OPTIONS } from '@/types/app';
import type { Kunden, Fahrzeuge, Mitarbeiter } from '@/types/app';
import { LivingAppsService, createRecordUrl, extractRecordId } from '@/services/livingAppsService';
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
import {
  IconUser,
  IconCar,
  IconClipboardList,
  IconReceipt,
  IconCheck,
  IconPlus,
  IconX,
} from '@tabler/icons-react';

const AUFTRAEGE_STATUS = LOOKUP_OPTIONS['auftraege']?.['status'] ?? [];
const RECHNUNGEN_ZAHLUNGSSTATUS = LOOKUP_OPTIONS['rechnungen']?.['zahlungsstatus'] ?? [];
const RECHNUNGEN_ZAHLUNGSART = LOOKUP_OPTIONS['rechnungen']?.['zahlungsart'] ?? [];
const FAHRZEUGE_KRAFTSTOFFART = LOOKUP_OPTIONS['fahrzeuge']?.['kraftstoffart'] ?? [];

export default function NeuenAuftragAnlegenPage() {
  const { kunden, fahrzeuge, mitarbeiter, loading, error, fetchAll } = useDashboardData();

  // Wizard step
  const [step, setStep] = useState(1);

  // Step 1 — Kunde
  const [selectedKunde, setSelectedKunde] = useState<Kunden | null>(null);
  const [showKundeForm, setShowKundeForm] = useState(false);
  const [kundeNachname, setKundeNachname] = useState('');
  const [kundeVorname, setKundeVorname] = useState('');
  const [kundeTelefon, setKundeTelefon] = useState('');
  const [kundeEmail, setKundeEmail] = useState('');
  const [kundeStrasse, setKundeStrasse] = useState('');
  const [kundeHausnummer, setKundeHausnummer] = useState('');
  const [kundePlz, setKundePlz] = useState('');
  const [kundeOrt, setKundeOrt] = useState('');
  const [kundeCreating, setKundeCreating] = useState(false);
  const [kundeError, setKundeError] = useState<string | null>(null);

  // Step 2 — Fahrzeug
  const [selectedFahrzeug, setSelectedFahrzeug] = useState<Fahrzeuge | null>(null);
  const [showFahrzeugForm, setShowFahrzeugForm] = useState(false);
  const [fahrzeugKennzeichen, setFahrzeugKennzeichen] = useState('');
  const [fahrzeugMarke, setFahrzeugMarke] = useState('');
  const [fahrzeugModell, setFahrzeugModell] = useState('');
  const [fahrzeugBaujahr, setFahrzeugBaujahr] = useState('');
  const [fahrzeugKraftstoffart, setFahrzeugKraftstoffart] = useState('none');
  const [fahrzeugCreating, setFahrzeugCreating] = useState(false);
  const [fahrzeugError, setFahrzeugError] = useState<string | null>(null);

  // Step 3 — Auftrag
  const [auftragsnummer, setAuftragsnummer] = useState('');
  const [eingangsdatum, setEingangsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [fertigstellungsdatum, setFertigstellungsdatum] = useState('');
  const [auftragStatus, setAuftragStatus] = useState(AUFTRAEGE_STATUS[0]?.key ?? 'offen');
  const [arbeitsbeschreibung, setArbeitsbeschreibung] = useState('');
  const [ersatzteile, setErsatzteile] = useState('');
  const [arbeitszeitStunden, setArbeitszeitStunden] = useState('');
  const [interneNotizen, setInterneNotizen] = useState('');
  const [selectedMitarbeiterIds, setSelectedMitarbeiterIds] = useState<Set<string>>(new Set());
  const [auftragCreating, setAuftragCreating] = useState(false);
  const [auftragError, setAuftragError] = useState<string | null>(null);
  const [createdAuftragId, setCreatedAuftragId] = useState<string | null>(null);
  const [createdAuftragNummer, setCreatedAuftragNummer] = useState<string | null>(null);

  // Step 4 — Rechnung
  const [rechnungsnummer, setRechnungsnummer] = useState('');
  const [rechnungsdatum, setRechnungsdatum] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [betragNetto, setBetragNetto] = useState('');
  const [betragBrutto, setBetragBrutto] = useState('');
  const [zahlungsstatus, setZahlungsstatus] = useState(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
  const [zahlungsart, setZahlungsart] = useState('none');
  const [faelligkeitsdatum, setFaelligkeitsdatum] = useState('');
  const [rechnungNotizen, setRechnungNotizen] = useState('');
  const [rechnungCreating, setRechnungCreating] = useState(false);
  const [rechnungError, setRechnungError] = useState<string | null>(null);
  const [createdRechnungId, setCreatedRechnungId] = useState<string | null>(null);
  const [createdRechnungNummer, setCreatedRechnungNummer] = useState<string | null>(null);
  const [finished, setFinished] = useState(false);

  // --- Handlers ---

  const handleKundeSelect = useCallback((id: string) => {
    const k = kunden.find(c => c.record_id === id) ?? null;
    setSelectedKunde(k);
    setSelectedFahrzeug(null);
    setStep(2);
  }, [kunden]);

  const handleKundeCreate = useCallback(async () => {
    if (!kundeNachname.trim() || !kundeVorname.trim()) return;
    setKundeCreating(true);
    setKundeError(null);
    try {
      const created = await LivingAppsService.createKundenEntry({
        nachname: kundeNachname.trim(),
        vorname: kundeVorname.trim(),
        telefon: kundeTelefon.trim() || undefined,
        email: kundeEmail.trim() || undefined,
        strasse: kundeStrasse.trim() || undefined,
        hausnummer: kundeHausnummer.trim() || undefined,
        postleitzahl: kundePlz.trim() || undefined,
        ort: kundeOrt.trim() || undefined,
      });
      await fetchAll();
      setShowKundeForm(false);
      const newId = created.record_id;
      // Re-fetch gives us fresh kunden list; select the new one
      setSelectedKunde({
        record_id: newId,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          nachname: kundeNachname.trim(),
          vorname: kundeVorname.trim(),
          telefon: kundeTelefon.trim() || undefined,
          email: kundeEmail.trim() || undefined,
          strasse: kundeStrasse.trim() || undefined,
          hausnummer: kundeHausnummer.trim() || undefined,
          postleitzahl: kundePlz.trim() || undefined,
          ort: kundeOrt.trim() || undefined,
        },
      });
      // Reset form fields
      setKundeNachname('');
      setKundeVorname('');
      setKundeTelefon('');
      setKundeEmail('');
      setKundeStrasse('');
      setKundeHausnummer('');
      setKundePlz('');
      setKundeOrt('');
      setSelectedFahrzeug(null);
      setStep(2);
    } catch (err) {
      setKundeError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Kunden');
    } finally {
      setKundeCreating(false);
    }
  }, [kundeNachname, kundeVorname, kundeTelefon, kundeEmail, kundeStrasse, kundeHausnummer, kundePlz, kundeOrt, fetchAll]);

  const handleFahrzeugSelect = useCallback((id: string) => {
    const f = fahrzeuge.find(v => v.record_id === id) ?? null;
    setSelectedFahrzeug(f);
    setStep(3);
  }, [fahrzeuge]);

  const handleFahrzeugCreate = useCallback(async () => {
    if (!fahrzeugKennzeichen.trim() || !fahrzeugMarke.trim() || !fahrzeugModell.trim() || !selectedKunde) return;
    setFahrzeugCreating(true);
    setFahrzeugError(null);
    try {
      const payload: Parameters<typeof LivingAppsService.createFahrzeugeEntry>[0] = {
        kennzeichen: fahrzeugKennzeichen.trim(),
        marke: fahrzeugMarke.trim(),
        modell: fahrzeugModell.trim(),
        kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
      };
      if (fahrzeugBaujahr) payload.baujahr = parseInt(fahrzeugBaujahr, 10);
      if (fahrzeugKraftstoffart && fahrzeugKraftstoffart !== 'none') payload.kraftstoffart = fahrzeugKraftstoffart;
      const created = await LivingAppsService.createFahrzeugeEntry(payload);
      await fetchAll();
      setShowFahrzeugForm(false);
      const newId = created.record_id;
      setSelectedFahrzeug({
        record_id: newId,
        created_at: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updated_at: null,
        createdat: format(new Date(), "yyyy-MM-dd'T'HH:mm"),
        updatedat: null,
        fields: {
          kennzeichen: fahrzeugKennzeichen.trim(),
          marke: fahrzeugMarke.trim(),
          modell: fahrzeugModell.trim(),
          kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
        },
      });
      setFahrzeugKennzeichen('');
      setFahrzeugMarke('');
      setFahrzeugModell('');
      setFahrzeugBaujahr('');
      setFahrzeugKraftstoffart('none');
      setStep(3);
    } catch (err) {
      setFahrzeugError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Fahrzeugs');
    } finally {
      setFahrzeugCreating(false);
    }
  }, [fahrzeugKennzeichen, fahrzeugMarke, fahrzeugModell, fahrzeugBaujahr, fahrzeugKraftstoffart, selectedKunde, fetchAll]);

  const toggleMitarbeiter = useCallback((id: string) => {
    setSelectedMitarbeiterIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleAuftragCreate = useCallback(async () => {
    if (!auftragsnummer.trim() || !eingangsdatum || !arbeitsbeschreibung.trim() || !selectedKunde || !selectedFahrzeug) return;
    setAuftragCreating(true);
    setAuftragError(null);
    try {
      let aid = createdAuftragId;
      if (!aid) {
        const mitarbeiterUrls = Array.from(selectedMitarbeiterIds).map(id =>
          createRecordUrl(APP_IDS.MITARBEITER, id)
        );
        const payload: Parameters<typeof LivingAppsService.createAuftraegeEntry>[0] = {
          auftragsnummer: auftragsnummer.trim(),
          eingangsdatum,
          status: auftragStatus,
          arbeitsbeschreibung: arbeitsbeschreibung.trim(),
          kunde: createRecordUrl(APP_IDS.KUNDEN, selectedKunde.record_id),
          fahrzeug: createRecordUrl(APP_IDS.FAHRZEUGE, selectedFahrzeug.record_id),
        };
        if (fertigstellungsdatum) payload.fertigstellungsdatum = fertigstellungsdatum;
        if (ersatzteile.trim()) payload.ersatzteile = ersatzteile.trim();
        if (arbeitszeitStunden) payload.arbeitszeit_stunden = parseFloat(arbeitszeitStunden);
        if (interneNotizen.trim()) payload.interne_notizen = interneNotizen.trim();
        if (mitarbeiterUrls.length > 0) payload.mitarbeiter = mitarbeiterUrls;
        const created = await LivingAppsService.createAuftraegeEntry(payload);
        aid = created.record_id;
        setCreatedAuftragId(aid);
        setCreatedAuftragNummer(auftragsnummer.trim());
      }
      setStep(4);
    } catch (err) {
      setAuftragError(err instanceof Error ? err.message : 'Fehler beim Anlegen des Auftrags');
    } finally {
      setAuftragCreating(false);
    }
  }, [auftragsnummer, eingangsdatum, fertigstellungsdatum, auftragStatus, arbeitsbeschreibung, ersatzteile, arbeitszeitStunden, interneNotizen, selectedMitarbeiterIds, selectedKunde, selectedFahrzeug, createdAuftragId]);

  const handleRechnungCreate = useCallback(async () => {
    if (!rechnungsnummer.trim() || !rechnungsdatum || !betragNetto || !createdAuftragId) return;
    setRechnungCreating(true);
    setRechnungError(null);
    try {
      let rid = createdRechnungId;
      if (!rid) {
        const payload: Parameters<typeof LivingAppsService.createRechnungenEntry>[0] = {
          rechnungsnummer: rechnungsnummer.trim(),
          rechnungsdatum,
          betrag_netto: parseFloat(betragNetto),
          zahlungsstatus,
          auftrag: createRecordUrl(APP_IDS.AUFTRAEGE, createdAuftragId),
        };
        if (betragBrutto) payload.betrag_brutto = parseFloat(betragBrutto);
        if (zahlungsart && zahlungsart !== 'none') payload.zahlungsart = zahlungsart;
        if (faelligkeitsdatum) payload.faelligkeitsdatum = faelligkeitsdatum;
        if (rechnungNotizen.trim()) payload.notizen = rechnungNotizen.trim();
        const created = await LivingAppsService.createRechnungenEntry(payload);
        rid = created.record_id;
        setCreatedRechnungId(rid);
        setCreatedRechnungNummer(rechnungsnummer.trim());
      }
      setFinished(true);
    } catch (err) {
      setRechnungError(err instanceof Error ? err.message : 'Fehler beim Anlegen der Rechnung');
    } finally {
      setRechnungCreating(false);
    }
  }, [rechnungsnummer, rechnungsdatum, betragNetto, betragBrutto, zahlungsstatus, zahlungsart, faelligkeitsdatum, rechnungNotizen, createdAuftragId, createdRechnungId]);

  const handleSkipRechnung = useCallback(() => {
    setFinished(true);
  }, []);

  const handleReset = useCallback(() => {
    setStep(1);
    setSelectedKunde(null);
    setSelectedFahrzeug(null);
    setShowKundeForm(false);
    setShowFahrzeugForm(false);
    setAuftragsnummer('');
    setEingangsdatum(format(new Date(), 'yyyy-MM-dd'));
    setFertigstellungsdatum('');
    setAuftragStatus(AUFTRAEGE_STATUS[0]?.key ?? 'offen');
    setArbeitsbeschreibung('');
    setErsatzteile('');
    setArbeitszeitStunden('');
    setInterneNotizen('');
    setSelectedMitarbeiterIds(new Set());
    setAuftragError(null);
    setCreatedAuftragId(null);
    setCreatedAuftragNummer(null);
    setRechnungsnummer('');
    setRechnungsdatum(format(new Date(), 'yyyy-MM-dd'));
    setBetragNetto('');
    setBetragBrutto('');
    setZahlungsstatus(RECHNUNGEN_ZAHLUNGSSTATUS[0]?.key ?? 'offen');
    setZahlungsart('none');
    setFaelligkeitsdatum('');
    setRechnungNotizen('');
    setRechnungError(null);
    setCreatedRechnungId(null);
    setCreatedRechnungNummer(null);
    setFinished(false);
  }, []);

  // Derive filtered fahrzeuge for current kunde
  const kundenFahrzeuge = selectedKunde
    ? fahrzeuge.filter(f => {
        if (!f.fields.kunde) return false;
        const fid = extractRecordId(f.fields.kunde);
        return fid === selectedKunde.record_id;
      })
    : [];

  const kundeName = selectedKunde
    ? `${selectedKunde.fields.vorname ?? ''} ${selectedKunde.fields.nachname ?? ''}`.trim()
    : '';

  const fahrzeugLabel = selectedFahrzeug
    ? `${selectedFahrzeug.fields.kennzeichen ?? ''} — ${selectedFahrzeug.fields.marke ?? ''} ${selectedFahrzeug.fields.modell ?? ''}`.trim()
    : '';

  // --- Render ---

  if (finished) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-card rounded-2xl shadow-lg border overflow-hidden">
          <div className="bg-primary/10 p-6 text-center">
            <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-primary/20 mb-4">
              <IconCheck size={32} className="text-primary" />
            </div>
            <h2 className="text-xl font-bold text-foreground">Auftrag erfolgreich angelegt!</h2>
            <p className="text-sm text-muted-foreground mt-1">Alle Schritte wurden abgeschlossen.</p>
          </div>
          <div className="p-6 space-y-3">
            <div className="flex items-start gap-3 p-3 rounded-xl bg-secondary">
              <IconClipboardList size={20} className="text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Auftrag</p>
                <p className="font-semibold truncate">{createdAuftragNummer}</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-secondary">
              <IconUser size={20} className="text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Kunde</p>
                <p className="font-semibold truncate">{kundeName}</p>
              </div>
            </div>
            <div className="flex items-start gap-3 p-3 rounded-xl bg-secondary">
              <IconCar size={20} className="text-primary mt-0.5 shrink-0" />
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">Fahrzeug</p>
                <p className="font-semibold truncate">{fahrzeugLabel}</p>
              </div>
            </div>
            {createdRechnungNummer && (
              <div className="flex items-start gap-3 p-3 rounded-xl bg-secondary">
                <IconReceipt size={20} className="text-primary mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Rechnung</p>
                  <p className="font-semibold truncate">{createdRechnungNummer}</p>
                </div>
              </div>
            )}
          </div>
          <div className="p-6 pt-0 flex flex-col gap-2">
            <Button onClick={handleReset} className="w-full">
              Neuen Auftrag anlegen
            </Button>
            <Button variant="outline" asChild className="w-full">
              <a href="#/">Zurück zum Dashboard</a>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <IntentWizardShell
      title="Neuen Auftrag anlegen"
      subtitle="Kunde, Fahrzeug, Auftrag und Rechnung in einem Ablauf erfassen"
      steps={[
        { label: 'Kunde' },
        { label: 'Fahrzeug' },
        { label: 'Auftrag' },
        { label: 'Rechnung' },
      ]}
      currentStep={step}
      onStepChange={setStep}
      loading={loading}
      error={error}
      onRetry={fetchAll}
    >
      {/* ─── Step 1: Kunde wählen ─── */}
      {step === 1 && (
        <EntitySelectStep
          items={kunden.map((k: Kunden) => ({
            id: k.record_id,
            title: `${k.fields.vorname ?? ''} ${k.fields.nachname ?? ''}`.trim() || k.record_id,
            subtitle: [k.fields.telefon, k.fields.email, k.fields.ort].filter(Boolean).join(' · '),
            icon: <IconUser size={20} className="text-primary" />,
          }))}
          onSelect={handleKundeSelect}
          createLabel="Neuen Kunden anlegen"
          onCreateNew={() => { setShowKundeForm(true); }}
          searchPlaceholder="Kunden suchen …"
          emptyText="Kein Kunde gefunden"
          createDialog={showKundeForm ? (
            <div className="rounded-2xl border bg-card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-foreground">Neuen Kunden anlegen</h3>
                <button
                  type="button"
                  onClick={() => setShowKundeForm(false)}
                  className="text-muted-foreground hover:text-foreground p-1 rounded-lg"
                  aria-label="Schließen"
                >
                  <IconX size={18} />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="kunde-vorname">Vorname *</Label>
                  <Input
                    id="kunde-vorname"
                    value={kundeVorname}
                    onChange={e => setKundeVorname(e.target.value)}
                    placeholder="Vorname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-nachname">Nachname *</Label>
                  <Input
                    id="kunde-nachname"
                    value={kundeNachname}
                    onChange={e => setKundeNachname(e.target.value)}
                    placeholder="Nachname"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-telefon">Telefon</Label>
                  <Input
                    id="kunde-telefon"
                    type="tel"
                    value={kundeTelefon}
                    onChange={e => setKundeTelefon(e.target.value)}
                    placeholder="+49 …"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-email">E-Mail</Label>
                  <Input
                    id="kunde-email"
                    type="email"
                    value={kundeEmail}
                    onChange={e => setKundeEmail(e.target.value)}
                    placeholder="name@beispiel.de"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="kunde-strasse">Straße &amp; Hausnummer</Label>
                  <div className="flex gap-2">
                    <Input
                      id="kunde-strasse"
                      value={kundeStrasse}
                      onChange={e => setKundeStrasse(e.target.value)}
                      placeholder="Straße"
                      className="flex-1 min-w-0"
                    />
                    <Input
                      value={kundeHausnummer}
                      onChange={e => setKundeHausnummer(e.target.value)}
                      placeholder="Nr."
                      className="w-20"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-plz">PLZ</Label>
                  <Input
                    id="kunde-plz"
                    value={kundePlz}
                    onChange={e => setKundePlz(e.target.value)}
                    placeholder="12345"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="kunde-ort">Ort</Label>
                  <Input
                    id="kunde-ort"
                    value={kundeOrt}
                    onChange={e => setKundeOrt(e.target.value)}
                    placeholder="Stadt"
                  />
                </div>
              </div>
              {kundeError && (
                <p className="text-sm text-destructive">{kundeError}</p>
              )}
              <div className="flex gap-2">
                <Button
                  onClick={handleKundeCreate}
                  disabled={!kundeVorname.trim() || !kundeNachname.trim() || kundeCreating}
                  className="flex-1"
                >
                  {kundeCreating ? 'Wird angelegt …' : 'Kunden anlegen'}
                </Button>
                <Button variant="outline" onClick={() => setShowKundeForm(false)}>
                  Abbrechen
                </Button>
              </div>
            </div>
          ) : undefined}
        />
      )}

      {/* ─── Step 2: Fahrzeug wählen ─── */}
      {step === 2 && (
        selectedKunde ? (
          <div className="space-y-4">
            {/* Context banner */}
            <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
              <IconUser size={16} className="text-primary shrink-0" />
              <span className="text-muted-foreground">Kunde:</span>
              <span className="font-medium truncate">{kundeName}</span>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="ml-auto text-muted-foreground hover:text-foreground text-xs shrink-0"
              >
                ändern
              </button>
            </div>
            <EntitySelectStep
              items={kundenFahrzeuge.map((f: Fahrzeuge) => ({
                id: f.record_id,
                title: f.fields.kennzeichen ?? f.record_id,
                subtitle: [
                  f.fields.marke,
                  f.fields.modell,
                  f.fields.baujahr ? String(f.fields.baujahr) : undefined,
                  f.fields.kraftstoffart?.label,
                ].filter(Boolean).join(' · '),
                icon: <IconCar size={20} className="text-primary" />,
              }))}
              onSelect={handleFahrzeugSelect}
              createLabel="Neues Fahrzeug anlegen"
              onCreateNew={() => setShowFahrzeugForm(true)}
              searchPlaceholder="Fahrzeug suchen …"
              emptyText={`Kein Fahrzeug für ${kundeName} gefunden`}
              createDialog={showFahrzeugForm ? (
                <div className="rounded-2xl border bg-card p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-foreground">Neues Fahrzeug anlegen</h3>
                    <button
                      type="button"
                      onClick={() => setShowFahrzeugForm(false)}
                      className="text-muted-foreground hover:text-foreground p-1 rounded-lg"
                      aria-label="Schließen"
                    >
                      <IconX size={18} />
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="fz-kennzeichen">Kennzeichen *</Label>
                      <Input
                        id="fz-kennzeichen"
                        value={fahrzeugKennzeichen}
                        onChange={e => setFahrzeugKennzeichen(e.target.value)}
                        placeholder="M-AB 1234"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-marke">Marke *</Label>
                      <Input
                        id="fz-marke"
                        value={fahrzeugMarke}
                        onChange={e => setFahrzeugMarke(e.target.value)}
                        placeholder="z.B. BMW"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-modell">Modell *</Label>
                      <Input
                        id="fz-modell"
                        value={fahrzeugModell}
                        onChange={e => setFahrzeugModell(e.target.value)}
                        placeholder="z.B. 3er"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="fz-baujahr">Baujahr</Label>
                      <Input
                        id="fz-baujahr"
                        type="number"
                        value={fahrzeugBaujahr}
                        onChange={e => setFahrzeugBaujahr(e.target.value)}
                        placeholder="2020"
                        min={1900}
                        max={2100}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="fz-kraftstoff">Kraftstoffart</Label>
                      <Select value={fahrzeugKraftstoffart} onValueChange={setFahrzeugKraftstoffart}>
                        <SelectTrigger id="fz-kraftstoff">
                          <SelectValue placeholder="Bitte wählen" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">Keine Angabe</SelectItem>
                          {FAHRZEUGE_KRAFTSTOFFART.map(opt => (
                            <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Fahrzeug wird automatisch dem Kunden <strong>{kundeName}</strong> zugeordnet.
                  </p>
                  {fahrzeugError && (
                    <p className="text-sm text-destructive">{fahrzeugError}</p>
                  )}
                  <div className="flex gap-2">
                    <Button
                      onClick={handleFahrzeugCreate}
                      disabled={
                        !fahrzeugKennzeichen.trim() ||
                        !fahrzeugMarke.trim() ||
                        !fahrzeugModell.trim() ||
                        fahrzeugCreating
                      }
                      className="flex-1"
                    >
                      {fahrzeugCreating ? 'Wird angelegt …' : 'Fahrzeug anlegen'}
                    </Button>
                    <Button variant="outline" onClick={() => setShowFahrzeugForm(false)}>
                      Abbrechen
                    </Button>
                  </div>
                </div>
              ) : undefined}
            />
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt einen ausgewählten Kunden.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Zurück zu Schritt 1</Button>
          </div>
        )
      )}

      {/* ─── Step 3: Auftrag erstellen ─── */}
      {step === 3 && (
        selectedKunde && selectedFahrzeug ? (
          <div className="space-y-6">
            {/* Context banners */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
                <IconUser size={16} className="text-primary shrink-0" />
                <span className="text-muted-foreground">Kunde:</span>
                <span className="font-medium truncate">{kundeName}</span>
                <button type="button" onClick={() => setStep(1)} className="ml-auto text-muted-foreground hover:text-foreground text-xs shrink-0">ändern</button>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
                <IconCar size={16} className="text-primary shrink-0" />
                <span className="text-muted-foreground">Fahrzeug:</span>
                <span className="font-medium truncate">{selectedFahrzeug.fields.kennzeichen}</span>
                <button type="button" onClick={() => setStep(2)} className="ml-auto text-muted-foreground hover:text-foreground text-xs shrink-0">ändern</button>
              </div>
            </div>

            <div className="bg-card rounded-2xl border p-5 space-y-4">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <IconClipboardList size={18} className="text-primary" />
                Auftragsdetails
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="au-nummer">Auftragsnummer *</Label>
                  <Input
                    id="au-nummer"
                    value={auftragsnummer}
                    onChange={e => setAuftragsnummer(e.target.value)}
                    placeholder="z.B. AU-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="au-status">Status *</Label>
                  <Select value={auftragStatus} onValueChange={setAuftragStatus}>
                    <SelectTrigger id="au-status">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {AUFTRAEGE_STATUS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="au-eingang">Eingangsdatum *</Label>
                  <Input
                    id="au-eingang"
                    type="date"
                    value={eingangsdatum}
                    onChange={e => setEingangsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="au-fertig">Fertigstellungsdatum</Label>
                  <Input
                    id="au-fertig"
                    type="date"
                    value={fertigstellungsdatum}
                    onChange={e => setFertigstellungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="au-beschreibung">Arbeitsbeschreibung *</Label>
                  <textarea
                    id="au-beschreibung"
                    value={arbeitsbeschreibung}
                    onChange={e => setArbeitsbeschreibung(e.target.value)}
                    placeholder="Was soll an dem Fahrzeug gemacht werden?"
                    rows={3}
                    className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="au-ersatzteile">Ersatzteile</Label>
                  <textarea
                    id="au-ersatzteile"
                    value={ersatzteile}
                    onChange={e => setErsatzteile(e.target.value)}
                    placeholder="Benötigte Ersatzteile (optional)"
                    rows={2}
                    className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="au-stunden">Arbeitszeit (Stunden)</Label>
                  <Input
                    id="au-stunden"
                    type="number"
                    value={arbeitszeitStunden}
                    onChange={e => setArbeitszeitStunden(e.target.value)}
                    placeholder="z.B. 2.5"
                    min={0}
                    step={0.5}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="au-notizen">Interne Notizen</Label>
                  <textarea
                    id="au-notizen"
                    value={interneNotizen}
                    onChange={e => setInterneNotizen(e.target.value)}
                    placeholder="Interne Anmerkungen (nur für Mitarbeiter sichtbar)"
                    rows={2}
                    className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y"
                  />
                </div>
              </div>

              {/* Mitarbeiter multi-select */}
              {mitarbeiter.length > 0 && (
                <div className="space-y-2">
                  <Label>Zuständige Mitarbeiter</Label>
                  <div className="flex flex-wrap gap-2">
                    {mitarbeiter.map((m: Mitarbeiter) => {
                      const name = `${m.fields.vorname ?? ''} ${m.fields.nachname ?? ''}`.trim() || m.record_id;
                      const isSelected = selectedMitarbeiterIds.has(m.record_id);
                      return (
                        <button
                          key={m.record_id}
                          type="button"
                          onClick={() => toggleMitarbeiter(m.record_id)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium border transition-colors ${
                            isSelected
                              ? 'bg-primary text-primary-foreground border-primary'
                              : 'bg-secondary text-foreground border-border hover:border-primary'
                          }`}
                        >
                          {isSelected && <IconCheck size={14} stroke={2} />}
                          {name}
                          {m.fields.position?.label && (
                            <span className={`text-xs ${isSelected ? 'text-primary-foreground/70' : 'text-muted-foreground'}`}>
                              ({m.fields.position.label})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  {selectedMitarbeiterIds.size > 0 && (
                    <p className="text-xs text-muted-foreground">
                      {selectedMitarbeiterIds.size} Mitarbeiter ausgewählt
                    </p>
                  )}
                </div>
              )}
            </div>

            {auftragError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                {auftragError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                onClick={handleAuftragCreate}
                disabled={
                  !auftragsnummer.trim() ||
                  !eingangsdatum ||
                  !arbeitsbeschreibung.trim() ||
                  auftragCreating
                }
                className="flex-1"
              >
                <IconPlus size={16} stroke={2} className="mr-1.5" />
                {auftragCreating ? 'Auftrag wird angelegt …' : 'Auftrag anlegen & weiter'}
              </Button>
              <Button variant="outline" onClick={() => setStep(2)}>
                Zurück
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt benötigt Kunde und Fahrzeug aus den vorherigen Schritten.</p>
            <Button variant="outline" onClick={() => setStep(1)}>Neu starten</Button>
          </div>
        )
      )}

      {/* ─── Step 4: Rechnung erstellen ─── */}
      {step === 4 && (
        createdAuftragId ? (
          <div className="space-y-6">
            {/* Context */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
                <IconUser size={16} className="text-primary shrink-0" />
                <span className="truncate font-medium">{kundeName}</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
                <IconCar size={16} className="text-primary shrink-0" />
                <span className="truncate font-medium">{selectedFahrzeug?.fields.kennzeichen}</span>
              </div>
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-sm">
                <IconClipboardList size={16} className="text-primary shrink-0" />
                <span className="truncate font-medium">{createdAuftragNummer}</span>
              </div>
            </div>

            <div className="bg-card rounded-2xl border p-5 space-y-4">
              <h3 className="font-semibold text-foreground flex items-center gap-2">
                <IconReceipt size={18} className="text-primary" />
                Rechnungsdetails
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1">
                  <Label htmlFor="re-nummer">Rechnungsnummer *</Label>
                  <Input
                    id="re-nummer"
                    value={rechnungsnummer}
                    onChange={e => setRechnungsnummer(e.target.value)}
                    placeholder="z.B. RE-2026-001"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-datum">Rechnungsdatum *</Label>
                  <Input
                    id="re-datum"
                    type="date"
                    value={rechnungsdatum}
                    onChange={e => setRechnungsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-netto">Betrag netto (€) *</Label>
                  <Input
                    id="re-netto"
                    type="number"
                    value={betragNetto}
                    onChange={e => setBetragNetto(e.target.value)}
                    placeholder="0.00"
                    min={0}
                    step={0.01}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-brutto">Betrag brutto (€)</Label>
                  <Input
                    id="re-brutto"
                    type="number"
                    value={betragBrutto}
                    onChange={e => setBetragBrutto(e.target.value)}
                    placeholder="0.00"
                    min={0}
                    step={0.01}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-zahlungsstatus">Zahlungsstatus *</Label>
                  <Select value={zahlungsstatus} onValueChange={setZahlungsstatus}>
                    <SelectTrigger id="re-zahlungsstatus">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RECHNUNGEN_ZAHLUNGSSTATUS.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-zahlungsart">Zahlungsart</Label>
                  <Select value={zahlungsart} onValueChange={setZahlungsart}>
                    <SelectTrigger id="re-zahlungsart">
                      <SelectValue placeholder="Bitte wählen" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Keine Angabe</SelectItem>
                      {RECHNUNGEN_ZAHLUNGSART.map(opt => (
                        <SelectItem key={opt.key} value={opt.key}>{opt.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="re-faellig">Fälligkeitsdatum</Label>
                  <Input
                    id="re-faellig"
                    type="date"
                    value={faelligkeitsdatum}
                    onChange={e => setFaelligkeitsdatum(e.target.value)}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="re-notizen">Notizen</Label>
                  <textarea
                    id="re-notizen"
                    value={rechnungNotizen}
                    onChange={e => setRechnungNotizen(e.target.value)}
                    placeholder="Anmerkungen zur Rechnung (optional)"
                    rows={2}
                    className="w-full min-w-0 rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 resize-y"
                  />
                </div>
              </div>
            </div>

            {rechnungError && (
              <div className="rounded-xl bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
                {rechnungError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                onClick={handleRechnungCreate}
                disabled={
                  !rechnungsnummer.trim() ||
                  !rechnungsdatum ||
                  !betragNetto ||
                  rechnungCreating
                }
                className="flex-1"
              >
                <IconReceipt size={16} stroke={2} className="mr-1.5" />
                {rechnungCreating ? 'Rechnung wird angelegt …' : 'Rechnung anlegen & abschließen'}
              </Button>
              <Button variant="outline" onClick={handleSkipRechnung} className="shrink-0">
                Überspringen
              </Button>
            </div>
            <p className="text-xs text-center text-muted-foreground">
              Du kannst die Rechnung auch später über die Rechnungsverwaltung anlegen.
            </p>
          </div>
        ) : (
          <div className="text-center py-12 space-y-3">
            <p className="text-sm text-muted-foreground">Dieser Schritt braucht den angelegten Auftrag aus Schritt 3.</p>
            <Button variant="outline" onClick={() => setStep(3)}>Zurück zu Schritt 3</Button>
          </div>
        )
      )}
    </IntentWizardShell>
  );
}
