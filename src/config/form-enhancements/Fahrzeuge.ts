import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'kennzeichen',
    'marke',
    'modell',
    { row: ['baujahr', 'kilometerstand'] },
    'fahrgestellnummer',
    'kraftstoffart',
    'kunde',
  ],
  defaults: {
    'kraftstoffart': { kind: 'lookup', key: 'benzin', label: 'Benzin' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
