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
    'position': { kind: 'lookup', key: 'kfz_mechatroniker', label: 'Kfz-Mechatroniker/in' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
