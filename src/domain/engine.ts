// Single entry point for every change. The UI, the checkpoint navigation and the tests all use run().
import { CHECKLISTS, checklistPhase, checklistRole, entryOf, getRun, itemDef, runComplete } from './checklists';
import { hasEvent, liveEvents } from './events';
import { CLEARANCE, DESTINATION, FINDING, fmtDate, fmtTime, GATES, MODE, ROLE, URGENCY } from './labels';
import { activeRefusals, clearanceValid, closureMissing, deviationFor, gateMissing, gateRecord, getReadiness, hardStops, incisionDone, lastClearance, missingFindings, openRequests, READINESS, satisfied, unreviewed } from './rules';
import { handoverSections, reportText } from './templates';
import type { ChecklistKey, ClearanceKind, Config, ConsentKind, Destination, EventCategory, Finding, FindingCategory, FollowUp, Gate, GateMode, Implant, Missing, Notice, Person, PostopOrder, ReadinessKey, ReportKind, Role, Sig, Specimen, SurgicalCase, Urgency } from './types';

export interface Ctx { person: Person; now: number; config: Config; origin: Sig['origin'] }
type Notify = Pick<Notice, 'roles' | 'text' | 'level'>;
interface Outcome { detail?: string; notify?: Notify[]; source?: string }

export interface Payloads {
  confirmResource: { key: string }; resolveConflict: { key: string; resolution: string };
  postpone: { start: number; reason: string }; cancel: { reason: string }; reprioritize: { urgency: Urgency; reason: string };
  giveConsent: { kind: ConsentKind; note?: string }; withdrawConsent: { kind: ConsentKind; reason: string };
  reviewFinding: { findingId: string; assessment: string };
  requestDiagnostics: { tests: FindingCategory[]; reason: string };
  arrangeDiagnostics: { requestId: string };
  receiveFinding: { finding: Omit<Finding, 'id' | 'receivedAt' | 'review'>; last?: boolean };
  confirmItem: { list: ChecklistKey; item: string; na?: boolean }; resetItem: { list: ChecklistKey; item: string };
  reportDiscrepancy: { list: ChecklistKey; item: string; note: string }; resolveDiscrepancy: { list: ChecklistKey; item: string; resolution: string };
  clearance: { kind: ClearanceKind; granted: boolean; note?: string };
  deviation: { key: ReadinessKey; reason: string; risk: string; measures: string; responsible: string };
  activateEmergency: { reason: string };
  recordRefusal: { scope: 'eingriff' | 'massnahme'; subject: string; basis: string }; liftRefusal: { id: string; basis: string; note: string };
  gate: { gate: Gate; retro?: { performedAt: number; reason: string } };
  acceptArrival: object;
  addEvent: { key?: string; category: EventCategory; title: string; note?: string; eventTime: number; device?: boolean };
  correctEvent: { id: string; title: string; note?: string; eventTime: number; reason: string };
  recordImplant: { implant: Implant }; recordSpecimen: { specimen: Specimen };
  documentProcedure: { procedure: string; deviationNote?: string; orders: PostopOrder[]; destination: Destination };
  emergence: { status: 'extubiert' | 'beatmet' | 'spontan'; note?: string };
  prepareHandover: { destination: Destination; reason?: string; note?: string };
  reviewSection: { key: string }; acceptHandover: object;
  draftReport: { kind: ReportKind }; saveReport: { kind: ReportKind; text: string }; finalizeReport: { kind: ReportKind }; amendReport: { kind: ReportKind; text: string };
  resolveFollowUp: { id: string; outcome: 'durchgefuehrt' | 'nicht_durchgefuehrt'; performedAt?: number; note: string };
  closeCase: object;
}
export type Command = keyof Payloads;
interface Def<P> { label: string | ((p: P) => string); minutes: number; guard: (c: SurgicalCase, p: P, x: Ctx) => string[]; apply: (c: SurgicalCase, p: P, x: Ctx) => Outcome | void }

const sig = (x: Ctx): Sig => ({ personId: x.person.id, name: x.person.name, role: x.person.role, function: x.person.function, at: x.now, origin: x.origin });
/** Many open items of one checklist become a single line; reported discrepancies are always named. */
const summarize = (missing: Missing[]): string[] => {
  const list = (m: Missing) => (m.key.includes('.') && m.key.split('.')[0] in CHECKLISTS && !m.label.includes('Abweichung gemeldet') ? (m.key.split('.')[0] as ChecklistKey) : null);
  const n = (k: ChecklistKey) => missing.filter((m) => list(m) === k).length;
  return [...new Set(missing.map((m) => { const k = list(m); return k && n(k) > 2 ? `${CHECKLISTS[k].title}: ${n(k)} Punkte noch nicht bestätigt (${ROLE[m.role]})` : `${m.label} (${ROLE[m.role]})`; }))];
};
const nid = (prefix: string, list: unknown[]) => `${prefix}${list.length + 1}`;
const filled = (s: string | undefined, label: string) => (s?.trim() ? [] : [`${label} ist erforderlich.`]);
const role = (x: Ctx, ...roles: Role[]) => (roles.includes(x.person.role) ? [] : [`Zuständig: ${roles.map((r) => ROLE[r]).join(' oder ')}. Aktuelle Rolle: ${ROLE[x.person.role]}.`]);
const physician = (x: Ctx) => (x.person.physician ? [] : ['Diese Entscheidung ist ärztlichem Personal vorbehalten.']);
const DOCTORS: Role[] = ['chirurgie', 'anaesthesie', 'stationsarzt'];
const notFuture = (t: number, x: Ctx) => (Number.isFinite(t) ? (t > x.now ? [`Der Ereigniszeitpunkt liegt in der Zukunft (Demozeit ${fmtTime(x.now)}).`] : []) : ['Bitte eine gültige Uhrzeit im Format HH:MM angeben.']);
const preIncision = (c: SurgicalCase) => (incisionDone(c) ? ['Der Schnitt ist bereits erfolgt. Eine prospektive Freigabe ist nicht mehr möglich.'] : []);
const followUp = (c: SurgicalCase, f: Omit<FollowUp, 'id' | 'createdAt'>, x: Ctx) => { if (!c.followUps.some((y) => y.title === f.title && !y.resolution)) c.followUps.push({ ...f, id: nid('n', c.followUps), createdAt: x.now }); };
const run_ = (c: SurgicalCase, k: ChecklistKey, x: Ctx) => (c.checklists[k] ??= getRun(c, k, x.config));
const STATION_ITEM: Record<FindingCategory, string> = { blutbild: 'labor', gerinnung: 'labor', elektrolyte: 'labor', blutgruppe: 'blut', bildgebung: 'bildgebung', ekg: 'bildgebung', echokardiografie: 'bildgebung' };

const listGuard = (c: SurgicalCase, k: ChecklistKey, x: Ctx): string[] => {
  const out: string[] = [];
  if (k === 'timeout') out.push(...role(x, 'op_pflege', 'chirurgie', 'anaesthesie')); else out.push(...role(x, checklistRole(k, x.config)));
  if (c.phase > checklistPhase[k]) out.push('Diese Checkliste ist abgeschlossen. Offene Punkte bleiben als „Nicht bestätigt“ sichtbar.');
  if (c.phase < checklistPhase[k]) out.push('Diese Phase ist noch nicht erreicht.');
  if (k === 'timeout' && (gateRecord(c, 'timeout') || incisionDone(c))) out.push(incisionDone(c) && !gateRecord(c, 'timeout') ? 'Der Schnitt ist bereits erfolgt. Bitte über die Nachdokumentation erfassen.' : 'Das Time-out wurde bereits abgeschlossen.');
  if (k === 'abschluss' && gateRecord(c, 'signout')) out.push('Das Sign-out wurde bereits abgeschlossen.');
  if ((k === 'station' || k === 'pflege') && clearanceValid(c, k)) out.push('Die Freigabe wurde bereits erteilt.');
  if ((k === 'signin1' || k === 'signin2') && !c.arrival) out.push('Zuerst die Übernahme im OP bestätigen.');
  return out;
};

export const COMMANDS: { [K in Command]: Def<Payloads[K]> } = {
  // ---------- Phase 1 ----------
  confirmResource: {
    label: 'Ressource bestätigt', minutes: 1,
    guard: (c, p, x) => [...role(x, 'op_koordination'), ...(c.phase > 2 ? ['Patient:in ist bereits im OP-Bereich.'] : []), ...(c.resources.find((r) => r.key === p.key)?.status === 'konflikt' ? ['Der Konflikt muss zuerst gelöst werden.'] : [])],
    apply: (c, p, x) => { const r = c.resources.find((y) => y.key === p.key)!; r.status = 'verfuegbar'; r.sig = sig(x); return { detail: `${r.label}: ${r.detail}` }; },
  },
  resolveConflict: {
    label: 'Ressourcenkonflikt gelöst', minutes: 3,
    guard: (_c, p, x) => [...role(x, 'op_koordination'), ...filled(p.resolution, 'Die Lösung')],
    apply: (c, p, x) => { const r = c.resources.find((y) => y.key === p.key)!; const old = r.detail; r.status = 'verfuegbar'; r.detail = p.resolution; r.sig = sig(x); return { detail: `${r.label}: ${old} → ${p.resolution}`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_pflege'], level: 'info', text: `Ressourcenkonflikt gelöst: ${p.resolution}` }] }; },
  },
  postpone: {
    label: 'Eingriff verschoben', minutes: 2,
    guard: (c, p, x) => [...role(x, 'op_koordination'), ...(c.phase > 3 ? ['Die Anästhesie hat bereits begonnen.'] : []), ...(Number.isFinite(p.start) ? (p.start <= x.now ? ['Der neue Termin muss in der Zukunft liegen.'] : []) : ['Bitte Datum und Uhrzeit angeben.']), ...filled(p.reason, 'Eine Begründung')],
    apply: (c, p, x) => {
      const old = c.start; c.start = p.start; c.schedulingNote = p.reason; if (c.phase > 1) c.scheduling = 'verschoben';
      if (c.phase === 3) { c.phase = 2; c.arrival = undefined; c.gates = c.gates.filter((g) => g.gate !== 'freigabe_op'); delete c.checklists.signin1; delete c.checklists.signin2; }
      // Time-sensitive verification expires with the old slot.
      for (const r of c.resources) if (r.key !== 'bett' && r.status === 'verfuegbar') r.status = 'offen';
      const l = lastClearance(c, 'pflege'); if (l && !l.superseded) l.superseded = { at: x.now, reason: 'Terminverschiebung' };
      delete c.checklists.pflege?.entries.nuechtern;
      return { detail: `${fmtDate(old)} ${fmtTime(old)} → ${fmtDate(p.start)} ${fmtTime(p.start)} · ${p.reason}`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'stationsarzt', 'stationspflege', 'op_pflege'], level: 'warnung', text: `Eingriff verschoben auf ${fmtDate(p.start)}, ${fmtTime(p.start)} Uhr. Nüchternheit und Ressourcen erneut prüfen.` }] };
    },
  },
  cancel: {
    label: 'Eingriff abgesagt', minutes: 2,
    guard: (c, p, x) => [...role(x, 'op_koordination'), ...(incisionDone(c) ? ['Der Eingriff hat bereits begonnen.'] : []), ...filled(p.reason, 'Eine Begründung')],
    apply: (c, p) => { c.scheduling = 'abgesagt'; c.schedulingNote = p.reason; return { detail: p.reason, notify: [{ roles: ['chirurgie', 'anaesthesie', 'stationsarzt', 'stationspflege', 'op_pflege'], level: 'warnung', text: `Eingriff abgesagt: ${p.reason}` }] }; },
  },
  reprioritize: {
    label: 'Dringlichkeit geändert', minutes: 1,
    guard: (c, p, x) => [...role(x, 'op_koordination', 'chirurgie'), ...(p.urgency === c.urgency ? ['Diese Dringlichkeit ist bereits gesetzt.'] : []), ...(incisionDone(c) ? ['Der Eingriff hat bereits begonnen.'] : []), ...filled(p.reason, 'Eine Begründung')],
    apply: (c, p) => { const o = c.urgency; c.urgency = p.urgency; return { detail: `${URGENCY[o]} → ${URGENCY[p.urgency]} · ${p.reason}`, notify: [{ roles: ['anaesthesie', 'op_koordination', 'stationsarzt', 'stationspflege'], level: 'warnung', text: `Dringlichkeit geändert: ${URGENCY[p.urgency]}` }] }; },
  },
  // ---------- Phase 2 ----------
  giveConsent: {
    label: (p) => `Einwilligung dokumentiert (${p.kind})`, minutes: 5,
    guard: (c, p, x) => [...role(x, p.kind === 'chirurgisch' ? 'chirurgie' : 'anaesthesie'), ...physician(x), ...preIncision(c), ...(c.consents[p.kind].status === 'erteilt' ? ['Die Einwilligung ist bereits dokumentiert.'] : [])],
    apply: (c, p, x) => { c.consents[p.kind] = { status: 'erteilt', sig: sig(x), note: p.note }; return { detail: p.note }; },
  },
  withdrawConsent: {
    label: (p) => `Widerruf der Einwilligung dokumentiert (${p.kind})`, minutes: 1,
    guard: (c, p, x) => [...role(x, 'chirurgie', 'anaesthesie', 'stationsarzt', 'stationspflege', 'op_pflege'), ...preIncision(c), ...(c.consents[p.kind].status === 'erteilt' ? [] : ['Es liegt keine erteilte Einwilligung vor.']), ...filled(p.reason, 'Die Äußerung der Patientin / des Patienten')],
    apply: (c, p, x) => { c.consents[p.kind] = { status: 'widerrufen', sig: sig(x), note: p.reason }; return { detail: p.reason, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_koordination', 'stationsarzt', 'stationspflege', 'op_pflege'], level: 'kritisch', text: `Einwilligung widerrufen (${p.kind}). Der Eingriff ist gestoppt.` }] }; },
  },
  reviewFinding: {
    label: 'Befund geprüft', minutes: 2,
    guard: (c, p, x) => { const f = c.findings.find((y) => y.id === p.findingId); return [...role(x, ...DOCTORS), ...physician(x), ...(!f ? ['Befund nicht gefunden.'] : f.review ? ['Der Befund wurde bereits geprüft.'] : []), ...filled(p.assessment, 'Eine Bewertung')]; },
    apply: (c, p, x) => { const f = c.findings.find((y) => y.id === p.findingId)!; f.review = { ...sig(x), assessment: p.assessment }; return { detail: `${f.title}: ${p.assessment}` }; },
  },
  requestDiagnostics: {
    label: 'Diagnostik angefordert', minutes: 1,
    guard: (c, p, x) => [...role(x, 'anaesthesie', 'stationsarzt'), ...physician(x), ...preIncision(c), ...(p.tests.length ? [] : ['Mindestens eine Untersuchung auswählen.']), ...filled(p.reason, 'Eine Begründung')],
    apply: (c, p, x) => { c.requests.push({ id: nid('a', c.requests), tests: p.tests, reason: p.reason, requested: sig(x) }); const t = p.tests.map((k) => FINDING[k]).join(', '); return { detail: `${t} · ${p.reason}`, notify: [{ roles: ['chirurgie'], level: 'warnung', text: `Diagnostik veranlassen: ${t}` }, { roles: ['op_koordination', 'stationsarzt'], level: 'info', text: 'Zusätzliche Diagnostik angefordert, OP-Beginn möglicherweise gefährdet.' }] }; },
  },
  arrangeDiagnostics: {
    label: 'Diagnostik veranlasst', minutes: 3,
    guard: (c, p, x) => [...role(x, 'chirurgie', 'stationsarzt'), ...physician(x), ...(c.requests.find((r) => r.id === p.requestId)?.arranged ? ['Bereits veranlasst.'] : [])],
    apply: (c, p, x) => { const r = c.requests.find((y) => y.id === p.requestId)!; r.arranged = sig(x); return { detail: r.tests.map((k) => FINDING[k]).join(', '), notify: [{ roles: ['anaesthesie'], level: 'info', text: 'Angeforderte Diagnostik wurde veranlasst.' }] }; },
  },
  receiveFinding: {
    label: 'Befund eingegangen', minutes: 0, guard: () => [],
    apply: (c, p, x) => {
      const f: Finding = { ...p.finding, id: nid('f', c.findings), receivedAt: x.now, review: null }; c.findings.push(f);
      const req = c.requests.find((r) => r.id === f.requestId); if (req && p.last) req.resultAt = x.now;
      const notify: Notify[] = [{ roles: ['anaesthesie'], level: 'warnung', text: `Neuer Befund zur Prüfung: ${f.title}` }];
      if (x.config.monitored.includes(f.category) && !incisionDone(c)) {
        const hit = (['station', 'anaesthesie'] as const).filter((k) => clearanceValid(c, k));
        for (const k of hit) lastClearance(c, k)!.superseded = { at: x.now, reason: `neuen Befund „${f.title}“` };
        if (c.phase <= 2) { const e = c.checklists.station?.entries; if (e) delete e[STATION_ITEM[f.category]]; }
        if (hit.length) notify.push({ roles: ['chirurgie', 'op_koordination', 'stationsarzt', 'stationspflege', 'op_pflege'], level: 'warnung', text: `Freigabe erneut zu prüfen: neuer Befund „${f.title}“ nach Freigabe.` });
      }
      return { detail: `${f.title}: ${f.values.map((v) => `${v.label} ${v.value}${v.unit ? ` ${v.unit}` : ''}`).join(', ') || f.text}`, source: f.source, notify };
    },
  },
  clearance: {
    label: (p) => `${CLEARANCE[p.kind]} ${p.granted ? 'erteilt' : 'nicht erteilt'}`, minutes: 2,
    guard: (c, p, x) => {
      const out = [...role(x, ({ station: 'stationsarzt', pflege: 'stationspflege', anaesthesie: 'anaesthesie' } as const)[p.kind]), ...(p.kind === 'pflege' ? [] : physician(x))];
      if (p.kind !== 'anaesthesie' && c.phase !== 2) out.push('Diese Freigabe gehört zur präoperativen Vorbereitung.');
      if (p.kind === 'anaesthesie' && c.phase < 2) out.push('Diese Phase ist noch nicht erreicht.');
      out.push(...preIncision(c));
      if (!p.granted) return [...out, ...filled(p.note, 'Eine Begründung')];
      if (clearanceValid(c, p.kind)) return [...out, 'Die Freigabe ist bereits gültig.'];
      out.push(...hardStops(c));
      if (p.kind !== 'anaesthesie') { if (!runComplete(getRun(c, p.kind, x.config))) out.push(`${CHECKLISTS[p.kind].title}: noch nicht alle Punkte bestätigt.`); }
      if (p.kind !== 'pflege') {
        const items = getReadiness(c, x.config); const st = (k: ReadinessKey) => items.find((i) => i.key === k)!;
        const need: ReadinessKey[] = p.kind === 'anaesthesie' ? ['chir_einw', 'anae_einw'] : ['chir_einw'];
        for (const k of need) if (!satisfied(st(k).status)) out.push(`${READINESS[k].label} fehlt.`);
        const un = unreviewed(c); if (un.length) out.push(`Neuer Befund ist noch nicht geprüft: ${un.map((f) => f.title).join(', ')}.`);
        if (!deviationFor(c, 'befunde')) {
          if (openRequests(c).length) out.push('Angeforderte Diagnostik steht noch aus.');
          else if (missingFindings(c).length) out.push(`Erforderlicher Befund fehlt: ${missingFindings(c).map((m) => FINDING[m]).join(', ')}.`);
        }
      }
      return out;
    },
    apply: (c, p, x) => {
      const again = !!lastClearance(c, p.kind);
      c.clearances.push({ id: nid('c', c.clearances), kind: p.kind, granted: p.granted, sig: sig(x), note: p.note, basedOn: c.findings.map((f) => f.id) });
      const all: Role[] = ['chirurgie', 'op_koordination', 'stationspflege', 'stationsarzt', 'anaesthesie'];
      const roles = all.filter((r) => r !== x.person.role);
      return { detail: [again ? 'Erneute Prüfung' : '', p.note].filter(Boolean).join(' · '), notify: p.granted ? (again ? [{ roles, level: 'info', text: `${CLEARANCE[p.kind]} nach erneuter Prüfung bestätigt.` }] : []) : [{ roles, level: 'kritisch', text: `${CLEARANCE[p.kind]} nicht erteilt: ${p.note}` }] };
    },
  },
  deviation: {
    label: 'Begründete Abweichung dokumentiert', minutes: 3,
    guard: (c, p, x) => {
      const out = [...role(x, ...DOCTORS), ...physician(x)];
      if (c.phase !== 2) out.push('Abweichungen von der OP-Bereitschaft sind nur in der präoperativen Vorbereitung vorgesehen.');
      if (c.urgency === 'elektiv') out.push('Bei elektiven Eingriffen nicht vorgesehen. Bitte die Voraussetzung klären, den Eingriff verschieben oder die Dringlichkeit begründet ändern.');
      const st = getReadiness(c, x.config).find((i) => i.key === p.key)?.status;
      if (st === 'erfuellt') out.push('Die Voraussetzung ist bereits erfüllt.');
      if (st === 'blockiert' && p.key !== 'ressourcen') out.push('Widerruf, Ablehnung oder verweigerte Freigabe können nicht durch eine Abweichung ersetzt werden.');
      if (p.key === 'befunde' && unreviewed(c).length) out.push('Vorliegende Befunde müssen zuerst geprüft werden.');
      if (p.key === 'pflege' && entryOf(getRun(c, 'pflege', x.config), 'identitaet').status !== 'bestaetigt') out.push('Von der Identitätsprüfung kann nicht abgewichen werden.');
      return [...out, ...hardStops(c), ...filled(p.reason, 'Eine Begründung'), ...filled(p.risk, 'Eine Risikobewertung'), ...filled(p.measures, 'Angaben zu Maßnahmen'), ...filled(p.responsible, 'Eine verantwortliche Person')];
    },
    apply: (c, p, x) => {
      const gap = getReadiness(c, x.config).find((i) => i.key === p.key)!;
      c.deviations.push({ ...p, id: nid('d', c.deviations), sig: sig(x) });
      followUp(c, { title: `${READINESS[p.key].label}: Abweichung nachbearbeiten`, role: READINESS[p.key].role, phase: 2, origin: 'abweichung', context: gap.detail }, x);
      return { detail: `${READINESS[p.key].label} · ${p.reason} · Risiko: ${p.risk} · Maßnahmen: ${p.measures} · Verantwortlich: ${p.responsible}`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_koordination', 'op_pflege', 'stationspflege', 'stationsarzt'], level: 'warnung', text: `Begründete Abweichung: ${READINESS[p.key].label}` }] };
    },
  },
  activateEmergency: {
    label: 'Notfallpfad aktiviert', minutes: 0,
    guard: (c, p, x) => [...role(x, ...DOCTORS), ...physician(x), ...(c.emergency ? ['Der Notfallpfad ist bereits aktiv.'] : []), ...hardStops(c), ...filled(p.reason, 'Eine Begründung')],
    apply: (c, p, x) => { c.emergency = { reason: p.reason, sig: sig(x) }; c.urgency = 'notfall'; return { detail: p.reason, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_koordination', 'op_pflege', 'stationspflege', 'stationsarzt', 'aufwachraum'], level: 'kritisch', text: `Notfallpfad aktiviert: ${p.reason}` }] }; },
  },
  recordRefusal: {
    label: 'Behandlungsablehnung dokumentiert', minutes: 1,
    guard: (_c, p, x) => [...role(x, 'chirurgie', 'anaesthesie', 'stationsarzt', 'stationspflege', 'op_pflege'), ...filled(p.subject, 'Der Gegenstand der Ablehnung'), ...filled(p.basis, 'Die Grundlage')],
    apply: (c, p, x) => { c.refusals.push({ ...p, id: nid('w', c.refusals), sig: sig(x) }); return { detail: `${p.subject} · ${p.basis}`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_koordination', 'op_pflege', 'stationspflege', 'stationsarzt', 'aufwachraum'], level: 'kritisch', text: `Behandlungsablehnung dokumentiert: ${p.subject}` }] }; },
  },
  liftRefusal: {
    label: 'Behandlungsablehnung ärztlich neu bewertet', minutes: 2,
    guard: (_c, p, x) => [...role(x, ...DOCTORS), ...physician(x), ...filled(p.basis, 'Die Grundlage'), ...filled(p.note, 'Eine Erläuterung')],
    apply: (c, p, x) => { const r = c.refusals.find((y) => y.id === p.id)!; r.lifted = { ...sig(x), basis: p.basis, note: p.note }; return { detail: `${r.subject} · ${p.basis} · ${p.note}`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'stationsarzt', 'op_pflege'], level: 'warnung', text: `Behandlungsablehnung neu bewertet: ${r.subject}` }] }; },
  },
  // ---------- Checklists ----------
  confirmItem: {
    label: (p) => `${p.na ? 'Nicht zutreffend' : 'Bestätigt'}: ${itemDef(p.list, p.item).label} (${CHECKLISTS[p.list].title})`, minutes: 0,
    guard: (c, p, x) => {
      const out = listGuard(c, p.list, x), e = entryOf(getRun(c, p.list, x.config), p.item), d = itemDef(p.list, p.item);
      if (e.status === 'abweichung') out.push('Die gemeldete Abweichung muss zuerst geklärt werden.');
      if (p.na && !d.allowNA) out.push('Dieser Punkt ist verpflichtend.');
      if (p.list === 'signin2' && x.config.twoPersons && Object.values(c.checklists.signin1?.entries ?? {}).some((y) => y.sig?.personId === x.person.id)) out.push('Unabhängige Prüfung: Sign-in 2 muss durch eine andere Person als Sign-in 1 erfolgen.');
      if (p.list === 'signin1' && x.config.twoPersons && Object.values(c.checklists.signin2?.entries ?? {}).some((y) => y.sig?.personId === x.person.id)) out.push('Unabhängige Prüfung: Sign-in 1 muss durch eine andere Person als Sign-in 2 erfolgen.');
      if (p.list === 'station' && unreviewed(c).some((f) => STATION_ITEM[f.category] === p.item)) out.push('Ein neuer Befund ist noch nicht geprüft.');
      if (!p.na && p.list === 'timeout' && p.item === 'antibiotika' && !hasEvent(c, 'antibiotikum')) out.push('Es ist keine Gabe dokumentiert. Bitte Gabe dokumentieren oder „Nicht zutreffend“ wählen.');
      if (!p.na && p.list === 'abschluss' && p.item === 'implantate' && !c.implants.length) out.push('Es ist noch kein Implantat erfasst.');
      if (!p.na && p.list === 'abschluss' && p.item === 'praeparate' && !c.specimens.length) out.push('Es ist noch kein Präparat erfasst.');
      return out;
    },
    apply: (c, p, x) => { const r = run_(c, p.list, x); const e = entryOf(r, p.item); r.entries[p.item] = { status: p.na ? 'nicht_zutreffend' : 'bestaetigt', sig: sig(x), discrepancies: e.discrepancies }; return { detail: itemDef(p.list, p.item).data(c) }; },
  },
  resetItem: {
    label: (p) => `Bestätigung zurückgenommen: ${itemDef(p.list, p.item).label}`, minutes: 0,
    guard: (c, p, x) => listGuard(c, p.list, x),
    apply: (c, p, x) => { const r = run_(c, p.list, x); r.entries[p.item] = { status: 'offen', discrepancies: entryOf(r, p.item).discrepancies }; },
  },
  reportDiscrepancy: {
    label: (p) => `Abweichung gemeldet: ${itemDef(p.list, p.item).label}`, minutes: 1,
    guard: (c, p, x) => [...listGuard(c, p.list, x), ...filled(p.note, 'Eine Beschreibung')],
    apply: (c, p, x) => { const r = run_(c, p.list, x); const e = entryOf(r, p.item); r.entries[p.item] = { status: 'abweichung', sig: sig(x), discrepancies: [...e.discrepancies, { note: p.note, reported: sig(x) }] }; return { detail: p.note, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_pflege', 'op_koordination'], level: 'kritisch', text: `Abweichung (${CHECKLISTS[p.list].title}): ${itemDef(p.list, p.item).label} – ${p.note}` }] }; },
  },
  resolveDiscrepancy: {
    label: (p) => `Abweichung geklärt: ${itemDef(p.list, p.item).label}`, minutes: 4,
    guard: (c, p, x) => [...role(x, checklistRole(p.list, x.config), 'chirurgie', 'anaesthesie', 'stationsarzt'), ...(entryOf(getRun(c, p.list, x.config), p.item).status === 'abweichung' ? [] : ['Es ist keine offene Abweichung vorhanden.']), ...filled(p.resolution, 'Die Klärung')],
    // Resolution reopens the check. It has to be confirmed again.
    apply: (c, p, x) => { const e = c.checklists[p.list]!.entries[p.item]; e.discrepancies.at(-1)!.resolved = { ...sig(x), resolution: p.resolution }; e.status = 'offen'; e.sig = undefined; return { detail: `${p.resolution} · Punkt muss erneut bestätigt werden`, notify: [{ roles: ['chirurgie', 'anaesthesie', 'op_pflege'], level: 'info', text: `Abweichung geklärt: ${itemDef(p.list, p.item).label}` }] }; },
  },
  // ---------- Gates ----------
  gate: {
    label: (p) => (p.retro ? `Nachträglich dokumentiert: ${GATES[p.gate].fact}` : GATES[p.gate].done), minutes: 1,
    guard: (c, p, x) => {
      const g = GATES[p.gate];
      const out = p.retro ? role(x, ...new Set([g.role(x.config), ...DOCTORS, 'op_pflege' as const])) : [...role(x, g.role(x.config)), ...(g.physician ? physician(x) : [])];
      if (c.phase !== g.phase) out.push(c.phase > g.phase ? 'Diese Phase ist bereits abgeschlossen.' : 'Diese Phase ist noch nicht erreicht.');
      if (gateRecord(c, p.gate)) out.push('Bereits dokumentiert.');
      if (p.retro) return [...out, ...(g.fact ? [] : ['Nachträgliche Dokumentation erfolgt hier über das Ereignis.']), ...notFuture(p.retro.performedAt, x), ...filled(p.retro.reason, 'Eine Begründung')];
      if (p.gate === 'timeout' && incisionDone(c)) out.push('Der Schnitt ist bereits erfolgt. Bitte über die Nachdokumentation erfassen.');
      out.push(...hardStops(c));
      if (!c.emergency) out.push(...summarize(gateMissing(c, p.gate, x.config)));
      return out;
    },
    apply: (c, p, x) => {
      const g = GATES[p.gate], missing = gateMissing(c, p.gate, x.config);
      const mode: GateMode = p.retro ? 'retrospektiv' : missing.length ? 'notfall' : 'regulaer';
      c.gates.push({ gate: p.gate, mode, sig: sig(x), performedAt: p.retro?.performedAt ?? x.now, reason: p.retro?.reason, missing });
      for (const m of missing) followUp(c, { title: `Nachdokumentation: ${m.label}`, role: m.role, phase: g.phase, origin: mode === 'notfall' ? 'notfall' : 'diskrepanz', context: `${MODE[mode]}, ${fmtTime(p.retro?.performedAt ?? x.now)}` }, x);
      if (mode === 'retrospektiv' && !missing.length) followUp(c, { title: `Fehlende Freigabe klären: ${g.label}`, role: g.role(x.config), phase: g.phase, origin: 'diskrepanz', context: p.retro!.reason }, x);
      if (p.gate === 'termin') c.scheduling = 'eingeplant';
      if (p.gate === 'freigabe_op' && c.scheduling === 'verschoben') c.scheduling = 'eingeplant';
      if (g.to) c.phase = g.to;
      const next: Partial<Record<Gate, Role[]>> = { termin: ['chirurgie', 'anaesthesie', 'stationsarzt', 'stationspflege'], freigabe_op: ['op_pflege', 'anaesthesie', 'chirurgie', 'op_koordination'], bereitschaft: ['chirurgie', 'op_pflege'], op_start: ['chirurgie', 'op_pflege'], timeout: ['chirurgie', 'anaesthesie'], abschluss: ['op_pflege', 'anaesthesie', 'aufwachraum'], signout: ['anaesthesie', 'chirurgie'], verlegung: ['aufwachraum', 'chirurgie', 'op_koordination'] };
      return { detail: [mode === 'regulaer' ? '' : MODE[mode], p.retro ? `erfolgt ${fmtTime(p.retro.performedAt)} · ${p.retro.reason}` : '', missing.length ? `Nicht bestätigt: ${missing.map((m) => m.label).join('; ')}` : ''].filter(Boolean).join(' · '), notify: [{ roles: next[p.gate] ?? [], level: mode === 'regulaer' ? 'info' : 'kritisch', text: mode === 'regulaer' ? g.done : `${p.retro ? g.fact : g.label}: ${MODE[mode]}` }] };
    },
  },
  acceptArrival: {
    label: 'Patient:in im OP übernommen', minutes: 1,
    guard: (c, _p, x) => [...role(x, 'op_pflege'), ...(c.phase !== 3 ? ['Patient:in wurde noch nicht zum OP freigegeben oder ist bereits in Behandlung.'] : []), ...(c.arrival ? ['Bereits übernommen.'] : [])],
    apply: (c, _p, x) => { c.arrival = sig(x); },
  },
  // ---------- Timeline ----------
  addEvent: {
    label: (p) => `Ereignis dokumentiert: ${p.title}`, minutes: 1,
    // Deliberately no clinical prerequisite: what happened must always be documentable.
    guard: (_c, p, x) => [...role(x, 'chirurgie', 'anaesthesie', 'op_pflege', 'aufwachraum'), ...filled(p.title, 'Eine Bezeichnung'), ...notFuture(p.eventTime, x)],
    apply: (c, p, x) => {
      let flag: string | undefined; const notify: Notify[] = [];
      if (p.key === 'schnitt' && !gateRecord(c, 'timeout')) {
        flag = 'Schnitt ohne bestätigtes Time-out dokumentiert';
        followUp(c, { title: 'Fehlendes Time-out klären', role: 'op_pflege', phase: 4, origin: 'diskrepanz', context: `Schnitt ${fmtTime(p.eventTime)} ohne bestätigtes Time-out` }, x);
      }
      const refusal = p.key === 'blutprodukt' && activeRefusals(c).find((r) => /blut|transfusion/i.test(r.subject));
      if (refusal) {
        flag = `Dokumentierte Ablehnung: ${refusal.subject}`;
        followUp(c, { title: 'Blutproduktgabe trotz dokumentierter Ablehnung klären', role: 'anaesthesie', phase: c.phase, origin: 'diskrepanz', context: `${p.title}, ${fmtTime(p.eventTime)}` }, x);
      }
      if (flag) notify.push({ roles: ['chirurgie', 'anaesthesie', 'op_pflege', 'op_koordination'], level: 'kritisch', text: flag });
      if (p.category === 'komplikation') notify.push({ roles: ['chirurgie', 'anaesthesie', 'op_pflege', 'aufwachraum', 'op_koordination'], level: 'warnung', text: `Komplikation dokumentiert: ${p.title}` });
      c.events.push({ id: nid('e', c.events), key: p.key, category: p.category, title: p.title.trim(), note: p.note?.trim() || undefined, eventTime: p.eventTime, documentedAt: x.now, source: p.device ? 'geraet' : 'manuell', sig: sig(x), flag });
      return { detail: [`Ereigniszeit ${fmtTime(p.eventTime)}`, p.note, flag].filter(Boolean).join(' · '), notify };
    },
  },
  correctEvent: {
    label: 'Ereignis korrigiert', minutes: 1,
    guard: (c, p, x) => { const e = liveEvents(c).find((y) => y.id === p.id); return [...(!e ? ['Eintrag nicht gefunden oder bereits korrigiert.'] : e.sig.role !== x.person.role ? [`Nur die dokumentierende Berufsgruppe (${ROLE[e.sig.role]}) kann diesen Eintrag korrigieren.`] : []), ...filled(p.title, 'Eine Bezeichnung'), ...notFuture(p.eventTime, x), ...filled(p.reason, 'Ein Korrekturgrund')]; },
    apply: (c, p, x) => { const o = c.events.find((y) => y.id === p.id)!; c.events.push({ ...o, id: nid('e', c.events), title: p.title.trim(), note: p.note?.trim() || undefined, eventTime: p.eventTime, documentedAt: x.now, sig: sig(x), source: 'manuell', corrects: o.id, correctionReason: p.reason }); return { detail: `${fmtTime(o.eventTime)} ${o.title} → ${fmtTime(p.eventTime)} ${p.title} · ${p.reason}` }; },
  },
  // ---------- Phase 5 ----------
  recordImplant: {
    label: 'Implantat erfasst', minutes: 1,
    guard: (c, p, x) => [...role(x, 'op_pflege'), ...(c.phase < 4 ? ['Der Eingriff hat noch nicht begonnen.'] : []), ...filled(p.implant.name, 'Die Bezeichnung'), ...filled(p.implant.lot, 'Die Chargennummer')],
    apply: (c, p, x) => { c.implants.push({ ...p.implant, sig: sig(x) }); return { detail: `${p.implant.name}, LOT ${p.implant.lot}`, source: 'Scan (simuliert)' }; },
  },
  recordSpecimen: {
    label: 'Präparat erfasst', minutes: 1,
    guard: (c, p, x) => [...role(x, 'op_pflege'), ...(c.phase < 4 ? ['Der Eingriff hat noch nicht begonnen.'] : []), ...filled(p.specimen.label, 'Die Bezeichnung'), ...filled(p.specimen.destination, 'Das Ziel')],
    apply: (c, p, x) => { c.specimens.push({ ...p.specimen, sig: sig(x) }); return { detail: `${p.specimen.label} → ${p.specimen.destination}` }; },
  },
  documentProcedure: {
    label: 'Durchgeführter Eingriff und Anordnungen dokumentiert', minutes: 3,
    guard: (c, p, x) => [...role(x, 'chirurgie'), ...physician(x), ...(c.phase < 5 ? ['Der OP-Abschluss wurde noch nicht eingeleitet.'] : []), ...(c.handover ? ['Die Übergabe ist bereits vorbereitet.'] : []), ...filled(p.procedure, 'Der durchgeführte Eingriff'), ...(p.procedure.trim() !== c.procedure && !p.deviationNote?.trim() ? ['Der Eingriff weicht von der Planung ab. Bitte begründen.'] : []), ...(p.orders.some((o) => o.text.trim()) ? [] : ['Mindestens eine postoperative Anordnung ist erforderlich.'])],
    apply: (c, p, x) => { c.performed = { ...p, orders: p.orders.filter((o) => o.text.trim()), sig: sig(x) }; return { detail: `${p.procedure} · ${c.performed.orders.length} Anordnungen · Geplantes Ziel: ${DESTINATION[p.destination]}`, notify: [{ roles: ['anaesthesie', 'op_pflege', 'aufwachraum'], level: 'info', text: 'Postoperative Anordnungen liegen vor.' }] }; },
  },
  emergence: {
    label: 'Ausleitung und Beatmungsstatus dokumentiert', minutes: 5,
    guard: (c, _p, x) => [...role(x, 'anaesthesie'), ...(c.phase < 5 ? ['Der OP-Abschluss wurde noch nicht eingeleitet.'] : []), ...(c.handover ? ['Die Übergabe ist bereits vorbereitet.'] : [])],
    apply: (c, p, x) => { c.emergence = { ...p, sig: sig(x) }; const vent = p.status === 'beatmet' && c.performed?.destination !== 'its_imc'; return { detail: `${{ extubiert: 'Extubiert', beatmet: 'Weiter beatmet', spontan: 'Spontan atmend' }[p.status]}${p.note ? ` · ${p.note}` : ''}`, notify: vent ? [{ roles: ['chirurgie', 'op_koordination', 'aufwachraum'], level: 'kritisch', text: 'Ungeplante Nachbeatmung: Verlegungsziel neu prüfen.' }] : [] }; },
  },
  // ---------- Phase 6 ----------
  prepareHandover: {
    label: 'Übergabe vorbereitet', minutes: 2,
    guard: (c, p, x) => [...role(x, 'anaesthesie'), ...(c.phase < 6 ? ['Die Verlegungsfähigkeit ist noch nicht bestätigt.'] : []), ...(c.handover?.accepted ? ['Die Übergabe wurde bereits bestätigt.'] : []), ...(c.performed && p.destination !== c.performed.destination && !p.reason?.trim() ? ['Das Verlegungsziel weicht von der chirurgischen Planung ab. Bitte begründen.'] : []), ...(c.emergence?.status === 'beatmet' && p.destination !== 'its_imc' ? ['Bei fortgeführter Beatmung ist Intensivstation / IMC als Ziel erforderlich.'] : [])],
    apply: (c, p, x) => { c.handover = { sections: handoverSections(c), prepared: sig(x), note: p.note, destination: p.destination, destinationReason: p.reason, reviewed: {} }; return { detail: `Ziel: ${DESTINATION[p.destination]}${p.reason ? ` · ${p.reason}` : ''}`, notify: [{ roles: ['aufwachraum'], level: 'warnung', text: 'Übergabe zur Prüfung bereit.' }] }; },
  },
  reviewSection: {
    label: (p) => `Übergabeabschnitt geprüft: ${p.key}`, minutes: 0,
    guard: (c, _p, x) => [...role(x, 'aufwachraum'), ...(c.handover ? [] : ['Es liegt noch keine Übergabe vor.']), ...(c.handover?.accepted ? ['Die Übergabe wurde bereits bestätigt.'] : [])],
    apply: (c, p, x) => { c.handover!.reviewed[p.key] = sig(x); return { detail: c.handover!.sections.find((s) => s.key === p.key)?.title }; },
  },
  acceptHandover: {
    label: 'Übergabe bestätigt', minutes: 1,
    guard: (c, _p, x) => [...role(x, 'aufwachraum'), ...(!c.handover ? ['Die Übergabe wurde noch nicht vorbereitet (Anästhesie).'] : c.handover.accepted ? ['Bereits bestätigt.'] : c.handover.sections.filter((s) => !c.handover!.reviewed[s.key]).map((s) => `Abschnitt nicht geprüft: ${s.title}`))],
    apply: (c, _p, x) => {
      c.handover!.accepted = sig(x);
      const open = [c.reports.op.status !== 'finalisiert' && 'OP-Bericht', c.reports.anaesthesie.status !== 'finalisiert' && 'Anästhesieprotokoll'].filter(Boolean);
      return { detail: `Ziel: ${DESTINATION[c.handover!.destination]}${open.length ? ` · Dokumentation offen: ${open.join(', ')}` : ''}`, notify: [{ roles: ['anaesthesie', 'chirurgie', 'op_koordination'], level: 'info', text: 'Übergabe durch das übernehmende Team bestätigt.' }, ...(c.reports.op.status !== 'finalisiert' ? [{ roles: ['chirurgie' as const], level: 'warnung' as const, text: 'OP-Bericht ausstehend, Aufgabe zugewiesen.' }] : [])] };
    },
  },
  draftReport: {
    label: (p) => `Berichtsentwurf erstellt: ${p.kind === 'op' ? 'OP-Bericht' : 'Anästhesieprotokoll'}`, minutes: 1,
    guard: (c, p, x) => [...role(x, p.kind === 'op' ? 'chirurgie' : 'anaesthesie'), ...(c.phase < 6 ? ['Entwürfe stehen ab der postoperativen Phase zur Verfügung.'] : []), ...(c.reports[p.kind].status === 'finalisiert' ? ['Der Bericht ist bereits finalisiert.'] : [])],
    apply: (c, p, x) => { c.reports[p.kind] = { ...c.reports[p.kind], status: 'entwurf', text: reportText(c, p.kind, x.now), drafted: sig(x) }; return { source: 'Textvorlage' }; },
  },
  saveReport: {
    label: 'Berichtsentwurf bearbeitet', minutes: 1,
    guard: (c, p, x) => [...role(x, p.kind === 'op' ? 'chirurgie' : 'anaesthesie'), ...(c.reports[p.kind].status === 'entwurf' ? [] : ['Es liegt kein bearbeitbarer Entwurf vor.']), ...filled(p.text, 'Der Berichtstext')],
    apply: (c, p) => { c.reports[p.kind].text = p.text; },
  },
  finalizeReport: {
    label: (p) => `${p.kind === 'op' ? 'OP-Bericht' : 'Anästhesieprotokoll'} finalisiert`, minutes: 2,
    guard: (c, p, x) => [...role(x, p.kind === 'op' ? 'chirurgie' : 'anaesthesie'), ...physician(x), ...(c.reports[p.kind].status === 'entwurf' ? [] : [c.reports[p.kind].status === 'ausstehend' ? 'Zuerst einen Entwurf erstellen.' : 'Bereits finalisiert.'])],
    apply: (c, p, x) => { c.reports[p.kind].status = 'finalisiert'; c.reports[p.kind].finalized = sig(x); },
  },
  amendReport: {
    label: (p) => `Nachtrag zum ${p.kind === 'op' ? 'OP-Bericht' : 'Anästhesieprotokoll'}`, minutes: 1,
    guard: (c, p, x) => [...role(x, p.kind === 'op' ? 'chirurgie' : 'anaesthesie'), ...physician(x), ...(c.reports[p.kind].status === 'finalisiert' ? [] : ['Nachträge sind erst nach Finalisierung möglich.']), ...filled(p.text, 'Der Nachtrag')],
    apply: (c, p, x) => { c.reports[p.kind].amendments.push({ sig: sig(x), text: p.text }); return { detail: p.text }; },
  },
  resolveFollowUp: {
    label: 'Nachdokumentation abgeschlossen', minutes: 1,
    guard: (c, p, x) => { const f = c.followUps.find((y) => y.id === p.id); return [...(f ? role(x, f.role, ...DOCTORS.filter((r) => r !== f.role)) : ['Aufgabe nicht gefunden.']), ...(f?.resolution ? ['Bereits bearbeitet.'] : []), ...(p.outcome === 'durchgefuehrt' ? notFuture(p.performedAt ?? NaN, x) : []), ...filled(p.note, 'Eine Erläuterung')]; },
    apply: (c, p, x) => { const f = c.followUps.find((y) => y.id === p.id)!; f.resolution = { ...sig(x), outcome: p.outcome, performedAt: p.performedAt, note: p.note }; return { detail: `${f.title} · ${p.outcome === 'durchgefuehrt' ? `durchgeführt ${fmtTime(p.performedAt!)}` : 'nicht durchgeführt'} · ${p.note}` }; },
  },
  closeCase: {
    label: 'Fall abgeschlossen', minutes: 1,
    guard: (c, _p, x) => [...role(x, 'chirurgie'), ...physician(x), ...closureMissing(c)],
    apply: (c, _p, x) => { c.closed = sig(x); return { notify: [{ roles: ['anaesthesie', 'op_koordination'], level: 'info', text: 'Fall administrativ abgeschlossen.' }] }; },
  },
};

/** Reasons why a command is currently not allowed. Empty = allowed. */
export function check<K extends Command>(c: SurgicalCase, k: K, p: Payloads[K], x: Ctx): string[] {
  if (c.closed && k !== 'amendReport') return ['Der Fall ist abgeschlossen. Ergänzungen sind als Nachtrag möglich.'];
  if (c.scheduling === 'abgesagt') return ['Der Eingriff wurde abgesagt.'];
  return [...new Set(COMMANDS[k].guard(c, p, x))];
}
export type Result = { ok: true; case: SurgicalCase; notices: Omit<Notice, 'id' | 'readBy'>[]; minutes: number } | { ok: false; reasons: string[] };

export function run<K extends Command>(c: SurgicalCase, k: K, p: Payloads[K], x: Ctx): Result {
  const reasons = check(c, k, p, x); if (reasons.length) return { ok: false, reasons };
  const d = COMMANDS[k], next = structuredClone(c), phase = next.phase, o = d.apply(next, p, x) ?? {};
  const label = typeof d.label === 'function' ? d.label(p) : d.label;
  next.audit.push({ id: nid('p', next.audit), command: k, label, detail: o.detail || undefined, sig: sig(x), phase, source: o.source });
  return { ok: true, case: next, minutes: d.minutes, notices: (o.notify ?? []).filter((n) => n.roles.length).map((n) => ({ ...n, caseId: c.id, at: x.now, phase: next.phase })) };
}
