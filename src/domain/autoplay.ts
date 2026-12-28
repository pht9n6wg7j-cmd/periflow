// Checkpoint navigation. Finds the next regular command for any case state and sends it through run().
// It has no privileges: a hard stop or an open contradiction stops it as well.
import { getRun, itemOk, entryOf, checklistRole } from './checklists';
import { check, run, type Command, type Ctx, type Payloads, type Result } from './engine';
import { eventAt, hasEvent } from './events';
import { gateRecord, getReadiness, incisionDone, missingFindings, openDiscrepancies, openFollowUps, openRequests, readinessSummary, unreviewed, clearanceValid, gateMissing } from './rules';
import type { ChecklistKey, Config, Finding, FindingCategory, Notice, Person, ReadinessKey, Role, Sig, SurgicalCase } from './types';

export type Step = { [K in Command]: { cmd: K; payload: Payloads[K]; role: Role; notBefore?: number } }[Command];
const MIN = 60_000;

export const FOLLOWUP: Record<FindingCategory, Omit<Finding, 'id' | 'receivedAt' | 'review' | 'requestId'>> = {
  blutbild: { category: 'blutbild', title: 'Kontroll-Blutbild', source: 'Labor (simuliert)', values: [{ label: 'Hämoglobin', value: '9,9', unit: 'g/dl', previous: '9,8', reference: '13,5–17,5', abnormal: true }, { label: 'Thrombozyten', value: '238', unit: '/nl', reference: '150–400' }] },
  gerinnung: { category: 'gerinnung', title: 'Gerinnung', source: 'Labor (simuliert)', values: [{ label: 'Quick', value: '94', unit: '%', reference: '70–120' }, { label: 'aPTT', value: '29', unit: 's', reference: '25–35' }] },
  blutgruppe: { category: 'blutgruppe', title: 'Blutgruppe und Antikörpersuchtest', source: 'Blutdepot (simuliert)', values: [{ label: 'Blutgruppe', value: 'A Rh-positiv' }, { label: 'Antikörpersuchtest', value: 'negativ' }, { label: 'Erythrozytenkonzentrate', value: '2 bereitgestellt' }] },
  elektrolyte: { category: 'elektrolyte', title: 'Elektrolyte und Nierenwerte', source: 'Labor (simuliert)', values: [{ label: 'Kalium', value: '4,1', unit: 'mmol/l', reference: '3,5–5,1' }, { label: 'Kreatinin', value: '0,9', unit: 'mg/dl', reference: '0,7–1,2' }] },
  bildgebung: { category: 'bildgebung', title: 'Röntgen Thorax', source: 'Radiologie (simuliert)', values: [], text: 'Kein Infiltrat, kein Erguss.' },
  ekg: { category: 'ekg', title: '12-Kanal-EKG', source: 'Funktionsdiagnostik (simuliert)', values: [], text: 'Sinusrhythmus, 72/min, keine Erregungsrückbildungsstörung.' },
  echokardiografie: { category: 'echokardiografie', title: 'Transthorakale Echokardiografie', source: 'Funktionsdiagnostik (simuliert)', values: [], text: 'LV-Funktion gering eingeschränkt, keine relevanten Vitien.' },
};

export function nextStep(c: SurgicalCase, config: Config, now: number): Step | null {
  const list = (k: ChecklistKey): Step | null => {
    const r = getRun(c, k, config), id = r.itemIds.find((i) => !itemOk(r, i)); if (!id) return null;
    if (entryOf(r, id).status === 'abweichung') return null;
    const na = (id === 'markierung' && /nicht erforderlich/i.test(c.siteMarking)) || (id === 'implantate' && !c.planned.implants.length && !c.implants.length) || (id === 'praeparate' && !c.planned.specimens.length && !c.specimens.length);
    return { cmd: 'confirmItem', payload: { list: k, item: id, na }, role: checklistRole(k, config) };
  };
  if (c.closed || c.scheduling === 'abgesagt') return null;
  const dis = openDiscrepancies(c)[0];
  if (dis) return { cmd: 'resolveDiscrepancy', payload: { ...dis, resolution: 'Im Team geklärt und dokumentiert (Demosimulation)' }, role: checklistRole(dis.list, config) };
  const un = unreviewed(c)[0];
  if (un && c.phase >= 2) return { cmd: 'reviewFinding', payload: { findingId: un.id, assessment: 'Befund bewertet, für die Freigabe ausreichend' }, role: 'anaesthesie' };

  if (c.phase === 1) {
    const r = c.resources.find((x) => x.status !== 'verfuegbar');
    if (r?.status === 'konflikt') return { cmd: 'resolveConflict', payload: { key: r.key, resolution: 'Ersatzgerät aus OP 04 zugeteilt' }, role: 'op_koordination' };
    if (r) return { cmd: 'confirmResource', payload: { key: r.key }, role: 'op_koordination' };
    return { cmd: 'gate', payload: { gate: 'termin' }, role: 'op_koordination' };
  }
  if (c.phase === 2) {
    if (c.consents.chirurgisch.status === 'offen') return { cmd: 'giveConsent', payload: { kind: 'chirurgisch' }, role: 'chirurgie' };
    if (c.consents.anaesthesiologisch.status === 'offen') return { cmd: 'giveConsent', payload: { kind: 'anaesthesiologisch' }, role: 'anaesthesie' };
    const items = getReadiness(c, config), st = (k: ReadinessKey) => items.find((i) => i.key === k)!.status;
    const dev = (key: ReadinessKey, reason: string): Step => ({ cmd: 'deviation', payload: { key, reason, risk: 'Interdisziplinär abgewogen, Verzögerung erhöht das Risiko', measures: 'Erhöhte Überwachung, Vorgehen im Team abgestimmt', responsible: 'Dr. Jonas Seidel' }, role: 'anaesthesie' });
    const res = c.resources.find((x) => x.status !== 'verfuegbar');
    if (res && st('ressourcen') !== 'abweichung') return res.status === 'konflikt' ? { cmd: 'resolveConflict', payload: { key: res.key, resolution: 'Ressource neu zugeteilt' }, role: 'op_koordination' } : { cmd: 'confirmResource', payload: { key: res.key }, role: 'op_koordination' };
    if (st('befunde') !== 'erfuellt' && st('befunde') !== 'abweichung') {
      const req = openRequests(c)[0];
      if (req && !req.arranged) return { cmd: 'arrangeDiagnostics', payload: { requestId: req.id }, role: 'chirurgie' };
      if (req) return resultStep(c)!;
      if (c.urgency !== 'elektiv') return dev('befunde', 'Eingriff nicht aufschiebbar, Befund vor OP nicht verfügbar');
      return { cmd: 'requestDiagnostics', payload: { tests: missingFindings(c), reason: 'Erforderlicher Befund fehlt' }, role: 'anaesthesie' };
    }
    if (!clearanceValid(c, 'pflege') && st('pflege') !== 'abweichung') {
      const fasting = getRun(c, 'pflege', config); const s = list('pflege');
      if (s) return s;
      if (fasting.itemIds.every((i) => itemOk(fasting, i))) return { cmd: 'clearance', payload: { kind: 'pflege', granted: true }, role: 'stationspflege' };
    }
    if (!clearanceValid(c, 'station') && st('station') !== 'abweichung') return list('station') ?? { cmd: 'clearance', payload: { kind: 'station', granted: true }, role: 'stationsarzt' };
    if (!clearanceValid(c, 'anaesthesie') && st('anae_freigabe') !== 'abweichung') return { cmd: 'clearance', payload: { kind: 'anaesthesie', granted: true }, role: 'anaesthesie' };
    return { cmd: 'gate', payload: { gate: 'freigabe_op' }, role: 'stationspflege', notBefore: c.start - 40 * MIN };
  }
  if ((c.phase === 3 || c.phase === 4) && !incisionDone(c) && gateMissing(c, 'op_start', config).some((m) => m.key === 'anae_freigabe')) return { cmd: 'clearance', payload: { kind: 'anaesthesie', granted: true }, role: 'anaesthesie' };
  if (c.phase === 3) {
    if (!c.arrival) return { cmd: 'acceptArrival', payload: {}, role: 'op_pflege', notBefore: c.start - 28 * MIN };
    return list('signin1') ?? list('signin2') ?? { cmd: 'gate', payload: { gate: 'bereitschaft' }, role: 'anaesthesie' };
  }
  if (c.phase === 4) {
    const event = (key: string, category: Payloads['addEvent']['category'], title: string, role: Role, at: number, note?: string): Step => { const t = Math.max(now, at); return { cmd: 'addEvent', payload: { key, category, title, note, eventTime: t }, role, notBefore: t }; };
    if (!hasEvent(c, 'monitoring')) return event('monitoring', 'monitoring', 'Standardmonitoring angelegt', 'anaesthesie', c.start - 18 * MIN, 'EKG, SpO₂, nichtinvasiver Blutdruck');
    if (!hasEvent(c, 'einleitung')) return event('einleitung', 'anaesthesie', 'Narkoseeinleitung', 'anaesthesie', c.start - 14 * MIN, c.anaesthesiaType);
    if (!gateRecord(c, 'op_start')) return { cmd: 'gate', payload: { gate: 'op_start' }, role: 'anaesthesie', notBefore: c.start - 8 * MIN };
    if (!hasEvent(c, 'antibiotikum') && !incisionDone(c)) return event('antibiotikum', 'medikament', 'Antibiotikaprophylaxe verabreicht', 'anaesthesie', c.start - 7 * MIN, 'gemäß Hausstandard');
    if (!hasEvent(c, 'lagerung') && !incisionDone(c)) return event('lagerung', 'pflege', 'Lagerung und sterile Vorbereitung abgeschlossen', 'op_pflege', c.start - 5 * MIN);
    if (!gateRecord(c, 'timeout') && !incisionDone(c)) return list('timeout') ?? { cmd: 'gate', payload: { gate: 'timeout' }, role: 'op_pflege', notBefore: c.start - MIN };
    if (!incisionDone(c)) return event('schnitt', 'zeitpunkt', 'Schnitt', 'chirurgie', c.start);
    const cut = eventAt(c, 'schnitt')!;
    const s = c.demo.script.find((x) => !c.events.some((e) => e.title === x.title));
    if (s) { const t = cut + s.offset * MIN; return { cmd: 'addEvent', payload: { key: s.key, category: s.category, title: s.title, note: s.note, eventTime: t, device: s.device }, role: s.role, notBefore: t + (s.device ? 0 : 2 * MIN) }; }
    return { cmd: 'gate', payload: { gate: 'abschluss' }, role: 'chirurgie', notBefore: cut + (c.durationMin - 15) * MIN };
  }
  if (c.phase === 5) {
    if (!gateRecord(c, 'signout')) {
      const im = c.planned.implants.find((i) => !c.implants.some((y) => y.lot === i.lot)); if (im) return { cmd: 'recordImplant', payload: { implant: im }, role: 'op_pflege' };
      const sp = c.planned.specimens.find((i) => !c.specimens.some((y) => y.label === i.label)); if (sp) return { cmd: 'recordSpecimen', payload: { specimen: sp }, role: 'op_pflege' };
      const l = list('abschluss'); if (l) return l;
      if (!c.performed) return { cmd: 'documentProcedure', payload: { procedure: c.procedure, orders: c.demo.orders, destination: c.demo.destination }, role: 'chirurgie' };
      return { cmd: 'gate', payload: { gate: 'signout' }, role: 'op_pflege' };
    }
    if (!c.emergence) return { cmd: 'emergence', payload: { status: 'extubiert', note: 'wach, kooperativ, ausreichende Spontanatmung' }, role: 'anaesthesie' };
    return { cmd: 'gate', payload: { gate: 'verlegung' }, role: 'anaesthesie' };
  }
  if (!c.handover) return { cmd: 'prepareHandover', payload: { destination: c.performed?.destination ?? 'aufwachraum' }, role: 'anaesthesie' };
  if (!c.handover.accepted) { const s = c.handover.sections.find((x) => !c.handover!.reviewed[x.key]); return s ? { cmd: 'reviewSection', payload: { key: s.key }, role: 'aufwachraum' } : { cmd: 'acceptHandover', payload: {}, role: 'aufwachraum' }; }
  for (const kind of ['anaesthesie', 'op'] as const) {
    const r = kind === 'op' ? 'chirurgie' as const : 'anaesthesie' as const;
    if (c.reports[kind].status === 'ausstehend') return { cmd: 'draftReport', payload: { kind }, role: r };
    if (c.reports[kind].status === 'entwurf') return { cmd: 'finalizeReport', payload: { kind }, role: r };
  }
  const f = openFollowUps(c)[0];
  if (f) return { cmd: 'resolveFollowUp', payload: { id: f.id, outcome: 'nicht_durchgefuehrt', note: 'Nachbearbeitung dokumentiert (Demosimulation)' }, role: f.role };
  return { cmd: 'closeCase', payload: {}, role: 'chirurgie' };
}

/** Next simulated interface message: requested results first, then the prepared new finding. */
export function resultStep(c: SurgicalCase): (Extract<Step, { cmd: 'receiveFinding' }>) | null {
  const req = c.requests.find((r) => r.arranged && !r.resultAt);
  if (req) {
    const left = req.tests.filter((t) => !c.findings.some((f) => f.requestId === req.id && f.category === t));
    return { cmd: 'receiveFinding', role: 'op_koordination', payload: { finding: { ...FOLLOWUP[left[0]], requestId: req.id }, last: left.length === 1 } };
  }
  if (c.demo.newFinding && !c.findings.some((f) => f.title === c.demo.newFinding!.title)) return { cmd: 'receiveFinding', role: 'op_koordination', payload: { finding: c.demo.newFinding } };
  return null;
}

export const CHECKPOINTS: { id: string; label: string; reached: (c: SurgicalCase, config: Config) => boolean }[] = [
  { id: 'bereit', label: 'Bereit zur OP-Freigabe', reached: (c, k) => c.phase > 2 || (c.phase === 2 && readinessSummary(c, k).ready) },
  { id: 'aufnahme', label: 'OP-Aufnahme und Sign-in', reached: (c) => c.phase >= 3 },
  { id: 'timeout', label: 'Vor dem Time-out', reached: (c) => c.phase > 4 || (c.phase === 4 && (incisionDone(c) || !!gateRecord(c, 'timeout') || hasEvent(c, 'lagerung'))) },
  { id: 'eingriff', label: 'Laufender Eingriff', reached: (c) => c.phase > 4 || (incisionDone(c) && c.demo.script.every((s) => c.events.some((e) => e.title === s.title))) },
  { id: 'abschluss', label: 'OP-Abschluss und Sign-out', reached: (c) => c.phase >= 5 },
  { id: 'uebergabe', label: 'Postoperative Übergabe', reached: (c) => c.phase >= 6 },
  { id: 'uebernommen', label: 'Übergabe bestätigt, Bericht offen', reached: (c) => !!c.handover?.accepted },
];

export interface Play { case: SurgicalCase; now: number; notices: Omit<Notice, 'id' | 'readBy'>[]; stopped?: string[]; steps: number }
export function playUntil(c: SurgicalCase, now: number, config: Config, people: Person[], done: (c: SurgicalCase) => boolean, opt: { origin?: Sig['origin']; clock?: (s: Step, now: number, c: SurgicalCase) => number } = {}): Play {
  const out: Play = { case: c, now, notices: [], steps: 0 };
  for (let i = 0; i < 250 && !done(out.case); i++) {
    const s = nextStep(out.case, config, out.now); if (!s) { out.stopped = ['Kein weiterer Schritt möglich.']; break; }
    const at = opt.clock ? opt.clock(s, out.now, out.case) : Math.max(out.now, s.notBefore ?? 0);
    // Prefer the first person of the role who is allowed; this respects local sign-in rules.
    const candidates = people.filter((p) => p.role === s.role); let res: Result = { ok: false, reasons: ['Keine zuständige Person.'] };
    for (const person of candidates) { const x: Ctx = { person, now: at, config, origin: opt.origin ?? 'simulated' }; const why = check(out.case, s.cmd, s.payload as never, x); res = why.length ? { ok: false, reasons: why } : run(out.case, s.cmd, s.payload as never, x); if (res.ok) break; }
    if (!res.ok) { out.stopped = res.reasons; break; }
    out.case = res.case; out.now = at + (opt.clock ? 0 : res.minutes * MIN); out.notices.push(...res.notices); out.steps++;
  }
  return out;
}
