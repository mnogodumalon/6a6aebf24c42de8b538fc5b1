import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'auftragsnummer',
    { row: ['eingangsdatum', 'fertigstellungsdatum'], cols: '1fr 1fr' },
    'status',
    'arbeitsbeschreibung',
    'ersatzteile',
    'arbeitszeit_stunden',
    'kunde',
    'fahrzeug',
    'mitarbeiter',
    'interne_notizen',
  ],
  defaults: {
    'eingangsdatum': { kind: 'today' },
    'fertigstellungsdatum': { kind: 'todayOffset', days: 14 },
    'status': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};

export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
