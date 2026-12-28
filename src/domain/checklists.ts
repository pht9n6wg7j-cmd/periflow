import { consentStatus, FINDING, fmtTime } from './labels';
import { liveEvents } from './events';
import type { ChecklistKey, ChecklistRun, Config, SurgicalCase } from './types';

export interface ItemDef {
  id: string; label: string;
  /** Reused documentation, shown for active verification. Never a confirmation in itself. */
  data: (c: SurgicalCase) => string;
  optional?: boolean; allowNA?: boolean;
  /** A reported contradiction here must be clarified even on the emergency pathway. */
  identity?: boolean;
}

const ident = (c: SurgicalCase) => `${c.patient.name}, geb. ${c.patient.birthDate.split('-').reverse().join('.')}, Fall ${c.caseNo}`;
const allergies = (c: SurgicalCase) => (c.patient.allergies.length ? c.patient.allergies.map((a) => `${a.substance} (${a.reaction})`).join(', ') : 'Keine Allergien dokumentiert');
const consents = (c: SurgicalCase) => `Chirurgisch: ${consentStatus(c, 'chirurgisch')} · Anästhesiologisch: ${consentStatus(c, 'anaesthesiologisch')}`;
const findingList = (c: SurgicalCase, cats: string[]) => {
  const f = c.findings.filter((x) => cats.includes(x.category));
  return f.length ? f.map((x) => `${x.title} (${x.review ? 'geprüft' : 'nicht geprüft'})`).join(', ') : 'Kein Befund vorliegend';
};
const refusals = (c: SurgicalCase) => c.refusals.filter((r) => !r.lifted).map((r) => `Ablehnung: ${r.subject}`);

export const CHECKLISTS: Record<ChecklistKey, { title: string; intro: string; items: ItemDef[] }> = {
  station: {
    title: 'Ärztliche Stationskontrolle', intro: 'Vorhandene Unterlagen sichten und einzeln bestätigen.',
    items: [
      { id: 'einwilligung', label: 'Einwilligungen gesichtet', data: consents },
      { id: 'labor', label: 'Laborwerte gesichtet', data: (c) => findingList(c, ['blutbild', 'gerinnung', 'elektrolyte']) },
      { id: 'bildgebung', label: 'Bildgebung gesichtet', data: (c) => findingList(c, ['bildgebung', 'ekg', 'echokardiografie']) },
      { id: 'medikation', label: 'Dauermedikation geprüft', data: (c) => c.patient.medication.join(', ') || 'Keine Dauermedikation dokumentiert' },
      { id: 'allergien', label: 'Allergien geprüft', data: allergies },
      { id: 'blut', label: 'Blutprodukte geklärt', data: (c) => [c.bloodProducts, ...refusals(c)].join(' · '), allowNA: true },
      { id: 'markierung', label: 'Seitenmarkierung geprüft', data: (c) => c.siteMarking, allowNA: true },
    ],
  },
  pflege: {
    title: 'Pflegerische Vorbereitung', intro: 'Vorbereitung auf Station prüfen und einzeln bestätigen.',
    items: [
      { id: 'identitaet', label: 'Identität geprüft', data: ident, identity: true },
      { id: 'nuechtern', label: 'Nüchternheit geprüft', data: (c) => c.fasting },
      { id: 'vorbereitung', label: 'OP-Vorbereitung abgeschlossen', data: () => 'Haarkürzung, OP-Hemd, Thromboseprophylaxe gemäß Hausstandard' },
      { id: 'wertsachen', label: 'Zahnprothese, Schmuck und Wertsachen', data: () => 'Entfernt und sicher verwahrt' },
      { id: 'screening', label: 'Infektionsscreening geprüft', data: (c) => c.screening },
      { id: 'transport', label: 'Transportbedarf geklärt', data: () => 'Transport im Bett, Begleitung durch Pflege' },
    ],
  },
  signin1: {
    title: 'Sign-in 1: Aufnahme im OP', intro: 'Patient:in aktiv befragen. Angaben mündlich abgleichen, dann einzeln bestätigen.',
    items: [
      { id: 'identitaet', label: 'Identität aktiv erfragt', data: ident, identity: true },
      { id: 'armband', label: 'Patientenarmband abgeglichen', data: (c) => `Fallnummer ${c.caseNo}`, identity: true },
      { id: 'eingriff', label: 'Geplanter Eingriff bestätigt', data: (c) => c.procedure, identity: true },
      { id: 'markierung', label: 'Eingriffsort und Seitenmarkierung geprüft', data: (c) => `${c.site} · ${c.siteMarking}`, allowNA: true, identity: true },
      { id: 'einwilligung', label: 'Einwilligungen vorliegend', data: consents },
    ],
  },
  signin2: {
    title: 'Sign-in 2: Anästhesie', intro: 'Unabhängige zweite Prüfung vor Beginn der Anästhesie.',
    items: [
      { id: 'identitaet', label: 'Identität erneut unabhängig erfragt', data: ident, identity: true },
      { id: 'allergien', label: 'Allergien erfragt', data: allergies },
      { id: 'atemweg', label: 'Atemweg beurteilt', data: (c) => c.airway },
      { id: 'aspiration', label: 'Aspirationsrisiko beurteilt', data: (c) => c.aspiration },
      { id: 'geraete', label: 'Narkosegerät, Absaugung und Notfallequipment geprüft', data: () => 'Gerätecheck vor Ort durchführen' },
    ],
  },
  timeout: {
    title: 'Team-Time-out', intro: 'Gemeinsam und laut im Team durchführen. Die Checkliste unterstützt die mündliche Kommunikation, sie ersetzt sie nicht.',
    items: [
      { id: 'team', label: 'Teammitglieder mit Namen und Funktion vorgestellt', data: (c) => `${c.team.surgeon}, ${c.team.anaesthetist}, ${c.team.nurse}`, optional: true },
      { id: 'identitaet', label: 'Identität', data: ident, identity: true },
      { id: 'ort', label: 'Eingriffsort', data: (c) => `${c.site} · ${c.siteMarking}`, identity: true },
      { id: 'eingriff', label: 'Geplanter Eingriff', data: (c) => c.procedure, identity: true },
      { id: 'risiken', label: 'Risiken und kritische Schritte', data: (c) => [`ASA ${c.asa}`, allergies(c), ...refusals(c)].join(' · ') },
      { id: 'antibiotika', label: 'Antibiotikaprophylaxe', allowNA: true, data: (c) => { const e = liveEvents(c).find((x) => x.key === 'antibiotikum'); return e ? `${e.title}, Gabe ${fmtTime(e.eventTime)}` : 'Keine Gabe dokumentiert'; } },
      { id: 'bildgebung', label: 'Erforderliche Bildgebung verfügbar', allowNA: true, data: (c) => c.findings.filter((f) => f.category === 'bildgebung').map((f) => f.title).join(', ') || `Keine ${FINDING.bildgebung} hinterlegt` },
      { id: 'instrumente', label: 'Instrumentarium vollständig', data: () => 'Siebe und Zusatzinstrumente gemäß Eingriff' },
      { id: 'zaehlung', label: 'Ausgangszählung durchgeführt', data: () => 'Tücher, Tupfer, Nadeln, Instrumente' },
      { id: 'sterilitaet', label: 'Sterilität bestätigt', data: () => 'Indikatoren vor Ort prüfen' },
      { id: 'implantate', label: 'Implantate verfügbar', allowNA: true, data: (c) => c.planned.implants.map((i) => i.name).join(', ') || 'Keine Implantate geplant' },
    ],
  },
  abschluss: {
    title: 'Abschlusskontrolle', intro: 'Vor dem Verschluss gemeinsam prüfen.',
    items: [
      { id: 'tuecher', label: 'Zählkontrolle Tücher und Tupfer', data: () => 'Abgleich mit Ausgangszählung' },
      { id: 'instrumente', label: 'Zählkontrolle Instrumente und Nadeln', data: () => 'Abgleich mit Ausgangszählung' },
      { id: 'implantate', label: 'Implantatdokumentation vollständig', allowNA: true, data: (c) => c.implants.map((i) => `${i.name}, LOT ${i.lot}`).join(', ') || (c.planned.implants.length ? 'Noch nicht erfasst' : 'Keine Implantate geplant') },
      { id: 'praeparate', label: 'Präparate und Proben beschriftet', allowNA: true, data: (c) => c.specimens.map((s) => `${s.label} → ${s.destination}`).join(', ') || (c.planned.specimens.length ? 'Noch nicht erfasst' : 'Keine Präparate geplant') },
    ],
  },
};

export const itemDef = (k: ChecklistKey, id: string) => CHECKLISTS[k].items.find((i) => i.id === id)!;

/** The stored run, or an unsaved one built from the current template version. A stored run keeps its version. */
export const getRun = (c: SurgicalCase, k: ChecklistKey, config: Config): ChecklistRun =>
  c.checklists[k] ?? {
    version: config.templates[k].version,
    itemIds: CHECKLISTS[k].items.filter((i) => !(i.optional && config.templates[k].disabled.includes(i.id))).map((i) => i.id),
    entries: {},
  };
export const entryOf = (r: ChecklistRun, id: string) => r.entries[id] ?? { status: 'offen' as const, discrepancies: [] };
export const itemOk = (r: ChecklistRun, id: string) => ['bestaetigt', 'nicht_zutreffend'].includes(entryOf(r, id).status);
export const runProgress = (r: ChecklistRun) => ({ done: r.itemIds.filter((i) => itemOk(r, i)).length, total: r.itemIds.length, issues: r.itemIds.filter((i) => entryOf(r, i).status === 'abweichung').length });
export const runComplete = (r: ChecklistRun) => runProgress(r).done === r.itemIds.length;

export const checklistRole = (k: ChecklistKey, config: Config) =>
  ({ station: 'stationsarzt', pflege: 'stationspflege', signin1: config.signIn1Role, signin2: config.signIn2Role, timeout: 'op_pflege', abschluss: 'op_pflege' } as const)[k];
export const checklistPhase = { station: 2, pflege: 2, signin1: 3, signin2: 3, timeout: 4, abschluss: 5 } as const;
