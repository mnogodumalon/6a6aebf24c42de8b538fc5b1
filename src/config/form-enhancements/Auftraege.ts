import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'auftragsnummer',
    'eingangsdatum',
    'fertigstellungsdatum',
    'status',
    'kunde',
    'fahrzeug',
    'mitarbeiter',
    'arbeitsbeschreibung',
    'ersatzteile',
    'arbeitszeit_stunden',
    'interne_notizen',
  ],
  defaults: {
    'eingangsdatum': { kind: 'today' },
    'status': { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {},
};

export const computedDeps: Record<string, string[]> = {};

export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
