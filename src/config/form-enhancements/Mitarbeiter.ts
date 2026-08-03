import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    { row: ['vorname', 'nachname'] },
    'position',
    'telefon',
    'email',
    'notizen',
  ],
  defaults: {
    // Keine signifikanten Defaults — Position/Rolle wird per Anfrage bestimmt
  },
  computed: {
    // Keine Berechnungen — reine Stammdaten
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
