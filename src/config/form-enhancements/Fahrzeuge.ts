import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'kennzeichen',
    'marke',
    'modell',
    'baujahr',
    'fahrgestellnummer',
    'kilometerstand',
    'kraftstoffart',
    'kunde',
  ],
  defaults: {
    // Keine signifikanten Defaults — Fahrzeugdaten sind individuelle Stammdaten
  },
  computed: {
    // Keine Berechnungen — Baujahr und Kilometerstand sind statische Datenfelder
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
