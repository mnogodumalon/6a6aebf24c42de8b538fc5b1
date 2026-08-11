import { lookupLabel } from '@/i18n';

// AUTOMATICALLY GENERATED TYPES - DO NOT EDIT

export type LookupValue = { key: string; label: string };
export type GeoLocation = { lat: number; long: number; info?: string };

export type AttachmentType = 'file' | 'note' | 'url' | 'json';
export interface Attachment {
  id: string;
  type: AttachmentType;
  label: string | null;
  value: string | null;
  active: boolean;
  createdat?: string | null;
  updatedat?: string | null;
}

export interface AttachmentInput {
  type: AttachmentType;
  label?: string;
  value: string;
  active?: boolean;
}

export interface Kunden {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    nachname?: string;
    telefon?: string;
    email?: string;
    strasse?: string;
    hausnummer?: string;
    postleitzahl?: string;
    ort?: string;
    notizen?: string;
    vorname?: string;
  };
}

export interface Fahrzeuge {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    kennzeichen?: string;
    marke?: string;
    modell?: string;
    baujahr?: number;
    fahrgestellnummer?: string;
    kilometerstand?: number;
    kraftstoffart?: LookupValue;
    kunde?: string; // applookup -> URL zu 'Kunden' Record
  };
}

export interface Mitarbeiter {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    vorname?: string;
    nachname?: string;
    position?: LookupValue;
    telefon?: string;
    email?: string;
    notizen?: string;
  };
}

export interface Auftraege {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    auftragsnummer?: string;
    eingangsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    fertigstellungsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    status?: LookupValue;
    arbeitsbeschreibung?: string;
    ersatzteile?: string;
    arbeitszeit_stunden?: number;
    kunde?: string; // applookup -> URL zu 'Kunden' Record
    fahrzeug?: string; // applookup -> URL zu 'Fahrzeuge' Record
    mitarbeiter?: string[];
    interne_notizen?: string;
  };
}

export interface Rechnungen {
  record_id: string;
  /** The API field. */
  created_at: string;
  updated_at: string | null;
  /** Alias of created_at, filled by the read helpers. The API sends
   *  snake_case only — reading `createdat` off a raw record yields
   *  undefined, which type-checks and then crashes at runtime. */
  createdat: string;
  updatedat: string | null;
  fields: {
    rechnungsnummer?: string;
    rechnungsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    betrag_netto?: number;
    betrag_brutto?: number;
    zahlungsstatus?: LookupValue;
    zahlungsart?: LookupValue;
    faelligkeitsdatum?: string; // Format: YYYY-MM-DD oder ISO String
    auftrag?: string; // applookup -> URL zu 'Auftraege' Record
    notizen?: string;
  };
}

export const APP_IDS = {
  KUNDEN: '6a6aebc6e79326c051d9e3e8',
  FAHRZEUGE: '6a6aebca3a976c95f329f828',
  MITARBEITER: '6a6aebcb9497a0de6c8bfed6',
  AUFTRAEGE: '6a6aebcbba79eefe11803896',
  RECHNUNGEN: '6a6aebcc93253847dc8768b8',
} as const;


export const LOOKUP_OPTIONS: Record<string, Record<string, {key: string, label: string}[]>> = {
  'fahrzeuge': {
    kraftstoffart: [{ key: "benzin", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "benzin") ?? "Benzin"; } }, { key: "diesel", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "diesel") ?? "Diesel"; } }, { key: "elektro", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "elektro") ?? "Elektro"; } }, { key: "hybrid", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "hybrid") ?? "Hybrid"; } }, { key: "erdgas_cng", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "erdgas_cng") ?? "Erdgas (CNG)"; } }, { key: "wasserstoff", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "wasserstoff") ?? "Wasserstoff"; } }, { key: "sonstige", get label() { return lookupLabel('fahrzeuge', 'kraftstoffart', "sonstige") ?? "Sonstige"; } }],
  },
  'mitarbeiter': {
    position: [{ key: "serviceberater", get label() { return lookupLabel('mitarbeiter', 'position', "serviceberater") ?? "Serviceberater/in"; } }, { key: "werkstattleiter", get label() { return lookupLabel('mitarbeiter', 'position', "werkstattleiter") ?? "Werkstattleiter/in"; } }, { key: "auszubildender", get label() { return lookupLabel('mitarbeiter', 'position', "auszubildender") ?? "Auszubildende/r"; } }, { key: "sonstige", get label() { return lookupLabel('mitarbeiter', 'position', "sonstige") ?? "Sonstige"; } }, { key: "kfz_mechatroniker", get label() { return lookupLabel('mitarbeiter', 'position', "kfz_mechatroniker") ?? "Kfz-Mechatroniker/in"; } }],
  },
  'auftraege': {
    status: [{ key: "offen", get label() { return lookupLabel('auftraege', 'status', "offen") ?? "Offen"; } }, { key: "in_bearbeitung", get label() { return lookupLabel('auftraege', 'status', "in_bearbeitung") ?? "In Bearbeitung"; } }, { key: "warten_auf_teile", get label() { return lookupLabel('auftraege', 'status', "warten_auf_teile") ?? "Warten auf Teile"; } }, { key: "abgeschlossen", get label() { return lookupLabel('auftraege', 'status', "abgeschlossen") ?? "Abgeschlossen"; } }, { key: "storniert", get label() { return lookupLabel('auftraege', 'status', "storniert") ?? "Storniert"; } }],
  },
  'rechnungen': {
    zahlungsstatus: [{ key: "offen", get label() { return lookupLabel('rechnungen', 'zahlungsstatus', "offen") ?? "Offen"; } }, { key: "bezahlt", get label() { return lookupLabel('rechnungen', 'zahlungsstatus', "bezahlt") ?? "Bezahlt"; } }, { key: "teilweise_bezahlt", get label() { return lookupLabel('rechnungen', 'zahlungsstatus', "teilweise_bezahlt") ?? "Teilweise bezahlt"; } }, { key: "ueberfaellig", get label() { return lookupLabel('rechnungen', 'zahlungsstatus', "ueberfaellig") ?? "Überfällig"; } }, { key: "storniert", get label() { return lookupLabel('rechnungen', 'zahlungsstatus', "storniert") ?? "Storniert"; } }],
    zahlungsart: [{ key: "bar", get label() { return lookupLabel('rechnungen', 'zahlungsart', "bar") ?? "Bar"; } }, { key: "ec_karte", get label() { return lookupLabel('rechnungen', 'zahlungsart', "ec_karte") ?? "EC-Karte"; } }, { key: "kreditkarte", get label() { return lookupLabel('rechnungen', 'zahlungsart', "kreditkarte") ?? "Kreditkarte"; } }, { key: "ueberweisung", get label() { return lookupLabel('rechnungen', 'zahlungsart', "ueberweisung") ?? "Überweisung"; } }, { key: "sonstige", get label() { return lookupLabel('rechnungen', 'zahlungsart', "sonstige") ?? "Sonstige"; } }],
  },
};

export const FIELD_TYPES: Record<string, Record<string, string>> = {
  'kunden': {
    'nachname': 'string/text',
    'telefon': 'string/tel',
    'email': 'string/email',
    'strasse': 'string/text',
    'hausnummer': 'string/text',
    'postleitzahl': 'string/text',
    'ort': 'string/text',
    'notizen': 'string/textarea',
    'vorname': 'string/text',
  },
  'fahrzeuge': {
    'kennzeichen': 'string/text',
    'marke': 'string/text',
    'modell': 'string/text',
    'baujahr': 'number',
    'fahrgestellnummer': 'string/text',
    'kilometerstand': 'number',
    'kraftstoffart': 'lookup/select',
    'kunde': 'applookup/select',
  },
  'mitarbeiter': {
    'vorname': 'string/text',
    'nachname': 'string/text',
    'position': 'lookup/select',
    'telefon': 'string/tel',
    'email': 'string/email',
    'notizen': 'string/textarea',
  },
  'auftraege': {
    'auftragsnummer': 'string/text',
    'eingangsdatum': 'date/date',
    'fertigstellungsdatum': 'date/date',
    'status': 'lookup/select',
    'arbeitsbeschreibung': 'string/textarea',
    'ersatzteile': 'string/textarea',
    'arbeitszeit_stunden': 'number',
    'kunde': 'applookup/select',
    'fahrzeug': 'applookup/select',
    'mitarbeiter': 'multipleapplookup/select',
    'interne_notizen': 'string/textarea',
  },
  'rechnungen': {
    'rechnungsnummer': 'string/text',
    'rechnungsdatum': 'date/date',
    'betrag_netto': 'number',
    'betrag_brutto': 'number',
    'zahlungsstatus': 'lookup/select',
    'zahlungsart': 'lookup/select',
    'faelligkeitsdatum': 'date/date',
    'auftrag': 'applookup/select',
    'notizen': 'string/textarea',
  },
};

export const HUB_TOPOLOGY: Record<string, { field: string; entity: string }[]> = {
};

type StripLookup<T> = {
  [K in keyof T]: T[K] extends LookupValue | undefined ? string | LookupValue | undefined
    : T[K] extends LookupValue[] | undefined ? string[] | LookupValue[] | undefined
    : T[K];
};

// Helper Types for creating new records (lookup fields as plain strings for API)
export type CreateKunden = StripLookup<Kunden['fields']>;
export type CreateFahrzeuge = StripLookup<Fahrzeuge['fields']>;
export type CreateMitarbeiter = StripLookup<Mitarbeiter['fields']>;
export type CreateAuftraege = StripLookup<Auftraege['fields']>;
export type CreateRechnungen = StripLookup<Rechnungen['fields']>;