import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'rechnungsnummer',
    'rechnungsdatum',
    'zahlungsstatus',
    'zahlungsart',
    'faelligkeitsdatum',
    'betrag_netto',
    'betrag_brutto',
    'auftrag',
    'notizen',
  ],
  defaults: {
    'rechnungsdatum': { kind: 'today' },
    'faelligkeitsdatum': { kind: 'todayOffset', days: 14 },
    'zahlungsstatus': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {
    'mwst_betrag': { op: 'mul', left: { kind: 'field', key: 'betrag_netto' }, right: { kind: 'literal', value: 0.19 } },
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
