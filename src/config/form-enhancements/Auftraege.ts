import type { FormEnhancements } from './types';

export const formEnhancements: FormEnhancements = {
  fieldOrder: [
    'auftragsnummer',
    'kunde',
    'fahrzeug',
    'status',
    { row: ['eingangsdatum', 'fertigstellungsdatum'] },
    'arbeitsbeschreibung',
    'ersatzteile',
    'arbeitszeit_stunden',
    'mitarbeiter',
    'interne_notizen',
  ],
  defaults: {
    eingangsdatum: { kind: 'today' },
    fertigstellungsdatum: { kind: 'todayOffset', days: 7 },
    status: { kind: 'lookup', key: 'offen', label: 'Offen' },
  },
  computed: {
    // Keine Berechnungen — arbeitszeit_stunden existiert, aber es gibt keinen
    // Stundensatz im Auftrag selbst und keine target_numeric_fields auf
    // Mitarbeiter mit Preis/Satz. Die Kostenkalkulation gehört zur Rechnung.
  },
};

export const computedDeps: Record<string, string[]> = {};
export const computedApplookupRefs: Record<string, {lookupKey: string}[]> = {};
