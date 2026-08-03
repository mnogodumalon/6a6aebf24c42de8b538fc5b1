import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'auftragsnummer',
    { row: ['eingangsdatum', 'fertigstellungsdatum'] },
    'status',
    'kunde',
    'fahrzeug',
    'arbeitsbeschreibung',
    'ersatzteile',
    'arbeitszeit_stunden',
    'mitarbeiter',
    'interne_notizen',
  ],
  defaults: {
    'eingangsdatum': { kind: 'today' },
    'fertigstellungsdatum': { kind: 'todayOffset', days: 3 },
    'status': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};

export const computedApplookupRefs: Record<string, { lookupKey: string }[]> = {};
