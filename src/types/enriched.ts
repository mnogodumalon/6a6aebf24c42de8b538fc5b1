import type { Auftraege, Fahrzeuge, Rechnungen } from './app';

export type EnrichedFahrzeuge = Fahrzeuge & {
  kundeName: string;
};

export type EnrichedAuftraege = Auftraege & {
  kundeName: string;
  fahrzeugName: string;
  mitarbeiterName: string;
};

export type EnrichedRechnungen = Rechnungen & {
  auftragName: string;
};
