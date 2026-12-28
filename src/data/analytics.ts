// Synthetic demonstration data. Not measured, not derived from any real case.
export const DOC_TIME = [{ rolle: 'Chirurgie', wert: 24 }, { rolle: 'Anästhesie', wert: 31 }, { rolle: 'OP-Pflege', wert: 19 }, { rolle: 'Station', wert: 16 }, { rolle: 'Aufwachraum', wert: 9 }];
export const WEEKS = ['KW 1', 'KW 2', 'KW 3', 'KW 4', 'KW 5', 'KW 6', 'KW 7', 'KW 8'];
export const DUPLICATES = [11, 10.5, 9.8, 8.1, 7.2, 5.9, 5.1, 4.6].map((wert, i) => ({ woche: WEEKS[i], wert }));
export const COMPLETE = [71, 73, 72, 79, 84, 88, 90, 93].map((wert, i) => ({ woche: WEEKS[i], wert }));
export const DELAYS = [{ grund: 'Befund fehlend oder neu', wert: 14 }, { grund: 'Freigabe ausstehend', wert: 11 }, { grund: 'Ressource nicht verfügbar', wert: 8 }, { grund: 'Pflegevorbereitung offen', wert: 6 }, { grund: 'Einwilligung fehlend', wert: 3 }];
export const OPEN_DOCS = [{ alter: 'unter 24 h', wert: 12 }, { alter: '1 bis 3 Tage', wert: 7 }, { alter: 'über 3 Tage', wert: 2 }];
