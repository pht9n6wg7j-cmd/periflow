import * as Menu from '@radix-ui/react-dropdown-menu';
import { AlertTriangle, ArrowLeft, ArrowRight, CalendarDays, Check as CheckIcon, ChevronRight, Eye, FileText, FlaskConical, History, LayoutGrid, ListChecks, Microscope, MoreHorizontal, ShieldAlert, Siren, UserRound } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, NavLink, useNavigate, useParams } from 'react-router-dom';
import { Button, Card, cn, DemoTag, Empty, Notice, Pill, Reasons, SigLine } from '@/components/ui';
import { personFor } from '@/data/people';
import { check } from '@/domain/engine';
import { hasEvent } from '@/domain/events';
import { age, fmtBirth, fmtDate, fmtStamp, fmtTime, GATES, PHASES, phaseTitle, ROLE, sameDay, URGENCY } from '@/domain/labels';
import { activeRefusals, axes, deriveTasks, incisionDone, lastClearance, needsClarification, openDiscrepancies, openFollowUps, openRequests, unreviewed, type Task } from '@/domain/rules';
import type { ChecklistKey, Phase, SurgicalCase } from '@/domain/types';
import { context, useCase, useMe, useStore } from '@/store/store';
import { Checklist } from './Checklist';
import { useDialog, type Dlg } from './dialog-store';
import { Dialogs } from './Dialogs';
import { Findings } from './Findings';
import { Facts, FollowUps, HandoverCard, Phase1, Phase2, Phase3, Phase4, Phase5, Phase6, ReportCard } from './phases';
import { primaryFor } from './primary';
import { Timeline } from './Timeline';

type P = { c: SurgicalCase };

function Actions() {
  const open = useDialog((s) => s.open);
  const items: [string, Dlg][] = [['Abweichung begründen', { t: 'deviation' }], ['Notfallpfad aktivieren', { t: 'emergency' }], ['Dringlichkeit ändern', { t: 'urgency' }], ['Eingriff verschieben', { t: 'postpone' }], ['Eingriff absagen', { t: 'cancel' }], ['Behandlungsablehnung dokumentieren', { t: 'refusal' }], ['Widerruf der Einwilligung dokumentieren', { t: 'withdraw' }]];
  return <Menu.Root><Menu.Trigger asChild><Button size="sm" icon={MoreHorizontal}>Weitere Aktionen</Button></Menu.Trigger><Menu.Portal><Menu.Content align="end" sideOffset={6} className="pop z-40 w-[300px] rounded-card border border-line bg-card p-1.5 shadow-pop">{items.map(([l, d]) => <Menu.Item key={l} onSelect={() => setTimeout(() => open(d))} className="cursor-pointer rounded-ctl px-3 py-2 text-[13.5px] outline-none data-[highlighted]:bg-teal-light">{l}</Menu.Item>)}</Menu.Content></Menu.Portal></Menu.Root>;
}

function PatientHeader({ c }: P) {
  const now = useStore((s) => s.now), p = c.patient, Dot = () => <span aria-hidden className="h-3.5 w-px bg-line" />;
  const risks = [
    c.emergency && <Pill key="n" tone="crit" icon={Siren}>Notfallpfad</Pill>, ...activeRefusals(c).map((r) => <Pill key={r.id} tone="crit" icon={ShieldAlert}>Ablehnung: {r.subject}</Pill>),
    ...p.allergies.map((a) => <Pill key={a.substance} tone="warn" icon={AlertTriangle}>Allergie: {a.substance}</Pill>), /^Erhöht/.test(c.aspiration) && <Pill key="a" tone="warn" icon={AlertTriangle}>Aspirationsrisiko</Pill>, <Pill key="asa">ASA {c.asa}</Pill>,
  ].filter(Boolean);
  const wide = risks.length > 2, list = <div className={cn('flex flex-wrap items-center gap-1.5', wide && 'mt-2 border-t border-line pt-2')} aria-label="Risikohinweise">{risks}</div>;
  return (
    <section aria-label="Patient:in" className="rounded-card border border-line bg-card px-4 py-2 shadow-card">
      <div className="flex items-center gap-4"><span className="grid size-11 shrink-0 place-items-center rounded-card bg-teal-light"><UserRound className="size-6 text-petrol" aria-hidden /></span>
        <div className="shrink-0"><h1 className="text-[20px] font-semibold leading-tight tracking-[-0.01em]">{p.name}</h1><p className="tnum mt-0.5 flex items-center gap-2 whitespace-nowrap text-[13px] text-muted">{age(p.birthDate, now)} Jahre, {p.sex === 'm' ? 'männlich' : 'weiblich'}<Dot />geb. {fmtBirth(p.birthDate)}<Dot />{c.caseNo}<Dot />{c.ward}</p></div>
        <div className="min-w-0 flex-1 border-l border-line pl-4"><p className="truncate text-[16px] font-semibold leading-tight" title={c.procedure}>{c.procedure}</p><p className="tnum mt-0.5 flex items-center gap-2 whitespace-nowrap text-[13px] text-muted"><CalendarDays className="size-4" aria-hidden />{sameDay(c.start, now) ? 'Heute' : fmtDate(c.start)}, {fmtTime(c.start)}<Dot />{c.room}<Dot />{URGENCY[c.urgency]}</p></div>
        {!wide && list}<Actions /></div>
      {wide && list}
    </section>
  );
}

function Stepper({ c, view }: P & { view: Phase | null }) {
  const config = useStore((s) => s.config), nav = useNavigate();
  return (
    <nav aria-label="OP-Phasen" className="px-1 pb-1 pt-3"><ol className="grid grid-cols-6">{PHASES.map(({ n, title }) => {
      const done = n < c.phase || !!c.closed, cur = n === c.phase && !c.closed, flag = needsClarification(c, n, config), state = flag ? 'Klärungsbedarf' : done ? 'Abgeschlossen' : cur ? 'Aktuelle Phase' : 'Ausstehend';
      return <li key={n} className="relative">
        {n > 1 && <span aria-hidden className={cn('absolute left-0 right-1/2 top-[17px] h-0.5', n <= c.phase ? 'bg-ok' : 'bg-line')} />}{n < 6 && <span aria-hidden className={cn('absolute left-1/2 right-0 top-[17px] h-0.5', n < c.phase ? 'bg-ok' : 'bg-line')} />}
        <button onClick={() => nav(`/fall/${c.id}/phase/${n}`)} aria-current={cur ? 'step' : undefined} aria-label={`Phase ${n}: ${title}, ${state}`} data-phase={n} data-state={state} className={cn('relative mx-auto flex w-full flex-col items-center rounded-card px-1 py-1.5 hover:bg-white/80', view === n && 'bg-white shadow-card ring-1 ring-line')}>
          <span className={cn('tnum grid size-6 place-items-center rounded-full border-2 text-[12px] font-semibold', flag ? 'border-warn bg-warn-bg text-warn-ink' : done ? 'border-ok bg-ok text-white' : cur ? 'border-petrol bg-petrol text-white ring-3 ring-teal-light' : 'border-control bg-white text-muted')}>{flag ? <AlertTriangle className="size-3.5" aria-hidden /> : done ? <CheckIcon className="size-3.5" strokeWidth={3} aria-hidden /> : n}</span>
          <span className={cn('mt-1 text-center text-[12.5px] leading-tight', cur ? 'font-semibold' : done ? '' : 'text-muted')}>{title}</span>
          <span className={cn('text-[11.5px] leading-tight', flag ? 'font-medium text-warn-ink' : cur ? 'font-medium text-petrol' : 'text-muted')}>{state}</span>
        </button></li>;
    })}</ol></nav>
  );
}

const SECTIONS = [['aktuell', 'Aktuelle Phase', LayoutGrid], ['uebersicht', 'Fallübersicht', UserRound], ['befunde', 'Befunde', Microscope], ['checklisten', 'Checklisten', ListChecks], ['dokumentation', 'Dokumentation', FileText], ['verlauf', 'Verlauf', History]] as const;

function Rail({ c }: P) {
  const s = useStore(), me = useMe(), nav = useNavigate(), open = useDialog((x) => x.open), prim = primaryFor(c, me), tasks = deriveTasks(c, s.config);
  const own = prim && tasks.find((t) => t.role === me.role && t.title === prim.label);
  const mine = tasks.filter((t) => t !== own && t.role === me.role && t.kind !== 'nachdokumentation'), later = tasks.filter((t) => t !== own && t.role === me.role && t.kind === 'nachdokumentation'), others = tasks.filter((t) => t.role !== me.role && t.kind !== 'nachdokumentation');
  const run = prim && (prim.cmd.k === 'addEvent' ? { ...prim.cmd.p, eventTime: s.now } : prim.cmd.p);
  const reasons = prim ? check(c, prim.cmd.k, run as never, context(s)) : [];
  const act = () => { if (!prim) return; if (prim.dialog) open(prim.dialog); else s.exec(c.id, prim.cmd.k, run as never); };
  const go = (t: Task) => { nav(t.section === 'nachdokumentation' ? `/fall/${c.id}/dokumentation` : t.section === 'befunde' ? `/fall/${c.id}/befunde` : `/fall/${c.id}/phase/${t.phase}`); if (t.role !== me.role) return; if (t.id.startsWith('rev.')) open({ t: 'review', findingId: t.id.slice(4) }); if (t.id.startsWith('dis.')) { const [, list, item] = t.id.split('.'); open({ t: 'resolve', list: list as ChecklistKey, item }); } if (t.id.startsWith('fu.')) open({ t: 'followup', id: t.id.slice(3) }); if (t.id.startsWith('ev.')) open({ t: 'event', preset: { 'ev.monitoring': { key: 'monitoring', title: 'Standardmonitoring angelegt', category: 'monitoring' as const, note: 'EKG, SpO₂, nichtinvasiver Blutdruck' }, 'ev.einleitung': { key: 'einleitung', title: 'Narkoseeinleitung', category: 'anaesthesie' as const, note: c.anaesthesiaType }, 'ev.schnitt': { key: 'schnitt', title: 'Schnitt', category: 'zeitpunkt' as const } }[t.id] }); };
  const Row = ({ t, hot }: { t: Task; hot?: boolean }) => <li><button onClick={() => go(t)} className={cn('flex w-full items-center gap-2 rounded-ctl px-2.5 py-2 text-left', hot ? 'bg-teal-light hover:bg-[#d6ece9]' : 'hover:bg-app')}><span className="min-w-0 flex-1"><span className={cn('block text-[13.5px] leading-snug', hot ? 'font-semibold' : 'font-medium')}>{t.title}</span><span className="block text-[12px] leading-snug text-muted">{t.role !== me.role && <><span className="font-medium text-ink">{ROLE[t.role]}</span> · </>}{t.detail}</span></span><ChevronRight className="size-4 shrink-0 text-petrol" aria-hidden /></button></li>;
  // The next step may belong to someone else. Name the owner instead of leaving a dead end.
  const waiting = (!prim || reasons.length > 0) && !mine.length ? others[0] ?? tasks.find((t) => t.role !== me.role) : undefined;
  const retro = prim?.gate && GATES[prim.gate].fact && reasons.length > 0 && c.phase === GATES[prim.gate].phase ? prim.gate : null;

  const hints: { tone: 'warn' | 'crit' | 'teal'; title: string; text: React.ReactNode; action?: React.ReactNode }[] = [];
  if (c.emergency) hints.push({ tone: 'crit', title: 'Notfallpfad aktiv', text: <>{c.emergency.reason}. Fehlende Bestätigungen bleiben sichtbar. <SigLine sig={c.emergency.sig} role={false} /></> });
  for (const r of activeRefusals(c)) hints.push({ tone: 'crit', title: `Behandlungsablehnung: ${r.subject}`, text: <>{r.basis}<br /><button onClick={() => open({ t: 'liftRefusal', id: r.id })} className="font-medium text-petrol hover:underline">Ärztlich neu bewerten</button></> });
  for (const x of (['chirurgisch', 'anaesthesiologisch'] as const).filter((k) => c.consents[k].status === 'widerrufen')) hints.push({ tone: 'crit', title: `Einwilligung widerrufen (${x})`, text: c.consents[x].note });
  for (const f of unreviewed(c)) hints.push({ tone: 'warn', title: `${f.title}, ${fmtTime(f.receivedAt)}`, text: <>{f.values.filter((v) => v.abnormal || v.previous).slice(0, 2).map((v) => <span key={v.label} className="tnum block">{v.label} {v.value} {v.unit}{v.previous && ` (vorher ${v.previous} ${v.unit ?? ''})`}</span>)}Nicht ärztlich geprüft.</> });
  if (lastClearance(c, 'anaesthesie')?.superseded && !incisionDone(c)) hints.push({ tone: 'warn', title: 'Freigaben überholt', text: 'Ein relevanter Befund ging nach der Freigabe ein. Eine erneute Prüfung ist erforderlich.' });
  for (const r of openRequests(c)) hints.push({ tone: 'teal', title: r.arranged ? 'Befund ausstehend' : 'Diagnostik angefordert', text: r.arranged ? 'Veranlasst. Die Anästhesie wird bei Eingang informiert.' : 'Wartet auf Veranlassung durch die Chirurgie.' });
  if (c.scheduling === 'verschoben') hints.push({ tone: 'warn', title: 'Termin verschoben', text: c.schedulingNote });

  return (
    <aside aria-label="Nächste Schritte" className="no-print sticky top-[var(--case-top)] max-h-[calc(100vh-var(--case-top)-68px)] w-[292px] shrink-0 space-y-3 overflow-y-auto rounded-card">
      <Card pad={false} title="Nächste Schritte">
        <div className="space-y-3 px-3 pb-3.5">
          {c.closed ? <Notice tone="ok" title="Fall abgeschlossen"><SigLine sig={c.closed} /></Notice> : c.scheduling === 'abgesagt' ? <Notice tone="warn" title="Eingriff abgesagt">{c.schedulingNote}</Notice> : <>
            {mine.length + later.length > 0 && <ul className="space-y-0.5">{[...mine, ...later].slice(0, 5).map((t, i) => <Row key={t.id} t={t} hot={i === 0 && !own} />)}</ul>}
            {prim && <div className="space-y-2"><Button data-testid="primary" variant="primary" size="lg" className="w-full whitespace-normal" disabled={reasons.length > 0} onClick={act}>{prim.label}</Button>{own && !reasons.length && <p className="px-1 text-[12.5px] text-muted">{own.detail}</p>}<Reasons reasons={reasons} /></div>}
            {!prim && !mine.length && <p className="px-1 text-[13px] text-muted">Für Ihre Rolle ist derzeit kein Schritt offen.</p>}
            {retro && <button onClick={() => open({ t: 'retro', gate: retro })} className="px-1 text-left text-[12.5px] font-medium text-petrol hover:underline">Bereits erfolgt? Nachträglich dokumentieren</button>}
            {me.role === 'chirurgie' && c.phase === 4 && !hasEvent(c, 'schnitt') && !c.gates.some((g) => g.gate === 'timeout') && <Notice tone="warn" title="Schnitt nicht freigegeben">Das Team-Time-out ist noch nicht bestätigt.</Notice>}
            {waiting && <div className="rounded-ctl bg-app px-3 py-2.5"><p className="text-[12px] text-muted">Nächster Schritt liegt bei</p><p className="text-[13.5px] font-semibold">{ROLE[waiting.role]}</p><p className="text-[12.5px]">{waiting.title}</p><button data-testid="weiter-als" onClick={() => s.setPerson(personFor(waiting.role).id)} className="demo-stripe mt-2 flex items-center gap-1.5 rounded-ctl border border-dashed border-muted px-2 py-1 text-[12px] font-medium"><FlaskConical className="size-3.5" aria-hidden />Als diese Rolle fortfahren</button></div>}
          </>}
        </div>
        {others.length > 0 && !waiting && <div className="border-t border-line px-3 py-2.5"><p className="px-1 pb-1 text-[12px] text-muted">Offen bei anderen Teams</p><ul>{others.slice(0, 3).map((t) => <Row key={t.id} t={t} />)}</ul></div>}
      </Card>
      {hints.length > 0 && <Card title="Hinweise" className="[&>div]:px-3 [&>div]:pb-3"><div className="space-y-2">{hints.slice(0, 5).map((h) => <Notice key={h.title} tone={h.tone} title={h.title}>{h.text}</Notice>)}</div></Card>}
    </aside>
  );
}

function Overview({ c }: P) {
  const config = useStore((s) => s.config), p = c.patient;
  return <><Card title="Status" sub="Vier voneinander unabhängige Statusachsen"><Facts rows={Object.entries(axes(c, config))} /></Card>
    <Card title="Patient:in" sub={`Quelle: ${p.source}`}><Facts rows={[['Vorerkrankungen', p.history.join(', ') || 'Keine dokumentiert'], ['Allergien', p.allergies.map((a) => `${a.substance} (${a.reaction})`).join(', ') || 'Keine dokumentiert'], ['Dauermedikation', p.medication.join(', ') || 'Keine dokumentiert'], ['Atemweg', c.airway], ['Aspirationsrisiko', c.aspiration], ['Infektionsscreening', c.screening]]} /></Card>
    <Card title="Eingriff und Team"><Facts rows={[['Indikation', c.indication], ['Eingriffsort', `${c.site} · ${c.siteMarking}`], ['Anästhesieverfahren', c.anaesthesiaType], ['Fachabteilung', c.specialty], ['Chirurgie', c.team.surgeon], ['Anästhesie', c.team.anaesthetist], ['OP-Pflege', c.team.nurse], ['Dringlichkeit', URGENCY[c.urgency]]]} /></Card></>;
}
function Audit({ c }: P) {
  const now = useStore((s) => s.now);
  return <Card pad={false} title="Verlauf" sub="Alle Schritte mit Person, Rolle und Zeitpunkt (simuliertes Protokoll)"><table className="w-full text-left text-[13px]"><thead className="border-t border-line bg-app text-[12px] text-muted"><tr><th className="w-28 py-1.5 pl-4 font-medium">Zeit</th><th className="font-medium">Schritt</th><th className="w-[210px] pr-4 font-medium">Person</th></tr></thead><tbody>{[...c.audit].reverse().map((a) => <tr key={a.id} className="border-t border-line align-top"><td className="tnum py-2 pl-4 text-muted">{fmtStamp(a.sig.at, now)}</td><td className="py-2 pr-3"><p className="font-medium">{a.label}</p>{a.detail && <p className="text-[12.5px] text-muted">{a.detail}</p>}</td><td className="py-2 pr-4 text-[12.5px]">{a.source ? <>{a.source}{a.sig.personId !== 'sys' && <><br />{a.sig.name}, {ROLE[a.sig.role]}</>}</> : <>{a.sig.name}<br /><span className="text-muted">{ROLE[a.sig.role]}</span></>}{a.sig.origin === 'simulated' && <> <DemoTag /></>}</td></tr>)}</tbody></table></Card>;
}

const VIEW = { 1: Phase1, 2: Phase2, 3: Phase3, 4: Phase4, 5: Phase5, 6: Phase6 };
export function CasePage() {
  const { id, n, section } = useParams(), c = useCase(id), openCase = useStore((s) => s.open), nav = useNavigate(), closeDlg = useDialog((s) => s.close), top = useRef<HTMLDivElement>(null);
  useEffect(() => { if (id) openCase(id); return () => closeDlg(); }, [id, openCase, closeDlg]);
  // The side columns stay in view below the patient header, whose height depends on the number of risks.
  const head = useRef<HTMLDivElement>(null);
  useEffect(() => { const h = head.current; if (!h) return; const set = () => top.current?.style.setProperty('--case-top', `${h.offsetHeight + 8}px`); const o = new ResizeObserver(set); o.observe(h); set(); return () => o.disconnect(); }, [id, !c]); // eslint-disable-line
  const sec = section ?? 'aktuell', view = section ? null : ((n ? Number(n) : c?.phase) as Phase);
  useEffect(() => { top.current?.parentElement?.scrollTo(0, 0); }, [id, view, sec]);
  // Viewing never changes the case. After a transition the workspace follows from the finished phase to the new one.
  const prev = useRef(c?.phase); useEffect(() => { if (c && prev.current !== undefined && prev.current !== c.phase && Number(n) === prev.current) nav(`/fall/${c.id}`, { replace: true }); prev.current = c?.phase; }, [c, n, nav]);
  if (!c) return <div className="p-6"><Card title="Fall nicht gefunden"><p className="mb-3 text-[13.5px]">Dieser Fall ist nicht vorhanden. Möglicherweise wurde die Demo zurückgesetzt.</p><Link to="/op-plan" className="font-medium text-petrol hover:underline">Zum OP-Plan</Link></Card></div>;
  const V = view ? VIEW[view] ?? VIEW[c.phase] : null, badge: Record<string, number> = { befunde: unreviewed(c).length, checklisten: openDiscrepancies(c).length, dokumentation: openFollowUps(c).length + (c.phase === 6 ? (['op', 'anaesthesie'] as const).filter((k) => c.reports[k].status !== 'finalisiert').length : 0) };
  return (
    <div ref={top} className="mx-auto max-w-[1500px] px-4 pb-8">
      <div ref={head} className="no-print sticky top-0 z-20 -mx-4 bg-app px-4 pt-2.5">
        <PatientHeader c={c} /><Stepper c={c} view={view} />
      </div>
      <div className="flex items-start gap-3 pt-2">
        <nav aria-label="Fallbereiche" className="no-print sticky top-[var(--case-top)] w-[180px] shrink-0 space-y-0.5 rounded-card border border-line bg-card p-1.5 shadow-card"><Link to="/op-plan" className="mb-1 flex h-9 items-center gap-2 rounded-ctl border-b border-line px-2.5 text-[13px] text-muted hover:bg-app"><ArrowLeft className="size-4" aria-hidden />Zum OP-Plan</Link>{SECTIONS.map(([k, l, Icon]) => <NavLink key={k} to={k === 'aktuell' ? `/fall/${c.id}` : `/fall/${c.id}/${k}`} className={cn('flex h-9 items-center gap-2 rounded-ctl px-2.5 text-[13.5px]', sec === k && (k !== 'aktuell' || view === c.phase) ? 'bg-teal-light font-semibold text-petrol-dark' : 'hover:bg-app')}><Icon className="size-4 shrink-0" aria-hidden /><span className="flex-1">{l}</span>{badge[k] > 0 && <span className="tnum rounded-md bg-warn-bg px-1.5 text-[12px] font-semibold text-warn-ink">{badge[k]}</span>}</NavLink>)}</nav>
        <div className="min-w-0 flex-1 space-y-3" data-testid="workspace">
          {view && view !== c.phase && !c.closed && <div className="flex items-center gap-2.5 rounded-ctl border border-line bg-card px-3 py-2 text-[13px]"><Eye className="size-4 text-petrol" aria-hidden /><p className="flex-1">Sie sehen <strong className="font-semibold">{phaseTitle(view)}</strong>. Der Fall befindet sich in <strong className="font-semibold">{phaseTitle(c.phase)}</strong>.</p><Button size="sm" icon={ArrowRight} onClick={() => nav(`/fall/${c.id}`)}>Zur aktuellen Phase</Button></div>}
          {V && <V c={c} />}
          {sec === 'uebersicht' && <Overview c={c} />}{sec === 'befunde' && <Findings c={c} full />}
          {sec === 'checklisten' && (['station', 'pflege', 'signin1', 'signin2', 'timeout', 'abschluss'] as ChecklistKey[]).map((k) => <Checklist key={k} c={c} k={k} />)}
          {sec === 'dokumentation' && <><FollowUps c={c} always />{c.phase === 6 ? <><HandoverCard c={c} /><ReportCard c={c} kind="op" /><ReportCard c={c} kind="anaesthesie" /></> : <Card title="Berichte und Übergabe"><Empty>Entwürfe stehen ab der postoperativen Phase zur Verfügung und werden aus der vorhandenen Dokumentation erstellt.</Empty></Card>}<Timeline c={c} /></>}
          {sec === 'verlauf' && <Audit c={c} />}
        </div>
        <Rail c={c} />
      </div>
      <Dialogs c={c} />
    </div>
  );
}
