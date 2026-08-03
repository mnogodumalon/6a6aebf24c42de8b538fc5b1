import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    { row: ['vorname', 'nachname'] },
    'position',
    'email',
    'telefon',
    'notizen',
  ],
  defaults: {
    'position': { kind: 'lookup', key: 'sonstige', label: 'Sonstige' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};

export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
