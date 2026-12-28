import type { ClearanceKind, Config, Destination, EventCategory, FindingCategory, Gate, GateMode, ItemStatus, Phase, Role, SurgicalCase, Urgency } from './types';

export const ROLE: Record<Role, string> = {
  chirurgie: 'Chirurgie', anaesthesie: 'Anästhesie', stationsarzt: 'Stationsärztlicher Dienst', stationspflege: 'Stationspflege',
  op_koordination: 'OP-Koordination', op_pflege: 'OP-Pflege', aufwachraum: 'Aufwachraum / übernehmendes Team',
};
export const ROLES = Object.keys(ROLE) as Role[];
export const PHASES: { n: Phase; title: string; short: string }[] = [
  { n: 1, title: 'OP-Planung', short: 'OP-Planung' },
  { n: 2, title: 'Präoperative Vorbereitung', short: 'Präoperative Vorbereitung' },
  { n: 3, title: 'OP-Aufnahme und Sign-in', short: 'OP-Aufnahme und Sign-in' },
  { n: 4, title: 'Intraoperativer Verlauf', short: 'Intraoperativer Verlauf' },
  { n: 5, title: 'OP-Abschluss und Sign-out', short: 'OP-Abschluss und Sign-out' },
  { n: 6, title: 'Postoperative Übergabe und Fallabschluss', short: 'Postoperative Übergabe und Fallabschluss' },
];
export const phaseTitle = (n: Phase) => PHASES[n - 1].title;
export const STATUS: Record<ItemStatus, string> = {
  offen: 'Offen', in_bearbeitung: 'In Bearbeitung', erfuellt: 'Erfüllt', pruefung: 'Prüfung erforderlich',
  blockiert: 'Blockiert', nicht_zutreffend: 'Nicht zutreffend', abweichung: 'Begründete Abweichung',
};
export const URGENCY: Record<Urgency, string> = { elektiv: 'Elektiv', dringlich: 'Dringlich', notfall: 'Notfall' };
export const FINDING: Record<FindingCategory, string> = {
  blutbild: 'Blutbild', gerinnung: 'Gerinnung', blutgruppe: 'Blutgruppe und Antikörpersuchtest', elektrolyte: 'Elektrolyte und Nierenwerte',
  bildgebung: 'Bildgebung', ekg: 'EKG', echokardiografie: 'Echokardiografie',
};
export const CLEARANCE: Record<ClearanceKind, string> = { station: 'Ärztliche Stationsfreigabe', pflege: 'Pflegerische Freigabe', anaesthesie: 'Anästhesiologische Freigabe' };
export const DESTINATION: Record<Destination, string> = { aufwachraum: 'Aufwachraum', its_imc: 'Intensivstation / IMC', station: 'Normalstation (Direktverlegung)' };
export const EVENT: Record<EventCategory, string> = {
  monitoring: 'Monitoring', medikament: 'Medikamentengabe', anaesthesie: 'Anästhesiologische Maßnahme', chirurgie: 'Chirurgischer Meilenstein',
  pflege: 'Pflegerische Dokumentation', ereignis: 'Besonderes Ereignis', komplikation: 'Komplikation', zeitpunkt: 'Relevanter Zeitpunkt', verlauf: 'Postoperativer Verlauf',
};
export const MODE: Record<GateMode, string> = { regulaer: 'Regulär freigegeben', notfall: 'Im Notfallpfad fortgesetzt', retrospektiv: 'Nachträglich dokumentiert, keine Freigabe' };

export const GATES: Record<Gate, { label: string; done: string; fact: string; phase: Phase; role: (c: Config) => Role; physician?: boolean; to?: Phase }> = {
  termin: { label: 'OP-Termin bestätigen', done: 'OP-Termin bestätigt', fact: 'Patient:in wurde bereits vorbereitet', phase: 1, role: () => 'op_koordination', to: 2 },
  freigabe_op: { label: 'Patient zum OP freigeben', done: 'Patient:in zum OP freigegeben', fact: 'Patient:in wurde bereits in den OP gebracht', phase: 2, role: () => 'stationspflege', to: 3 },
  bereitschaft: { label: 'Anästhesiebereitschaft bestätigen', done: 'Anästhesiebereitschaft bestätigt', fact: 'Anästhesie wurde bereits begonnen', phase: 3, role: () => 'anaesthesie', physician: true, to: 4 },
  op_start: { label: 'OP-Freigabe nach Einleitung erteilen', done: 'OP-Freigabe nach Einleitung erteilt', fact: 'OP-Vorbereitung im Saal wurde bereits begonnen', phase: 4, role: () => 'anaesthesie', physician: true },
  timeout: { label: 'Time-out bestätigen', done: 'Time-out bestätigt', fact: '', phase: 4, role: () => 'op_pflege' },
  abschluss: { label: 'OP-Abschluss einleiten', done: 'OP-Abschluss eingeleitet', fact: 'Eingriff wurde bereits beendet', phase: 4, role: () => 'chirurgie', physician: true, to: 5 },
  signout: { label: 'Sign-out bestätigen', done: 'Sign-out bestätigt', fact: '', phase: 5, role: () => 'op_pflege' },
  verlegung: { label: 'Verlegungsfähigkeit bestätigen', done: 'Verlegungsfähigkeit bestätigt', fact: 'Patient:in hat den Saal bereits verlassen', phase: 5, role: () => 'anaesthesie', physician: true, to: 6 },
};

const pad = (n: number) => String(n).padStart(2, '0');
export const fmtTime = (t: number) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const fmtDate = (t: number) => { const d = new Date(t); return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`; };
export const sameDay = (a: number, b: number) => fmtDate(a) === fmtDate(b);
/** Time only for today, otherwise day and time. */
export const fmtStamp = (t: number, now: number) => (sameDay(t, now) ? fmtTime(t) : `${fmtDate(t).slice(0, 6)} ${fmtTime(t)}`);
export const fmtBirth = (iso: string) => iso.split('-').reverse().join('.');
export const age = (iso: string, now: number) => {
  const [y, m, d] = iso.split('-').map(Number); const n = new Date(now);
  return n.getFullYear() - y - (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d) ? 1 : 0);
};
/** "HH:MM" on the same calendar day as `ref`; null when malformed. */
export const parseTime = (s: string, ref: number): number | null => {
  const m = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(s.trim()); if (!m) return null;
  const d = new Date(ref); d.setHours(+m[1], +m[2], 0, 0); return d.getTime();
};
export const consentStatus = (c: SurgicalCase, k: 'chirurgisch' | 'anaesthesiologisch') => ({ offen: 'Offen', erteilt: 'Erteilt', widerrufen: 'Widerrufen' })[c.consents[k].status];
