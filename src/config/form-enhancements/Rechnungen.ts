import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'rechnungsnummer',
    { row: ['rechnungsdatum', 'faelligkeitsdatum'], cols: '1fr 1fr' },
    'zahlungsstatus',
    'zahlungsart',
    { row: ['betrag_netto', 'betrag_brutto'], cols: '1fr 1fr' },
    'auftrag',
    'notizen',
  ],
  defaults: {
    'rechnungsdatum': { kind: 'today' },
    'faelligkeitsdatum': { kind: 'todayOffset', days: 14 },
    'zahlungsstatus': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {
    '_mwst_betrag': { op: 'sub', left: { kind: 'field', key: 'betrag_brutto' }, right: { kind: 'field', key: 'betrag_netto' } },
  },
};

export const computedDeps: Record<string, string[]> = {};

export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
