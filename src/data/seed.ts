// Fictional patients and cases. The starting state is produced by the engine itself, not typed in by hand.
import { playUntil } from '@/domain/autoplay';
import { CHECKLISTS } from '@/domain/checklists';
import { run, type Command, type Payloads } from '@/domain/engine';
import { clearanceValid } from '@/domain/rules';
import type { ChecklistKey, Config, Finding, FindingCategory, Implant, Notice, Patient, PostopOrder, Resource, Specimen, SurgicalCase, Urgency } from '@/domain/types';
import { PEOPLE, person } from './people';

const MIN = 60_000, HOUR = 60 * MIN;
export const startOfDay = (t: number) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
/** Local wall-clock time on the demo day, safe across daylight-saving changes. */
const clock = (day: number, h: number, m: number, offset = 0) => { const d = new Date(day); d.setDate(d.getDate() + offset); d.setHours(h, m, 0, 0); return d.getTime(); };

export const defaultConfig = (): Config => ({
  templates: Object.fromEntries((Object.keys(CHECKLISTS) as ChecklistKey[]).map((k) => [k, { version: 1, disabled: k === 'timeout' ? ['team'] : [] }])) as Config['templates'],
  monitored: ['blutbild', 'gerinnung', 'elektrolyte', 'bildgebung', 'ekg', 'echokardiografie', 'blutgruppe'], signIn1Role: 'op_pflege', signIn2Role: 'anaesthesie', twoPersons: true,
});

const P = (id: string, name: string, sex: 'm' | 'w', birthDate: string, ward: string, allergies: Patient['allergies'], history: string[], medication: string[]): Patient => ({ id, name, sex, birthDate, ward, allergies, history, medication, source: 'Stammdaten (simuliert)' });
export const PATIENTS: Patient[] = [
  P('p1', 'Lindner, Karin', 'w', '1974-03-18', 'Station 3A', [], ['Arterielle Hypertonie'], ['Ramipril 5 mg 1-0-0']),
  P('p2', 'Hartwig, Thomas', 'm', '1962-05-09', 'Station 3B', [{ substance: 'Latex', reaction: 'Kontakturtikaria' }], ['Arterielle Hypertonie', 'Koronare Herzkrankheit, Stent 2021', 'Diabetes mellitus Typ 2'], ['ASS 100 mg 1-0-0', 'Bisoprolol 5 mg 1-0-0', 'Metformin 1000 mg, pausiert']),
  P('p3', 'Krüger, Helga', 'w', '1947-08-27', 'Notaufnahme', [{ substance: 'Penicillin', reaction: 'Exanthem' }], ['Herzinsuffizienz NYHA II', 'Vorhofflimmern', 'Zustand nach Hysterektomie'], ['Apixaban 5 mg, letzte Einnahme gestern 08:00', 'Torasemid 10 mg 1-0-0']),
  P('p4', 'Yilmaz, Deniz', 'm', '1985-11-02', 'Station 2A', [], [], []),
  P('p5', 'Vogt, Ingrid', 'w', '1941-01-30', 'Station 4A', [{ substance: 'Metamizol', reaction: 'Hypotonie' }], ['Osteoporose', 'Chronische Niereninsuffizienz Stadium 3'], ['Pantoprazol 20 mg 1-0-0']),
  P('p6', 'Okafor, Daniel', 'm', '1998-06-14', 'Notaufnahme', [], [], []),
  P('p7', 'Sommer, Petra', 'w', '1969-12-05', 'Station 3A', [{ substance: 'Pflaster (Acrylat)', reaction: 'Kontaktekzem' }], ['Hypothyreose'], ['L-Thyroxin 75 µg 1-0-0']),
];

const ORDERS: PostopOrder[] = [
  { id: 'o1', kind: 'Überwachung', text: 'Vitalzeichen und Drainagen gemäß Aufwachraumstandard' },
  { id: 'o2', kind: 'Medikation', text: 'Schmerztherapie gemäß Hausstandard' },
  { id: 'o3', kind: 'Diagnostik', text: 'Blutbild-Kontrolle heute 18:00 und morgen früh' },
  { id: 'o4', kind: 'Mobilisation', text: 'Mobilisation am Abend des OP-Tages' },
  { id: 'o5', kind: 'Ernährung', text: 'Schluckweise Wasser, danach Kostaufbau nach Rücksprache' },
];
const labs = (hb: string, ref: string): Omit<Finding, 'id' | 'receivedAt' | 'review'>[] => [
  { category: 'blutbild', title: 'Blutbild', source: 'Labor (simuliert)', values: [{ label: 'Hämoglobin', value: hb, unit: 'g/dl', reference: ref }, { label: 'Thrombozyten', value: '245', unit: '/nl', reference: '150–400' }, { label: 'Leukozyten', value: '7,2', unit: '/nl', reference: '4,0–10,0' }] },
  { category: 'gerinnung', title: 'Gerinnung', source: 'Labor (simuliert)', values: [{ label: 'Quick', value: '96', unit: '%', reference: '70–120' }, { label: 'aPTT', value: '28', unit: 's', reference: '25–35' }] },
];
const text = (category: FindingCategory, title: string, t: string): Omit<Finding, 'id' | 'receivedAt' | 'review'> => ({ category, title, text: t, values: [], source: category === 'bildgebung' ? 'Radiologie (simuliert)' : 'Funktionsdiagnostik (simuliert)' });

interface Spec {
  id: string; caseNo: string; scenario?: 'A' | 'B' | 'C'; patient: Patient; procedure: string; indication: string; site: string; siteMarking: string; urgency: Urgency; asa: string; room: string; start: number; durationMin: number;
  specialty?: string; surgeon?: string; anaesthetist?: string; nurse?: string; airway?: string; aspiration?: string; anaesthesiaType?: string; fasting?: string; screening?: string; bloodProducts?: string; required?: FindingCategory[]; implants?: Implant[]; specimens?: Specimen[]; conflict?: string;
  script?: SurgicalCase['demo']['script']; orders?: PostopOrder[]; destination?: SurgicalCase['demo']['destination']; newFinding?: SurgicalCase['demo']['newFinding'];
}
export function makeCase(s: Spec): SurgicalCase {
  const res = (key: Resource['key'], label: string, detail: string, conflict?: string): Resource => ({ key, label, detail: conflict ?? detail, status: conflict ? 'konflikt' : 'offen', source: 'OP-Ressourcenplanung (simuliert)' });
  return {
    id: s.id, caseNo: s.caseNo, scenario: s.scenario, patient: s.patient, procedure: s.procedure, indication: s.indication, site: s.site, siteMarking: s.siteMarking,
    specialty: s.specialty ?? 'Viszeralchirurgie', urgency: s.urgency, asa: s.asa, room: s.room, start: s.start, durationMin: s.durationMin, ward: s.patient.ward,
    team: { surgeon: s.surgeon ?? 'Dr. Miriam Albrecht', anaesthetist: s.anaesthetist ?? 'Dr. Jonas Seidel', nurse: s.nurse ?? 'Daria Kowalski' },
    airway: s.airway ?? 'Mallampati II, Mundöffnung unauffällig', aspiration: s.aspiration ?? 'Kein erhöhtes Risiko dokumentiert', anaesthesiaType: s.anaesthesiaType ?? 'Allgemeinanästhesie mit Intubation',
    fasting: s.fasting ?? 'Feste Nahrung zuletzt gestern 20:00, klare Flüssigkeit zuletzt heute 05:30', screening: s.screening ?? 'MRSA-Screening negativ', bloodProducts: s.bloodProducts ?? 'Keine Bereitstellung vorgesehen',
    scheduling: 'angemeldet', phase: 1,
    resources: [res('personal', 'Personal', 'OP-Team, Anästhesie und OP-Pflege eingeteilt'), res('saal', 'OP-Saal', s.room), res('geraete', 'Geräte und Instrumente', 'Siebe und Geräte gemäß Eingriff', s.conflict), res('bett', 'Postoperative Bettkapazität', s.destination === 'its_imc' ? 'IMC-Bett 4 reserviert' : 'Platz im Aufwachraum und Bett auf Station reserviert')],
    refusals: [], consents: { chirurgisch: { status: 'offen' }, anaesthesiologisch: { status: 'offen' } },
    requiredFindings: s.required ?? ['blutbild', 'gerinnung'], findings: [], requests: [], clearances: [], checklists: {}, deviations: [], gates: [], followUps: [], events: [],
    planned: { implants: s.implants ?? [], specimens: s.specimens ?? [] }, implants: [], specimens: [],
    reports: { op: { status: 'ausstehend', text: '', amendments: [] }, anaesthesie: { status: 'ausstehend', text: '', amendments: [] } }, audit: [],
    demo: { newFinding: s.newFinding ?? { category: 'elektrolyte', title: 'Elektrolyte und Nierenwerte', source: 'Labor (simuliert)', values: [{ label: 'Kalium', value: '3,2', unit: 'mmol/l', previous: '4,0', reference: '3,5–5,1', abnormal: true }] }, script: s.script ?? [
      { offset: 6, role: 'anaesthesie', category: 'monitoring', title: 'Vitalwerte automatisch übernommen', note: 'HF 68/min, RR 118/64 mmHg, SpO₂ 98 %', device: true },
      { offset: 25, role: 'chirurgie', category: 'chirurgie', title: 'Präparation abgeschlossen' }, { offset: 40, role: 'op_pflege', category: 'pflege', title: 'Zwischenzählung vollständig' }], orders: s.orders ?? ORDERS, destination: s.destination ?? 'aufwachraum' },
  };
}

/** Presets for „Eingriff anmelden“. */
export const PRESETS = [
  { procedure: 'Laparoskopische Cholezystektomie', indication: 'Symptomatische Cholezystolithiasis', site: 'Abdomen', siteMarking: 'Seitenmarkierung nicht erforderlich', durationMin: 75, specimens: [{ label: 'Gallenblase', destination: 'Pathologie' }] },
  { procedure: 'Leistenhernienreparation (TAPP) rechts', indication: 'Symptomatische Leistenhernie rechts', site: 'Leiste rechts', siteMarking: 'Rechts, durch Chirurgie markiert', durationMin: 70, implants: [{ name: 'Kunststoffnetz 10 × 15 cm', lot: 'NT-55210', udi: '(01)04099999000024' }] },
  { procedure: 'Laparoskopische Appendektomie', indication: 'Akute Appendizitis', site: 'Abdomen', siteMarking: 'Seitenmarkierung nicht erforderlich', durationMin: 50, specimens: [{ label: 'Appendix', destination: 'Pathologie' }] },
];

export interface Seed { cases: SurgicalCase[]; patients: Patient[]; notices: Notice[]; config: Config; now: number; day: number }
export function createSeed(realNow: number): Seed {
  const day = startOfDay(realNow), at = (h: number, m: number, o = 0) => clock(day, h, m, o), config = defaultConfig(), now = at(7, 5);
  const act = <K extends Command>(c: SurgicalCase, who: string, t: number, k: K, p: Payloads[K]): SurgicalCase => { const r = run(c, k, p, { person: person(who), now: t, config, origin: 'seed' }); if (!r.ok) throw new Error(`Seed ${c.id} ${k}: ${r.reasons.join(' | ')}`); return r.case; };

  /** Planning and consent on the previous day, findings imported and reviewed. */
  const prepare = (c: SurgicalCase, findings: Omit<Finding, 'id' | 'receivedAt' | 'review'>[], t: number) => {
    c = playUntil(c, t, config, PEOPLE, (x) => x.phase === 2, { origin: 'seed', clock: () => t }).case;
    for (const f of findings) c = act(c, 'anae', t + 20 * MIN, 'receiveFinding', { finding: f });
    c = act(c, 'chir', t + 60 * MIN, 'giveConsent', { kind: 'chirurgisch', note: 'Aufklärungsbogen liegt vor' });
    c = act(c, 'anae', t + 95 * MIN, 'giveConsent', { kind: 'anaesthesiologisch', note: 'Aufklärungsbogen liegt vor' });
    for (const f of c.findings) c = act(c, 'anae', t + 100 * MIN, 'reviewFinding', { findingId: f.id, assessment: 'Für den geplanten Eingriff unauffällig' });
    return c;
  };
  const ready = (c: SurgicalCase, base: number) => playUntil(c, base, config, PEOPLE, (x) => clearanceValid(x, 'anaesthesie') && clearanceValid(x, 'station') && clearanceValid(x, 'pflege'), {
    origin: 'seed', clock: (s) => (s.role === 'stationspflege' ? base + (s.cmd === 'clearance' ? 8 : 4) * MIN : s.role === 'stationsarzt' ? base + (s.cmd === 'clearance' ? 20 : 15) * MIN : base + 28 * MIN),
  }).case;

  // Scenario A
  const a = ready(prepare(makeCase({ id: 'a', caseNo: 'PF-2041', scenario: 'A', patient: PATIENTS[0], procedure: 'Laparoskopische Cholezystektomie', indication: 'Symptomatische Cholezystolithiasis', site: 'Abdomen', siteMarking: 'Seitenmarkierung nicht erforderlich', urgency: 'elektiv', asa: 'II', room: 'OP 01', surgeon: 'Dr. Lukas Ritter', anaesthetist: 'Dr. Aylin Demir', nurse: 'Jan Petersen', start: at(8, 0), durationMin: 75, specimens: [{ label: 'Gallenblase', destination: 'Pathologie' }] }), [...labs('13,6', '12,0–15,5'), text('bildgebung', 'Sonografie Abdomen', 'Cholezystolithiasis, keine Cholestase.')], at(13, 0, -1)), at(6, 12));

  // Scenario B, main demonstration
  const b = ready(prepare(makeCase({
    id: 'b', caseNo: 'PF-2042', scenario: 'B', patient: PATIENTS[1], procedure: 'Laparoskopische Sigmaresektion', indication: 'Chronisch-rezidivierende Sigmadivertikulitis', site: 'Abdomen, linkes Kolon', siteMarking: 'Seitenmarkierung nicht erforderlich', urgency: 'elektiv', asa: 'III', room: 'OP 03', start: at(8, 30), durationMin: 150,
    airway: 'Mallampati III, Mundöffnung 4 cm, Maskenbeatmung voraussichtlich möglich', bloodProducts: 'Blutgruppenbestimmung nicht angefordert', required: ['blutbild', 'gerinnung', 'ekg'],
    implants: [{ name: 'Zirkularstapler 29 mm', lot: 'ZS-48213', udi: '(01)04099999000017' }], specimens: [{ label: 'Sigmaresektat', destination: 'Pathologie' }],
    newFinding: { category: 'blutbild', title: 'Blutbild vom OP-Tag', source: 'Labor (simuliert)', values: [{ label: 'Hämoglobin', value: '9,8', unit: 'g/dl', previous: '11,4', reference: '13,5–17,5', abnormal: true }, { label: 'Thrombozyten', value: '241', unit: '/nl', previous: '245', reference: '150–400' }] },
    script: [
      { offset: 5, role: 'anaesthesie', category: 'monitoring', title: 'Vitalwerte automatisch übernommen', note: 'HF 66/min, RR 121/68 mmHg, SpO₂ 98 %', device: true },
      { offset: 12, role: 'chirurgie', category: 'chirurgie', title: 'Trokare platziert, Exploration unauffällig' },
      { offset: 35, role: 'anaesthesie', category: 'ereignis', title: 'Vorübergehende Hypotonie', note: 'RR 82/45 mmHg nach Lagerungsänderung, nach Volumengabe stabil' },
      { offset: 55, role: 'op_pflege', category: 'pflege', title: 'Zwischenzählung vollständig' },
      { offset: 78, role: 'chirurgie', category: 'chirurgie', title: 'Resektat entnommen' },
      { offset: 98, role: 'chirurgie', category: 'chirurgie', title: 'Anastomose angelegt, Dichtigkeitsprobe unauffällig' },
    ],
  }), [...labs('11,4', '13,5–17,5'), text('ekg', '12-Kanal-EKG', 'Sinusrhythmus, 64/min, keine neuen Endstreckenveränderungen.'), text('bildgebung', 'CT Abdomen', 'Verdickte Sigmawand mit Divertikeln, kein Abszess.')], at(13, 30, -1)), at(6, 20));

  // Scenario C, urgent case with documented refusal of transfusion
  let c = makeCase({
    id: 'c', caseNo: 'PF-2043', scenario: 'C', patient: PATIENTS[2], procedure: 'Explorative Laparotomie', indication: 'Mechanischer Dünndarmileus', site: 'Abdomen, median', siteMarking: 'Seitenmarkierung nicht erforderlich', urgency: 'dringlich', asa: 'IV', room: 'OP 05', surgeon: 'Dr. Henrik Voss', anaesthetist: 'Dr. Carla Mertens', nurse: 'Mira Schulz', start: at(8, 15), durationMin: 120,
    airway: 'Mallampati II, Zahnprothese oben', aspiration: 'Erhöhtes Risiko: Ileus, nicht nüchtern', fasting: 'Nicht nüchtern, rezidivierendes Erbrechen seit gestern Abend', screening: 'MRSA-Schnelltest ausstehend', bloodProducts: 'Keine Bereitstellung', required: ['blutbild', 'gerinnung', 'ekg', 'echokardiografie'], destination: 'its_imc',
    orders: [{ id: 'o1', kind: 'Überwachung', text: 'Kontinuierliche Überwachung auf IMC' }, { id: 'o2', kind: 'Medikation', text: 'Schmerztherapie gemäß Hausstandard' }, { id: 'o3', kind: 'Diagnostik', text: 'Blutgasanalyse und Laktat bei Aufnahme auf IMC' }, { id: 'o4', kind: 'Kontrolle', text: 'Antikoagulation: Wiederbeginn nach chirurgischer Rücksprache' }],
    script: [{ offset: 5, role: 'anaesthesie', category: 'monitoring', title: 'Vitalwerte automatisch übernommen', note: 'HF 92/min, RR 104/58 mmHg, SpO₂ 96 %', device: true }, { offset: 18, role: 'chirurgie', category: 'chirurgie', title: 'Bride dargestellt und gelöst', note: 'Dünndarm vital, keine Resektion erforderlich' }, { offset: 60, role: 'op_pflege', category: 'pflege', title: 'Zwischenzählung vollständig' }],
  });
  const tc = at(5, 40);
  c = playUntil(c, tc, config, PEOPLE, (x) => x.phase === 2, { origin: 'seed', clock: () => tc }).case;
  c = act(c, 'chir', tc + 2 * MIN, 'recordRefusal', { scope: 'massnahme', subject: 'Transfusion von Fremdblut', basis: 'Schriftliche Patientenverfügung, im Aufklärungsgespräch bestätigt' });
  for (const f of [...labs('12,1', '12,0–15,5'), text('ekg', '12-Kanal-EKG', 'Vorhofflimmern, 88/min.'), text('bildgebung', 'CT Abdomen', 'Dünndarmileus mit Kalibersprung, keine freie Luft.')]) c = act(c, 'anae', tc + 5 * MIN, 'receiveFinding', { finding: f });
  c = act(c, 'chir', tc + 15 * MIN, 'giveConsent', { kind: 'chirurgisch', note: 'Dringliche Aufklärung, Patientin einwilligungsfähig' });
  c = act(c, 'anae', tc + 25 * MIN, 'giveConsent', { kind: 'anaesthesiologisch', note: 'Aspirationsrisiko und Transfusionsablehnung besprochen' });
  for (const f of c.findings) c = act(c, 'anae', tc + 28 * MIN, 'reviewFinding', { findingId: f.id, assessment: 'Gesichtet, bei Anästhesieplanung berücksichtigt' });
  for (const item of ['identitaet', 'vorbereitung', 'wertsachen', 'transport']) c = act(c, 'pfl', tc + 40 * MIN, 'confirmItem', { list: 'pflege', item });
  c = act(c, 'pfl', tc + 41 * MIN, 'reportDiscrepancy', { list: 'pflege', item: 'nuechtern', note: 'Patientin nicht nüchtern, rezidivierendes Erbrechen' });
  for (const item of ['einwilligung', 'medikation', 'allergien']) c = act(c, 'stat', tc + 45 * MIN, 'confirmItem', { list: 'station', item });

  // Background cases
  const d = makeCase({ id: 'd', caseNo: 'PF-2044', patient: PATIENTS[3], procedure: 'Leistenhernienreparation (TAPP) rechts', indication: 'Symptomatische Leistenhernie rechts', site: 'Leiste rechts', siteMarking: 'Rechts, durch Chirurgie markiert', urgency: 'elektiv', asa: 'I', room: 'OP 01', surgeon: 'Dr. Lukas Ritter', anaesthetist: 'Dr. Aylin Demir', nurse: 'Jan Petersen', start: at(10, 0), durationMin: 70, implants: [{ name: 'Kunststoffnetz 10 × 15 cm', lot: 'NT-55210', udi: '(01)04099999000024' }], conflict: 'Laparoskopieturm OP 01 in Reparatur' });
  const night = PEOPLE.map((p) => ({ ...p, name: ({ chir: 'Dr. Eva Lorenz', anae: 'Dr. Tobias Frank', op: 'Nina Hartmann' } as Record<string, string>)[p.id] ?? p.name, function: ({ chir: 'Dienstärztin Chirurgie', anae: 'Dienstarzt Anästhesie' } as Record<string, string>)[p.id] ?? p.function }));
  const nightClock = (from: number) => ({ origin: 'seed' as const, clock: (s: { notBefore?: number }, n: number) => Math.min(now - 2 * MIN, Math.max(n + (s.notBefore ? 0 : 20_000), s.notBefore ?? from)) });
  const e = playUntil(makeCase({ id: 'e', caseNo: 'PF-2039', patient: PATIENTS[4], specialty: 'Unfallchirurgie', procedure: 'Osteosynthese proximaler Femur links', indication: 'Pertrochantäre Femurfraktur links', site: 'Hüfte links', siteMarking: 'Links, durch Chirurgie markiert', urgency: 'dringlich', asa: 'III', room: 'OP 02', surgeon: 'Dr. Eva Lorenz', anaesthetist: 'Dr. Tobias Frank', nurse: 'Nina Hartmann', start: at(6, 10), durationMin: 85, required: [], implants: [{ name: 'Proximaler Femurnagel 200 mm', lot: 'FN-30981', udi: '(01)04099999000031' }],
    script: [{ offset: 4, role: 'anaesthesie', category: 'monitoring', title: 'Vitalwerte automatisch übernommen', note: 'HF 74/min, RR 128/70 mmHg, SpO₂ 97 %', device: true }, { offset: 22, role: 'chirurgie', category: 'chirurgie', title: 'Reposition abgeschlossen' }, { offset: 38, role: 'chirurgie', category: 'chirurgie', title: 'Nagel eingebracht' }] }), at(3, 50), config, night, (x) => x.events.some((v) => v.title === 'Nagel eingebracht'), nightClock(at(3, 50))).case;
  const f = playUntil(makeCase({ id: 'f', caseNo: 'PF-2038', patient: PATIENTS[5], procedure: 'Laparoskopische Appendektomie', indication: 'Akute Appendizitis', site: 'Abdomen', siteMarking: 'Seitenmarkierung nicht erforderlich', urgency: 'dringlich', asa: 'I', room: 'OP 05', surgeon: 'Dr. Eva Lorenz', anaesthetist: 'Dr. Tobias Frank', nurse: 'Nina Hartmann', start: at(2, 20), durationMin: 50, required: [], specimens: [{ label: 'Appendix', destination: 'Pathologie' }] }), at(0, 30), config, night, (x) => x.reports.anaesthesie.status === 'finalisiert', nightClock(at(0, 30))).case;

  const cases = [f, e, a, c, b, d];
  const notices: Notice[] = [
    { id: 'n1', caseId: 'd', at: at(6, 55), roles: ['op_koordination', 'chirurgie'], readBy: [], level: 'warnung', phase: 1, text: 'Ressourcenkonflikt: Laparoskopieturm OP 01 in Reparatur.' },
    { id: 'n2', caseId: 'f', at: at(6, 30), roles: ['chirurgie'], readBy: [], level: 'warnung', phase: 6, text: 'OP-Bericht ausstehend, Aufgabe zugewiesen.' },
    { id: 'n3', caseId: 'c', at: at(6, 21), roles: ['anaesthesie', 'chirurgie', 'stationsarzt'], readBy: [], level: 'warnung', phase: 2, text: 'Pflegerische Vorbereitung: Patientin nicht nüchtern.' },
  ];
  return { cases, patients: PATIENTS, notices, config, now, day };
}
export { HOUR, MIN };
