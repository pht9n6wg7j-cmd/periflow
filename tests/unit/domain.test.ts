import { describe, expect, it } from 'vitest';
import { createSeed } from '@/data/seed';
import { PEOPLE, person } from '@/data/people';
import { CHECKPOINTS, playUntil, resultStep } from '@/domain/autoplay';
import { getRun } from '@/domain/checklists';
import { check, run, type Command, type Payloads } from '@/domain/engine';
import { liveEvents } from '@/domain/events';
import { closureMissing, deriveTasks, gateRecord, getReadiness, needsClarification, readinessSummary } from '@/domain/rules';
import type { Config, SurgicalCase } from '@/domain/types';

const T = new Date(2026, 5, 15, 12).getTime(), MIN = 60_000;
const seed = () => { const s = createSeed(T); return { ...s, get: (id: string) => s.cases.find((c) => c.id === id)! }; };
let now = seed().now;
const ctx = (who: string, config: Config, at = now) => ({ person: person(who), now: at, config, origin: 'manual' as const });
const S = seed(), cfg = S.config;
const can = <K extends Command>(c: SurgicalCase, who: string, k: K, p: Payloads[K], config = cfg) => check(c, k, p, ctx(who, config));
const act = <K extends Command>(c: SurgicalCase, who: string, k: K, p: Payloads[K], config = cfg) => { const r = run(c, k, p, ctx(who, config)); if (!r.ok) throw new Error(r.reasons.join(' | ')); return r.case; };
const deliver = (c: SurgicalCase) => { const s = resultStep(c)!; return act(c, 'koord', 'receiveFinding', s.payload); };
const to = (c: SurgicalCase, id: string) => { const cp = CHECKPOINTS.find((x) => x.id === id)!; const r = playUntil(c, now, cfg, PEOPLE, (x) => cp.reached(x, cfg)); expect(r.stopped).toBeUndefined(); return r; };
const status = (c: SurgicalCase, k: string) => getReadiness(c, cfg).find((i) => i.key === k)!.status;

describe('seed', () => {
  it('starts in the documented states', () => {
    expect(readinessSummary(S.get('a'), cfg)).toMatchObject({ done: 7, ready: true });
    expect(readinessSummary(S.get('b'), cfg)).toMatchObject({ done: 7, ready: true });
    expect(S.get('b').clearances.at(-1)!.sig.at).toBe(new Date(2026, 5, 15, 6, 48).getTime());
    expect(readinessSummary(S.get('c'), cfg).ready).toBe(false);
    expect(S.get('d').phase).toBe(1); expect(S.get('e').phase).toBe(4); expect(S.get('f').phase).toBe(6);
    expect(S.get('f').handover?.accepted).toBeTruthy(); expect(S.get('f').reports.op.status).toBe('ausstehend');
    for (const c of S.cases) for (const a of c.audit) expect(a.sig.at).toBeLessThanOrEqual(S.now);
  });
  it('is deterministic', () => expect(createSeed(T)).toEqual(createSeed(T)));
  it('contains no third-party brand', () => expect(JSON.stringify(S)).not.toMatch(/avelios/i));
});

describe('reassessment loop (scenario B)', () => {
  it('invalidates both clearances and blocks release', () => {
    const c = deliver(S.get('b')), r = readinessSummary(c, cfg);
    expect(r).toMatchObject({ done: 4, total: 7, label: 'Prüfung erforderlich' });
    expect(['befunde', 'station', 'anae_freigabe'].map((k) => status(c, k))).toEqual(['pruefung', 'pruefung', 'pruefung']);
    expect(can(c, 'pfl', 'gate', { gate: 'freigabe_op' })).toHaveLength(3);
    expect(c.findings.at(-1)!.review).toBeNull();
    expect(c.clearances.some((x) => x.kind === 'anaesthesie' && x.granted && x.superseded)).toBe(true);
    expect(can(c, 'anae', 'clearance', { kind: 'anaesthesie', granted: true }).join()).toContain('nicht geprüft');
  });
  it('runs request, result, review and explicit reassessment across roles', () => {
    let c = deliver(S.get('b')); const f = c.findings.at(-1)!;
    c = act(c, 'anae', 'reviewFinding', { findingId: f.id, assessment: 'Weitere Diagnostik erforderlich' });
    c = act(c, 'anae', 'requestDiagnostics', { tests: ['blutbild', 'blutgruppe'], reason: 'Hb-Abfall' });
    expect(deriveTasks(c, cfg).find((t) => t.role === 'chirurgie')?.title).toBe('Diagnostik veranlassen');
    expect(can(c, 'anae', 'clearance', { kind: 'anaesthesie', granted: true }).join()).toContain('steht noch aus');
    c = act(c, 'chir', 'arrangeDiagnostics', { requestId: c.requests[0].id });
    c = deliver(deliver(c)); expect(c.requests[0].resultAt).toBeTruthy(); expect(status(c, 'befunde')).toBe('pruefung');
    for (const x of c.findings.filter((y) => !y.review)) c = act(c, 'anae', 'reviewFinding', { findingId: x.id, assessment: 'ausreichend' });
    c = act(c, 'anae', 'clearance', { kind: 'anaesthesie', granted: true });
    expect(readinessSummary(c, cfg)).toMatchObject({ done: 6, ready: false });
    for (const item of ['labor', 'blut']) c = act(c, 'stat', 'confirmItem', { list: 'station', item });
    c = act(c, 'stat', 'clearance', { kind: 'station', granted: true });
    expect(readinessSummary(c, cfg)).toMatchObject({ done: 7, ready: true });
    expect(can(c, 'pfl', 'gate', { gate: 'freigabe_op' })).toEqual([]);
  });
  it('flags an outdated clearance again after phase 2', () => {
    const c = deliver(to(S.get('b'), 'aufnahme').case);
    expect(needsClarification(c, 2, cfg)).toBe(true); expect(can(c, 'anae', 'gate', { gate: 'bereitschaft' }).join()).toContain('Freigabe erneut prüfen');
  });
});

describe('safety rules', () => {
  it('allows deviations only for urgent cases and never for identity', () => {
    const p = { key: 'befunde' as const, reason: 'x', risk: 'x', measures: 'x', responsible: 'x' };
    expect(can(deliver(S.get('b')), 'anae', 'deviation', { ...p, key: 'station' }).join()).toContain('elektiven');
    expect(can(S.get('c'), 'anae', 'deviation', p)).toEqual([]);
    expect(can(S.get('c'), 'op', 'deviation', p).length).toBeGreaterThan(0);
    const noId = structuredClone(S.get('c')); delete noId.checklists.pflege!.entries.identitaet;
    expect(can(noId, 'anae', 'deviation', { ...p, key: 'pflege' }).join()).toContain('Identitätsprüfung');
  });
  it('keeps deviations visible and creates follow-up tasks', () => {
    const c = act(S.get('c'), 'anae', 'deviation', { key: 'befunde', reason: 'nicht aufschiebbar', risk: 'r', measures: 'm', responsible: 'v' });
    expect(status(c, 'befunde')).toBe('abweichung'); expect(c.followUps).toHaveLength(1);
    expect(readinessSummary(c, cfg).items.filter((i) => i.status === 'erfuellt').some((i) => i.key === 'befunde')).toBe(false);
  });
  it('emergency pathway proceeds without falsifying checks', () => {
    let c = act(S.get('c'), 'chir', 'activateEmergency', { reason: 'Kreislaufinstabilität' });
    c = act(c, 'pfl', 'gate', { gate: 'freigabe_op' });
    expect(c.phase).toBe(3); expect(gateRecord(c, 'freigabe_op')).toMatchObject({ mode: 'notfall' }); expect(c.followUps.length).toBeGreaterThan(0);
    c = act(c, 'anae', 'gate', { gate: 'bereitschaft' });
    expect(c.phase).toBe(4); expect(getRun(c, 'signin1', cfg).entries).toEqual({});
    expect(gateRecord(c, 'bereitschaft')!.missing.length).toBeGreaterThan(9);
  });
  it('emergency pathway never overrides a refusal or a withdrawn consent', () => {
    let c = act(S.get('b'), 'chir', 'recordRefusal', { scope: 'eingriff', subject: 'Operation', basis: 'mündlich' });
    expect(can(c, 'chir', 'activateEmergency', { reason: 'x' }).join()).toContain('hebt sie nicht auf');
    c = act(S.get('b'), 'chir', 'activateEmergency', { reason: 'x' });
    c = act(c, 'pfl', 'withdrawConsent', { kind: 'chirurgisch', reason: 'möchte nicht' });
    expect(can(c, 'pfl', 'gate', { gate: 'freigabe_op' }).join()).toContain('widerrufen');
  });
  it('emergency pathway stops at a reported identity discrepancy', () => {
    let c = act(to(S.get('b'), 'aufnahme').case, 'op', 'acceptArrival', {});
    c = act(c, 'op', 'reportDiscrepancy', { list: 'signin1', item: 'armband', note: 'falsche Nummer' });
    c = act({ ...c, emergency: { reason: 'x', sig: c.arrival! } }, 'op', 'confirmItem', { list: 'signin1', item: 'identitaet' });
    expect(can(c, 'anae', 'gate', { gate: 'bereitschaft' }).join()).toContain('Gemeldete Abweichung ungeklärt');
  });
  it('separates incision release from documenting an incision that happened', () => {
    const r = to(S.get('b'), 'timeout'); let c = r.case; now = r.now;
    expect(can(c, 'op', 'gate', { gate: 'timeout' }).join()).toContain('10 Punkte noch nicht bestätigt');
    c = act(c, 'chir', 'addEvent', { key: 'schnitt', category: 'zeitpunkt', title: 'Schnitt', eventTime: now });
    expect(c.events.at(-1)!.flag).toContain('ohne bestätigtes Time-out'); expect(gateRecord(c, 'timeout')).toBeUndefined();
    expect(needsClarification(c, 4, cfg)).toBe(true); expect(can(c, 'op', 'gate', { gate: 'timeout' }).join()).toContain('bereits erfolgt');
    expect(can(c, 'chir', 'gate', { gate: 'abschluss' })).toEqual([]);
    c = act(c, 'op', 'resolveFollowUp', { id: c.followUps[0].id, outcome: 'nicht_durchgefuehrt', note: 'Zeitdruck' });
    expect(c.events.at(-1)!.flag).toBeTruthy(); now = S.now;
  });
  it('documents a transfer that happened without release, without granting it', () => {
    let c = deliver(S.get('b')); expect(can(c, 'pfl', 'gate', { gate: 'freigabe_op' }).length).toBeGreaterThan(0);
    c = act(c, 'pfl', 'gate', { gate: 'freigabe_op', retro: { performedAt: now - 5 * MIN, reason: 'Abruf telefonisch' } });
    expect(c.phase).toBe(3); expect(gateRecord(c, 'freigabe_op')!.mode).toBe('retrospektiv'); expect(c.followUps).toHaveLength(3);
  });
  it('requires two different people for sign-in, unless configured otherwise', () => {
    const one = { ...cfg, signIn1Role: 'anaesthesie' as const };
    let c = act(to(S.get('b'), 'aufnahme').case, 'op', 'acceptArrival', {});
    c = act(c, 'anpf', 'confirmItem', { list: 'signin1', item: 'identitaet' }, one);
    expect(can(c, 'anpf', 'confirmItem', { list: 'signin2', item: 'identitaet' }, one).join()).toContain('andere Person');
    expect(can(c, 'anae', 'confirmItem', { list: 'signin2', item: 'identitaet' }, one)).toEqual([]);
    expect(can(c, 'anpf', 'confirmItem', { list: 'signin2', item: 'identitaet' }, { ...one, twoPersons: false })).toEqual([]);
    expect(can(c, 'anpf', 'gate', { gate: 'bereitschaft' }).join()).toContain('ärztlichem Personal');
  });
  it('blocks sign-out on a count discrepancy and requires reconfirmation', () => {
    let c = to(S.get('b'), 'abschluss').case; const p = { list: 'abschluss' as const, item: 'tuecher' };
    c = act(c, 'op', 'reportDiscrepancy', { ...p, note: 'Ein Bauchtuch fehlt' }); expect(can(c, 'op', 'confirmItem', p).length).toBe(1);
    expect(can(c, 'op', 'gate', { gate: 'signout' }).join()).toContain('Abweichung gemeldet');
    c = act(c, 'op', 'resolveDiscrepancy', { ...p, resolution: 'Tuch gefunden' }); expect(c.checklists.abschluss!.entries.tuecher.status).toBe('offen');
    c = act(c, 'op', 'confirmItem', p); expect(c.checklists.abschluss!.entries.tuecher.discrepancies).toHaveLength(1);
  });
  it('flags, but does not refuse, documenting a blood product despite a refusal', () => {
    const c = act(S.get('c'), 'anae', 'addEvent', { key: 'blutprodukt', category: 'medikament', title: 'Erythrozytenkonzentrat', eventTime: now });
    expect(c.events[0].flag).toContain('Ablehnung'); expect(c.followUps[0].title).toContain('Ablehnung');
  });
});

describe('documentation, handover and closure', () => {
  it('preserves the original when correcting, and only for the own profession', () => {
    const r = to(S.get('b'), 'eingriff'); now = r.now; let c = r.case; const e = liveEvents(c).find((x) => x.title === 'Resektat entnommen')!;
    const p = { id: e.id, title: e.title, eventTime: e.eventTime - MIN, reason: 'Uhrzeit' };
    expect(can(c, 'anae', 'correctEvent', p).length).toBe(1); const n = c.events.length;
    c = act(c, 'chir', 'correctEvent', p); expect(c.events).toHaveLength(n + 1); expect(c.events.find((x) => x.id === e.id)).toEqual(e);
    expect(can(c, 'chir', 'addEvent', { category: 'ereignis', title: 'x', eventTime: now + 99 * MIN }).length).toBe(1); now = S.now;
  });
  it('accepts handover without reports but refuses closure', () => {
    let c = to(S.get('b'), 'uebernommen').case;
    expect(c.handover!.accepted).toBeTruthy(); expect(c.reports.op.status).toBe('ausstehend'); expect(closureMissing(c)).toHaveLength(2);
    expect(deriveTasks(c, cfg).some((t) => t.id === 'rep.op' && t.role === 'chirurgie')).toBe(true);
    expect(JSON.stringify(c.handover)).toContain('Latex');
    for (const [who, kind] of [['chir', 'op'], ['anae', 'anaesthesie']] as const) { c = act(c, who, 'draftReport', { kind }); c = act(c, who, 'finalizeReport', { kind }); }
    c = act(c, 'chir', 'closeCase', {}); expect(can(c, 'chir', 'addEvent', { category: 'ereignis', title: 'x', eventTime: now }).join()).toContain('Nachtrag');
    c = act(c, 'chir', 'amendReport', { kind: 'op', text: 'Ergänzung' }); expect(c.reports.op.amendments).toHaveLength(1);
  });
  it.each(['a', 'b', 'c', 'd', 'e', 'f'])('case %s can be completed end to end through the same rules', (id) => {
    const r = playUntil(S.get(id), S.now, cfg, PEOPLE, (c) => !!c.closed); expect(r.stopped).toBeUndefined(); expect(r.case.closed).toBeTruthy();
    expect(r.case.audit.filter((a) => a.sig.origin === 'simulated').length).toBe(r.steps);
  });
  it('checkpoints stop at a refusal', () => {
    const c = act(S.get('b'), 'chir', 'recordRefusal', { scope: 'eingriff', subject: 'Operation', basis: 'mündlich' });
    expect(playUntil(c, now, cfg, PEOPLE, (x) => x.phase >= 3).stopped?.join()).toContain('Behandlungsablehnung');
  });
  it('postponing expires fasting check and resources', () => {
    const c = act(S.get('a'), 'koord', 'postpone', { start: S.get('a').start + 1440 * MIN, reason: 'Notfall' });
    expect(status(c, 'pflege')).toBe('pruefung'); expect(status(c, 'ressourcen')).not.toBe('erfuellt');
  });
});

describe('reported identity discrepancy', () => {
  it('stays open even if the patient has already been moved on', () => {
    let c = act(to(S.get('b'), 'aufnahme').case, 'op', 'acceptArrival', {});
    c = act(c, 'op', 'reportDiscrepancy', { list: 'signin1', item: 'armband', note: 'falsche Nummer' });
    c = act(c, 'anae', 'gate', { gate: 'bereitschaft', retro: { performedAt: now, reason: 'Einleitung bereits erfolgt' } });
    expect(c.phase).toBe(4); expect(deriveTasks(c, cfg).some((t) => t.title.startsWith('Abweichung klären'))).toBe(true);
    expect(can(c, 'anae', 'gate', { gate: 'op_start' }).join()).toContain('Gemeldete Abweichung ungeklärt');
    c = act(c, 'op', 'resolveDiscrepancy', { list: 'signin1', item: 'armband', resolution: 'Armband ersetzt' });
    expect(can(c, 'anae', 'gate', { gate: 'op_start' }).join()).not.toContain('ungeklärt');
  });
});
