import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createSeed, makeCase, MIN, PRESETS, type Seed } from '@/data/seed';
import { PEOPLE, person, SYSTEM } from '@/data/people';
import { CHECKPOINTS, playUntil, resultStep } from '@/domain/autoplay';
import { check, run, type Command, type Ctx, type Payloads } from '@/domain/engine';
import { eventAt } from '@/domain/events';
import { phaseTitle } from '@/domain/labels';
import type { ChecklistKey, Config, FindingCategory, Notice, Sig, SurgicalCase, Urgency } from '@/domain/types';

export interface Toast { id: number; text: string; tone: 'ok' | 'warn' | 'crit' }
interface State extends Seed {
  personId: string; activeId: string | null; toasts: Toast[]; demoOpen: boolean;
  exec: <K extends Command>(id: string, k: K, p: Payloads[K]) => string[];
  setPerson: (id: string) => void; open: (id: string | null) => void; setDemo: (o: boolean) => void;
  simulateResult: (id: string) => void; jump: (id: string, checkpoint: string) => void; forward: (min: number) => void; reset: () => void;
  toast: (text: string, tone?: Toast['tone']) => void; readNotice: (id: string) => void; readAll: () => void;
  register: (p: { patientId: string; preset: number; urgency: Urgency; asa: string; start: number }) => string | null;
  setConfig: (f: (c: Config) => void) => void; toggleItem: (list: ChecklistKey, item: string) => void; toggleMonitored: (k: FindingCategory) => void;
}
let tid = 0;
/** Demo clock: skips idle time so that the manual run stays close to the scheduled times. Never moves backwards. */
function anchored(c: SurgicalCase, k: Command, p: unknown, now: number): number {
  const gate = k === 'gate' && !(p as Payloads['gate']).retro ? (p as Payloads['gate']).gate : null, cut = eventAt(c, 'schnitt');
  if (c.emergency || c.start - now > 120 * MIN) return now;
  if (gate === 'abschluss' && cut) return Math.max(now, cut + (c.durationMin - 15) * MIN);
  const lead = k === 'acceptArrival' ? 28 : gate ? ({ freigabe_op: 40, bereitschaft: 20, op_start: 8, timeout: 1 } as Partial<Record<string, number>>)[gate] : undefined;
  return lead === undefined ? now : Math.max(now, c.start - lead * MIN);
}
const withNotices = (old: Notice[], add: Omit<Notice, 'id' | 'readBy'>[]) => [...add.map((n, i) => ({ ...n, id: `n${old.length + i + 1}`, readBy: [] })).reverse(), ...old];
const initial = () => ({ ...createSeed(Date.now()), personId: 'koord', activeId: null, demoOpen: false });

export const useStore = create<State>()(persist((set, get) => {
  const commit = (c: SurgicalCase, now: number, notices: Omit<Notice, 'id' | 'readBy'>[]) => set((s) => ({ cases: s.cases.map((x) => (x.id === c.id ? c : x)), now: Math.max(s.now, now), notices: withNotices(s.notices, notices) }));
  return {
    ...initial(), toasts: [],
    exec: (id, k, p) => {
      const s = get(), c = s.cases.find((x) => x.id === id)!;
      const now = anchored(c, k, p, s.now), r = run(c, k, p, { ...context(s), now }); if (!r.ok) return r.reasons;
      commit(r.case, now + r.minutes * MIN, r.notices);
      const crit = r.notices.find((n) => n.level === 'kritisch');
      if (crit) s.toast(crit.text, 'crit'); else if (r.case.phase !== c.phase) s.toast(`${r.case.audit.at(-1)!.label}. Neue Phase: ${phaseTitle(r.case.phase)}`); else if (!['confirmItem', 'resetItem', 'reviewSection', 'saveReport'].includes(k)) s.toast(r.case.audit.at(-1)!.label);
      return [];
    },
    setPerson: (personId) => { set({ personId }); },
    open: (activeId) => set({ activeId }), setDemo: (demoOpen) => set({ demoOpen }),
    simulateResult: (id) => {
      const s = get(), c = s.cases.find((x) => x.id === id)!, step = resultStep(c); if (!step) return;
      const wasRequest = !!step.payload.finding.requestId; let cur = c, now = s.now + (wasRequest ? 18 : 7) * MIN; const notes: Omit<Notice, 'id' | 'readBy'>[] = [];
      for (let next: ReturnType<typeof resultStep> = step; next && !!next.payload.finding.requestId === wasRequest;) {
        const r = run(cur, 'receiveFinding', next.payload, { person: SYSTEM, now, config: s.config, origin: 'simulated' }); if (!r.ok) break;
        cur = r.case; notes.push(...r.notices); if (!wasRequest) break; next = resultStep(cur);
      }
      commit(cur, now, notes.filter((n, i) => notes.findIndex((m) => m.text === n.text) === i)); s.toast(`Simulation: ${wasRequest ? 'Angeforderte Befunde sind eingegangen' : 'Neuer Befund ist eingegangen'}`, 'warn');
    },
    jump: (id, checkpoint) => {
      const s = get(), c = s.cases.find((x) => x.id === id)!, cp = CHECKPOINTS.find((x) => x.id === checkpoint)!;
      const r = playUntil(c, s.now, s.config, PEOPLE, (x) => cp.reached(x, s.config));
      commit(r.case, r.now, r.notices);
      if (r.stopped) s.toast(`Simulation angehalten: ${r.stopped[0]}`, 'crit'); else s.toast(`Simulation: ${r.steps} Schritte bis „${cp.label}“ ausgeführt`, 'warn');
    },
    forward: (min) => set((s) => ({ now: s.now + min * MIN })),
    reset: () => { set({ ...initial(), toasts: [] }); window.location.hash = '#/'; get().toast('Demo wurde auf den Ausgangszustand zurückgesetzt'); },
    toast: (text, tone = 'ok') => { const id = ++tid; set(() => ({ toasts: [{ id, text, tone }] })); setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), tone === 'crit' ? 7000 : 3800); },
    readNotice: (id) => set((s) => { const role = person(s.personId).role; return { notices: s.notices.map((n) => (n.id === id && !n.readBy.includes(role) ? { ...n, readBy: [...n.readBy, role] } : n)) }; }),
    readAll: () => set((s) => { const role = person(s.personId).role; return { notices: s.notices.map((n) => (n.roles.includes(role) && !n.readBy.includes(role) ? { ...n, readBy: [...n.readBy, role] } : n)) }; }),
    register: ({ patientId, preset, urgency, asa, start }) => {
      const s = get(), me = person(s.personId); if (me.role !== 'chirurgie') return null;
      const n = s.cases.length, patient = s.patients.find((p) => p.id === patientId)!;
      const c = makeCase({ ...PRESETS[preset], id: `n${n}`, caseNo: `PF-${2039 + n}`, patient, urgency, asa, start, room: 'OP 04' });
      const sig: Sig = { personId: me.id, name: me.name, role: me.role, function: me.function, at: s.now, origin: 'manual' };
      c.audit.push({ id: 'p1', command: 'register', label: 'Eingriff angemeldet', detail: `${c.procedure}, ${c.indication}`, sig, phase: 1 });
      set({ cases: [...s.cases, c], notices: withNotices(s.notices, [{ caseId: c.id, at: s.now, roles: ['op_koordination'], level: 'info', phase: 1, text: `Neue OP-Anmeldung: ${c.procedure}` }]) });
      s.toast('Eingriff angemeldet, Aufgaben wurden angelegt'); return c.id;
    },
    setConfig: (f) => set((s) => { const config = structuredClone(s.config); f(config); return { config }; }),
    toggleItem: (list, item) => get().setConfig((c) => { const t = c.templates[list]; t.disabled = t.disabled.includes(item) ? t.disabled.filter((x) => x !== item) : [...t.disabled, item]; t.version += 1; }),
    toggleMonitored: (k) => get().setConfig((c) => { c.monitored = c.monitored.includes(k) ? c.monitored.filter((x) => x !== k) : [...c.monitored, k]; }),
  };
}, {
  name: 'periflow-demo', version: 1,
  partialize: ({ cases, patients, notices, config, now, day, personId, activeId }) => ({ cases, patients, notices, config, now, day, personId, activeId }),
  migrate: () => initial() as never,
}));

export const context = (s: Pick<State, 'personId' | 'now' | 'config'>): Ctx => ({ person: person(s.personId), now: s.now, config: s.config, origin: 'manual' });
export const useMe = () => person(useStore((s) => s.personId));
export const useCase = (id: string | undefined) => useStore((s) => s.cases.find((c) => c.id === id));
/** Reasons why a command is blocked right now. The same check runs again on execution. */
export const useCheck = () => { const s = useStore(); return <K extends Command>(c: SurgicalCase, k: K, p: Payloads[K]) => check(c, k, p, context(s)); };
