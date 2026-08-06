import type { EnrichedAuftraege, EnrichedFahrzeuge, EnrichedRechnungen } from '@/types/enriched';
import type { Auftraege, Fahrzeuge, Kunden, Mitarbeiter, Rechnungen } from '@/types/app';
import { extractRecordId } from '@/services/livingAppsService';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function resolveDisplay(url: unknown, map: Map<string, any>, ...fields: string[]): string {
  if (!url) return '';
  const id = extractRecordId(url);
  if (!id) return '';
  const r = map.get(id);
  if (!r) return '';
  return fields.map(f => String(r.fields[f] ?? '')).join(' ').trim();
}

interface FahrzeugeMaps {
  kundenMap: Map<string, Kunden>;
}

export function enrichFahrzeuge(
  fahrzeuge: Fahrzeuge[],
  maps: FahrzeugeMaps
): EnrichedFahrzeuge[] {
  return fahrzeuge.map(r => ({
    ...r,
    kundeName: resolveDisplay(r.fields.kunde, maps.kundenMap, 'vorname', 'nachname'),
  }));
}

interface AuftraegeMaps {
  kundenMap: Map<string, Kunden>;
  fahrzeugeMap: Map<string, Fahrzeuge>;
  mitarbeiterMap: Map<string, Mitarbeiter>;
}

export function enrichAuftraege(
  auftraege: Auftraege[],
  maps: AuftraegeMaps
): EnrichedAuftraege[] {
  return auftraege.map(r => ({
    ...r,
    kundeName: resolveDisplay(r.fields.kunde, maps.kundenMap, 'vorname', 'nachname'),
    fahrzeugName: resolveDisplay(r.fields.fahrzeug, maps.fahrzeugeMap, 'kennzeichen'),
    mitarbeiterName: resolveDisplay(r.fields.mitarbeiter, maps.mitarbeiterMap, 'vorname', 'nachname'),
  }));
}

interface RechnungenMaps {
  auftraegeMap: Map<string, Auftraege>;
}

export function enrichRechnungen(
  rechnungen: Rechnungen[],
  maps: RechnungenMaps
): EnrichedRechnungen[] {
  return rechnungen.map(r => ({
    ...r,
    auftragName: resolveDisplay(r.fields.auftrag, maps.auftraegeMap, 'auftragsnummer'),
  }));
}
