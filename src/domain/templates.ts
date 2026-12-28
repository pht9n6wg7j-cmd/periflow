// Deterministic text templates. No AI, no external service: every line is assembled from documented data.
import { liveEvents } from './events';
import { DESTINATION, fmtDate, fmtTime, MODE, GATES, age } from './labels';
import { activeRefusals } from './rules';
import type { HandoverSection, ReportKind, SurgicalCase } from './types';

const orNone = (l: string[], none: string) => (l.length ? l : [none]);
const ev = (c: SurgicalCase, cats: string[]) => liveEvents(c).filter((e) => cats.includes(e.category)).map((e) => `${fmtTime(e.eventTime)} ${e.title}${e.note ? ` – ${e.note}` : ''}${e.flag ? ` [${e.flag}]` : ''}`);
const openPoints = (c: SurgicalCase) => [
  ...c.deviations.map((d) => `Begründete Abweichung: ${d.reason} (verantwortlich: ${d.responsible})`),
  ...c.gates.filter((g) => g.mode !== 'regulaer').map((g) => `${GATES[g.gate].label}: ${MODE[g.mode]}${g.missing.length ? `, ${g.missing.length} Punkt(e) nicht bestätigt` : ''}`),
  ...c.followUps.filter((f) => !f.resolution).map((f) => `Offen: ${f.title}`),
];

export function handoverSections(c: SurgicalCase): HandoverSection[] {
  return [
    { key: 'eingriff', title: 'Durchgeführter Eingriff und Anästhesie', lines: [c.performed?.procedure ?? `${c.procedure} (geplant, Dokumentation ausstehend)`, ...(c.performed?.deviationNote ? [`Abweichung vom geplanten Eingriff: ${c.performed.deviationNote}`] : []), `Anästhesieverfahren: ${c.anaesthesiaType}`, `Atemweg: ${c.emergence ? { extubiert: 'extubiert', beatmet: 'weiter beatmet', spontan: 'spontan atmend' }[c.emergence.status] : 'nicht dokumentiert'}${c.emergence?.note ? `, ${c.emergence.note}` : ''}`] },
    { key: 'risiken', title: 'Vorerkrankungen, Allergien und Risiken', lines: [`ASA ${c.asa}`, ...orNone(c.patient.history, 'Keine Vorerkrankungen dokumentiert'), ...orNone(c.patient.allergies.map((a) => `Allergie: ${a.substance} (${a.reaction})`), 'Keine Allergien dokumentiert'), `Atemweg präoperativ: ${c.airway}`, ...activeRefusals(c).map((r) => `Ablehnung: ${r.subject} (${r.basis})`)] },
    { key: 'medikamente', title: 'Dokumentierte Medikamente', lines: orNone(ev(c, ['medikament']), 'Keine Medikamentengabe dokumentiert') },
    { key: 'verlauf', title: 'Intraoperative Ereignisse und Komplikationen', lines: [...orNone(ev(c, ['ereignis']), 'Keine besonderen Ereignisse dokumentiert'), ...orNone(ev(c, ['komplikation']).map((x) => `Komplikation: ${x}`), 'Keine Komplikationen dokumentiert'), ...openPoints(c)] },
    { key: 'anordnungen', title: 'Postoperative Anordnungen', lines: orNone((c.performed?.orders ?? []).map((o) => `${o.kind}: ${o.text}`), 'Anordnungen ausstehend, bitte mit Chirurgie klären') },
  ];
}

export function reportText(c: SurgicalCase, kind: ReportKind, now: number): string {
  const head = `Patient:in: ${c.patient.name}, geb. ${fmtDate(new Date(`${c.patient.birthDate}T12:00`).getTime())} (${age(c.patient.birthDate, now)} Jahre)\nFallnummer: ${c.caseNo}\nDatum: ${fmtDate(c.start)}\n`;
  const block = (t: string, l: string[], none: string) => `\n${t}\n${orNone(l, none).map((x) => `– ${x}`).join('\n')}\n`;
  if (kind === 'op') return `OP-BERICHT\n\n${head}Operation durch: ${c.team.surgeon}\n`
    + block('Diagnose und Indikation', [c.indication], '')
    + block('Durchgeführter Eingriff', [c.performed?.procedure ?? c.procedure, ...(c.performed?.deviationNote ? [`Abweichung vom geplanten Eingriff: ${c.performed.deviationNote}`] : [])], '')
    + block('Operationsverlauf', ev(c, ['chirurgie', 'zeitpunkt']), 'Keine Einträge dokumentiert')
    + block('Implantate', c.implants.map((i) => `${i.name}, LOT ${i.lot}, UDI ${i.udi}`), 'Keine Implantate dokumentiert')
    + block('Präparate', c.specimens.map((s) => `${s.label}, Versand an ${s.destination}`), 'Keine Präparate dokumentiert')
    + block('Besondere Ereignisse und Komplikationen', ev(c, ['ereignis', 'komplikation']), 'Keine dokumentiert')
    + block('Postoperatives Vorgehen', [...(c.performed?.orders ?? []).map((o) => `${o.kind}: ${o.text}`), ...(c.performed ? [`Geplantes Verlegungsziel: ${DESTINATION[c.performed.destination]}`] : [])], 'Keine Anordnungen dokumentiert')
    + (openPoints(c).length ? block('Abweichungen im Ablauf', openPoints(c), '') : '');
  return `ANÄSTHESIEPROTOKOLL\n\n${head}Anästhesie durch: ${c.team.anaesthetist}\n`
    + block('Präoperative Einschätzung', [`ASA ${c.asa}`, `Atemweg: ${c.airway}`, `Aspirationsrisiko: ${c.aspiration}`, ...c.patient.allergies.map((a) => `Allergie: ${a.substance} (${a.reaction})`)], '')
    + block('Verfahren', [c.anaesthesiaType], '')
    + block('Verlauf', ev(c, ['monitoring', 'anaesthesie', 'zeitpunkt']), 'Keine Einträge dokumentiert')
    + block('Medikamente', ev(c, ['medikament']), 'Keine Medikamentengabe dokumentiert')
    + block('Besondere Ereignisse und Komplikationen', ev(c, ['ereignis', 'komplikation']), 'Keine dokumentiert')
    + block('Ausleitung und Verlegung', [c.emergence ? { extubiert: 'Extubiert im Saal', beatmet: 'Weiter beatmet verlegt', spontan: 'Durchgehend spontan atmend' }[c.emergence.status] + (c.emergence.note ? `, ${c.emergence.note}` : '') : 'Nicht dokumentiert', ...(c.handover ? [`Verlegt nach: ${DESTINATION[c.handover.destination]}`] : [])], '')
    + (openPoints(c).length ? block('Abweichungen im Ablauf', openPoints(c), '') : '');
}
