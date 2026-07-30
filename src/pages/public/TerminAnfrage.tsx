import { useEffect, useState } from 'react';
import { PublicShell } from '@/components/PublicShell';
import { IntentWizardShell } from '@/components/blocks/IntentWizardShell';
import {
  loadPublicPagesConfig,
  createPublicRecord,
  recordRef,
  prepareChallenge,
  PageUnavailableError,
  type PublicPagesConfig,
  type PublicPageConfig,
} from '@/lib/publicClient';
import { format } from 'date-fns';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { IconCircleCheck, IconLoader2, IconCar, IconUser, IconTool, IconAlertCircle } from '@tabler/icons-react';
import { Card, CardContent } from '@/components/ui/card';

const STEPS = [
  { label: 'Kontakt' },
  { label: 'Fahrzeug' },
  { label: 'Anliegen' },
];

interface KontaktData {
  vorname: string;
  nachname: string;
  telefon: string;
  email: string;
}

interface FahrzeugData {
  kennzeichen: string;
  marke: string;
  modell: string;
  baujahr: string;
  kraftstoffart: string;
}

interface AnliegenData {
  arbeitsbeschreibung: string;
  fertigstellungsdatum: string;
}

export default function TerminAnfrage() {
  const [cfg, setCfg] = useState<PublicPagesConfig | null>(null);
  const [page, setPage] = useState<PublicPageConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);

  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const [kontakt, setKontakt] = useState<KontaktData>({ vorname: '', nachname: '', telefon: '', email: '' });
  const [fahrzeug, setFahrzeug] = useState<FahrzeugData>({ kennzeichen: '', marke: '', modell: '', baujahr: '', kraftstoffart: '' });
  const [anliegen, setAnliegen] = useState<AnliegenData>({ arbeitsbeschreibung: '', fertigstellungsdatum: '' });

  useEffect(() => {
    loadPublicPagesConfig().then(c => {
      if (!c) { setUnavailable(true); setLoading(false); return; }
      const p = c.pages['termin-anfrage'] ?? null;
      if (!p) { setUnavailable(true); setLoading(false); return; }
      setCfg(c);
      setPage(p);
      setLoading(false);
    });
  }, []);

  if (loading || unavailable || !cfg || !page) {
    return <PublicShell loading={loading} unavailable={!loading && unavailable} />;
  }

  // Find endpoints by entity
  const kundenEp = page.endpoints?.find(e => e.entity === 'kunden' && e.op === 'create');
  const fahrzeugeEp = page.endpoints?.find(e => e.entity === 'fahrzeuge' && e.op === 'create');
  const auftraegeEp = page.endpoints?.find(e => e.entity === 'auftraege' && e.op === 'create');

  const handleFirstFocus = () => {
    if (!kundenEp) return;
    prepareChallenge(cfg, { ...page, app_id: kundenEp.app_id }, 'POST', `/apps/${kundenEp.app_id}/records`);
  };

  const handleSubmitAll = async () => {
    if (!kundenEp || !fahrzeugeEp || !auftraegeEp) {
      setSubmitError('Seitenkonfiguration fehlt. Bitte versuche es später erneut.');
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      // 1. Kunde anlegen
      const kundePage = { ...page, app_id: kundenEp.app_id };
      const kundeResult = await createPublicRecord(cfg, kundePage, {
        vorname: kontakt.vorname,
        nachname: kontakt.nachname,
        ...(kontakt.telefon ? { telefon: kontakt.telefon } : {}),
        ...(kontakt.email ? { email: kontakt.email } : {}),
      });

      // 2. Fahrzeug anlegen (mit Kundenverweis)
      const fahrzeugPage = { ...page, app_id: fahrzeugeEp.app_id };
      const fahrzeugResult = await createPublicRecord(cfg, fahrzeugPage, {
        kennzeichen: fahrzeug.kennzeichen,
        marke: fahrzeug.marke,
        modell: fahrzeug.modell,
        ...(fahrzeug.baujahr ? { baujahr: Number(fahrzeug.baujahr) } : {}),
        ...(fahrzeug.kraftstoffart ? { kraftstoffart: fahrzeug.kraftstoffart } : {}),
        kunde: recordRef(cfg, page, kundenEp.app_id, kundeResult.id),
      });

      // 3. Auftrag anlegen (mit Kunden- und Fahrzeugverweis)
      const auftragPage = { ...page, app_id: auftraegeEp.app_id };
      const auftragNr = `WEB-${format(new Date(), 'yyyyMMdd')}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
      const heute = format(new Date(), 'yyyy-MM-dd');
      await createPublicRecord(cfg, auftragPage, {
        auftragsnummer: auftragNr,
        eingangsdatum: heute,
        arbeitsbeschreibung: anliegen.arbeitsbeschreibung,
        ...(anliegen.fertigstellungsdatum ? { fertigstellungsdatum: anliegen.fertigstellungsdatum } : {}),
        kunde: recordRef(cfg, page, kundenEp.app_id, kundeResult.id),
        fahrzeug: recordRef(cfg, page, fahrzeugeEp.app_id, fahrzeugResult.id),
      });

      setDone(true);
    } catch (err) {
      if (err instanceof PageUnavailableError) {
        setSubmitError('Diese Seite ist derzeit nicht verfügbar. Bitte ruf uns direkt an.');
      } else if (err instanceof Error) {
        setSubmitError('Beim Senden ist ein Fehler aufgetreten. Bitte versuche es erneut.');
      } else {
        setSubmitError('Unbekannter Fehler. Bitte versuche es erneut.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <PublicShell>
        <div className="flex flex-col items-center justify-center py-12 gap-5 text-center">
          <div className="w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <IconCircleCheck size={36} className="text-primary" stroke={1.5} />
          </div>
          <div>
            <h1 className="text-2xl font-semibold text-foreground mb-2">Anfrage gesendet!</h1>
            <p className="text-muted-foreground max-w-sm mx-auto">
              Wir haben deine Anfrage erhalten und melden uns so bald wie möglich bei dir.
            </p>
          </div>
          <Card className="w-full max-w-sm text-left">
            <CardContent className="pt-5 space-y-2">
              <div className="flex items-center gap-2 text-sm">
                <IconUser size={16} className="shrink-0 text-muted-foreground" />
                <span className="font-medium">{kontakt.vorname} {kontakt.nachname}</span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <IconCar size={16} className="shrink-0 text-muted-foreground" />
                <span>{fahrzeug.marke} {fahrzeug.modell} · {fahrzeug.kennzeichen}</span>
              </div>
              {anliegen.fertigstellungsdatum && (
                <div className="flex items-start gap-2 text-sm">
                  <IconTool size={16} className="shrink-0 text-muted-foreground mt-0.5" />
                  <span>Wunschdatum: {format(new Date(anliegen.fertigstellungsdatum), 'dd.MM.yyyy')}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </PublicShell>
    );
  }

  return (
    <PublicShell title="Werkstatttermin anfragen" description="Füll das Formular aus — wir melden uns zur Bestätigung.">
      <IntentWizardShell
        steps={STEPS}
        currentStep={step}
        onStepChange={setStep}
        back={false}
      >
        {/* ─── Schritt 1: Kontaktdaten ────────────────────────────────── */}
        {step === 1 && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <IconUser size={18} className="shrink-0 text-muted-foreground" />
                <h2 className="font-semibold text-foreground">Deine Kontaktdaten</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="vorname">Vorname <span className="text-destructive">*</span></Label>
                  <Input
                    id="vorname"
                    value={kontakt.vorname}
                    placeholder="Max"
                    onChange={e => setKontakt(k => ({ ...k, vorname: e.target.value }))}
                    onFocus={handleFirstFocus}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="nachname">Nachname <span className="text-destructive">*</span></Label>
                  <Input
                    id="nachname"
                    value={kontakt.nachname}
                    placeholder="Mustermann"
                    onChange={e => setKontakt(k => ({ ...k, nachname: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="telefon">Telefonnummer</Label>
                <Input
                  id="telefon"
                  type="tel"
                  value={kontakt.telefon}
                  placeholder="+49 89 123456"
                  onChange={e => setKontakt(k => ({ ...k, telefon: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="email">E-Mail-Adresse</Label>
                <Input
                  id="email"
                  type="email"
                  value={kontakt.email}
                  placeholder="max@beispiel.de"
                  onChange={e => setKontakt(k => ({ ...k, email: e.target.value }))}
                />
              </div>
              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setStep(2)}
                  disabled={!kontakt.vorname.trim() || !kontakt.nachname.trim()}
                >
                  Weiter
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ─── Schritt 2: Fahrzeug ────────────────────────────────────── */}
        {step === 2 && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <IconCar size={18} className="shrink-0 text-muted-foreground" />
                <h2 className="font-semibold text-foreground">Dein Fahrzeug</h2>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="marke">Marke <span className="text-destructive">*</span></Label>
                  <Input
                    id="marke"
                    value={fahrzeug.marke}
                    placeholder="VW, BMW, Mercedes …"
                    onChange={e => setFahrzeug(f => ({ ...f, marke: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="modell">Modell <span className="text-destructive">*</span></Label>
                  <Input
                    id="modell"
                    value={fahrzeug.modell}
                    placeholder="Golf, 3er, C-Klasse …"
                    onChange={e => setFahrzeug(f => ({ ...f, modell: e.target.value }))}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="kennzeichen">Kennzeichen <span className="text-destructive">*</span></Label>
                  <Input
                    id="kennzeichen"
                    value={fahrzeug.kennzeichen}
                    placeholder="M-AB 1234"
                    onChange={e => setFahrzeug(f => ({ ...f, kennzeichen: e.target.value.toUpperCase() }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="baujahr">Baujahr</Label>
                  <Input
                    id="baujahr"
                    type="number"
                    value={fahrzeug.baujahr}
                    placeholder="z. B. 2019"
                    min="1900"
                    max={new Date().getFullYear()}
                    onChange={e => setFahrzeug(f => ({ ...f, baujahr: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="kraftstoffart">Kraftstoffart</Label>
                <Select
                  value={fahrzeug.kraftstoffart}
                  onValueChange={v => setFahrzeug(f => ({ ...f, kraftstoffart: v }))}
                >
                  <SelectTrigger id="kraftstoffart">
                    <SelectValue placeholder="Bitte wählen …" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="benzin">Benzin</SelectItem>
                    <SelectItem value="diesel">Diesel</SelectItem>
                    <SelectItem value="elektro">Elektro</SelectItem>
                    <SelectItem value="hybrid">Hybrid</SelectItem>
                    <SelectItem value="erdgas_cng">Erdgas (CNG)</SelectItem>
                    <SelectItem value="wasserstoff">Wasserstoff</SelectItem>
                    <SelectItem value="sonstige">Sonstige</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(1)}>Zurück</Button>
                <Button
                  onClick={() => setStep(3)}
                  disabled={!fahrzeug.kennzeichen.trim() || !fahrzeug.marke.trim() || !fahrzeug.modell.trim()}
                >
                  Weiter
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        {/* ─── Schritt 3: Anliegen ────────────────────────────────────── */}
        {step === 3 && (
          <Card>
            <CardContent className="pt-6 space-y-4">
              <div className="flex items-center gap-2 mb-1">
                <IconTool size={18} className="shrink-0 text-muted-foreground" />
                <h2 className="font-semibold text-foreground">Dein Anliegen</h2>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="beschreibung">Was soll gemacht werden? <span className="text-destructive">*</span></Label>
                <Textarea
                  id="beschreibung"
                  value={anliegen.arbeitsbeschreibung}
                  placeholder="z. B. Inspektion fällig, Bremsbeläge wechseln, Klimaanlage läuft nicht …"
                  rows={4}
                  onChange={e => setAnliegen(a => ({ ...a, arbeitsbeschreibung: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wunschdatum">Wunschdatum (optional)</Label>
                <Input
                  id="wunschdatum"
                  type="date"
                  value={anliegen.fertigstellungsdatum}
                  min={format(new Date(), 'yyyy-MM-dd')}
                  onChange={e => setAnliegen(a => ({ ...a, fertigstellungsdatum: e.target.value }))}
                />
              </div>

              {submitError && (
                <div className="flex items-start gap-2 rounded-lg bg-destructive/10 text-destructive p-3 text-sm">
                  <IconAlertCircle size={16} className="shrink-0 mt-0.5" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(2)} disabled={submitting}>Zurück</Button>
                <Button
                  onClick={handleSubmitAll}
                  disabled={!anliegen.arbeitsbeschreibung.trim() || submitting}
                >
                  {submitting ? (
                    <span className="flex items-center gap-2">
                      <IconLoader2 size={16} className="animate-spin shrink-0" />
                      Wird gesendet …
                    </span>
                  ) : (
                    'Anfrage senden'
                  )}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </IntentWizardShell>
    </PublicShell>
  );
}
