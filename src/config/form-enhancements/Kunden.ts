import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'vorname',
    'nachname',
    { row: ['strasse', 'hausnummer'], cols: '2fr 1fr' },
    { row: ['postleitzahl', 'ort'], cols: '1fr 2fr' },
    'email',
    'telefon',
    'notizen',
  ],
  defaults: {},
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
