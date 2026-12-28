import * as Menu from '@radix-ui/react-dropdown-menu';
import * as Popover from '@radix-ui/react-popover';
import { AlertTriangle, BarChart3, Bell, CalendarDays, Check, CheckCircle2, ChevronDown, ClipboardCheck, FlaskConical, Info, LayoutDashboard, OctagonAlert, Search, Settings, UserRound, Users } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { PEOPLE } from '@/data/people';
import { fmtStamp, fmtTime, ROLE } from '@/domain/labels';
import { deriveTasks } from '@/domain/rules';
import { useMe, useStore } from '@/store/store';
import { Wordmark } from './Brand';
import { DemoPanel } from './DemoPanel';
import { cn, Empty } from './ui';

const NAV = [
  { to: '/', label: 'Übersicht', icon: LayoutDashboard }, { to: '/op-plan', label: 'OP-Plan', icon: CalendarDays }, { to: '/patienten', label: 'Patient:innen', icon: Users },
  { to: '/aufgaben', label: 'Aufgaben', icon: ClipboardCheck }, { to: '/auswertungen', label: 'Auswertungen', icon: BarChart3 }, { to: '/einstellungen', label: 'Einstellungen', icon: Settings },
];

function SearchBox() {
  const [q, setQ] = useState(''), [open, setOpen] = useState(false), [sel, setSel] = useState(0), ref = useRef<HTMLInputElement>(null);
  const cases = useStore((s) => s.cases), nav = useNavigate();
  const hits = useMemo(() => { const t = q.trim().toLowerCase(); return cases.filter((c) => !t || [c.patient.name, c.caseNo, c.procedure, c.room, c.ward].join(' ').toLowerCase().includes(t)).slice(0, 7); }, [q, cases]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ref.current?.focus(); ref.current?.select(); } }; window.addEventListener('keydown', h); return () => window.removeEventListener('keydown', h); }, []);
  const go = (id: string) => { setOpen(false); setQ(''); ref.current?.blur(); nav(`/fall/${id}`); };
  return (
    <div className="relative w-[360px]">
      <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted" aria-hidden />
      <input ref={ref} value={q} role="combobox" aria-expanded={open} aria-controls="suche-treffer" aria-label="Patient:innen, Fallnummer oder Eingriff suchen" placeholder="Patient:in, Fallnummer, Eingriff" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e) => { setQ(e.target.value); setSel(0); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); } if (e.key === 'Enter' && hits[sel]) go(hits[sel].id); if (e.key === 'Escape') ref.current?.blur(); }}
        className="h-9 w-full rounded-ctl border border-line bg-card pl-9 pr-16 text-[13.5px] placeholder:text-muted hover:border-control" />
      <kbd className="absolute right-2 top-2 rounded bg-neutral-bg px-1.5 py-0.5 font-sans text-[11px] text-muted">Strg K</kbd>
      {open && <ul id="suche-treffer" role="listbox" className="pop absolute z-40 mt-1 w-full rounded-card border border-line bg-card p-1 shadow-pop">{hits.map((c, i) => <li key={c.id} role="option" aria-selected={i === sel} onMouseDown={() => go(c.id)} onMouseEnter={() => setSel(i)} className={cn('cursor-pointer rounded-ctl px-3 py-2', i === sel && 'bg-teal-light')}><p className="font-medium">{c.patient.name} <span className="font-normal text-muted">{c.caseNo}</span></p><p className="text-[12.5px] text-muted">{c.procedure} · {c.room}, {fmtTime(c.start)}</p></li>)}{!hits.length && <li className="px-3 py-3 text-[13px] text-muted">Keine Treffer für „{q}“</li>}</ul>}
    </div>
  );
}

function Notifications() {
  const { notices, cases, now, readNotice, readAll } = useStore(), me = useMe(), nav = useNavigate(), [open, setOpen] = useState(false);
  const mine = notices.filter((n) => n.roles.includes(me.role)), unread = mine.filter((n) => !n.readBy.includes(me.role)).length;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="relative rounded-ctl p-2 hover:bg-neutral-bg" aria-label={`Mitteilungen, ${unread} ungelesen`}><Bell className="size-[18px]" />{unread > 0 && <span className="tnum absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-crit px-1 text-[11px] font-semibold text-white">{unread}</span>}</Popover.Trigger>
      <Popover.Portal><Popover.Content align="end" sideOffset={8} className="pop z-40 w-[380px] rounded-card border border-line bg-card shadow-pop">
        <div className="flex items-center justify-between border-b border-line px-4 py-2.5"><p className="font-semibold">Mitteilungen für {ROLE[me.role]}</p>{unread > 0 && <button onClick={readAll} className="text-[12.5px] font-medium text-petrol hover:underline">Alle gelesen</button>}</div>
        <ul className="max-h-[420px] overflow-y-auto p-1.5">{mine.map((n) => { const c = cases.find((x) => x.id === n.caseId), Icon = n.level === 'kritisch' ? OctagonAlert : n.level === 'warnung' ? AlertTriangle : Info; return <li key={n.id}><button onClick={() => { readNotice(n.id); setOpen(false); nav(`/fall/${n.caseId}/phase/${n.phase}`); }} className="flex w-full gap-2.5 rounded-ctl px-2.5 py-2 text-left hover:bg-app"><Icon className={cn('mt-0.5 size-4 shrink-0', n.level === 'kritisch' ? 'text-crit' : n.level === 'warnung' ? 'text-warn' : 'text-teal')} aria-hidden /><span><span className={cn('block text-[13px]', !n.readBy.includes(me.role) && 'font-semibold')}>{n.text}</span><span className="tnum text-[12px] text-muted">{c?.patient.name} · {fmtStamp(n.at, now)}{!n.readBy.includes(me.role) && ' · ungelesen'}</span></span></button></li>; })}</ul>
        {!mine.length && <div className="p-3"><Empty>Keine Mitteilungen für diese Rolle.</Empty></div>}
      </Popover.Content></Popover.Portal>
    </Popover.Root>
  );
}

export function RoleMenu() {
  const me = useMe(), setPerson = useStore((s) => s.setPerson);
  return (
    <Menu.Root>
      <Menu.Trigger aria-label="Rolle wechseln" className="flex h-10 items-center gap-2.5 rounded-ctl border border-line bg-card pl-2.5 pr-2 text-left hover:border-control"><UserRound className="size-4 text-petrol" aria-hidden /><span className="leading-tight"><span className="block text-[13px] font-semibold">{ROLE[me.role]}</span><span className="block text-[11.5px] text-muted">{me.name}</span></span><ChevronDown className="size-4 text-muted" aria-hidden /></Menu.Trigger>
      <Menu.Portal><Menu.Content align="end" sideOffset={6} className="pop z-50 w-[330px] rounded-card border border-line bg-card p-1.5 shadow-pop">
        <Menu.Label className="px-2.5 pb-1.5 pt-1 text-[12px] text-muted">Rolle wechseln (Demonstration, keine Anmeldung)</Menu.Label>
        {PEOPLE.map((p) => <Menu.Item key={p.id} onSelect={() => setPerson(p.id)} data-testid={`rolle-${p.id}`} className="flex cursor-pointer items-center gap-2 rounded-ctl px-2.5 py-1.5 outline-none data-[highlighted]:bg-teal-light"><span className="flex-1"><span className="block text-[13.5px] font-medium">{ROLE[p.role]}</span><span className="block text-[12px] text-muted">{p.name}, {p.function}</span></span>{p.id === me.id && <Check className="size-4 text-petrol" aria-label="Aktive Rolle" />}</Menu.Item>)}
      </Menu.Content></Menu.Portal>
    </Menu.Root>
  );
}

const Toasts = () => {
  const toasts = useStore((s) => s.toasts), demo = useStore((s) => s.demoOpen);
  return <div aria-live="polite" className={cn('pointer-events-none fixed bottom-4 z-[60] flex flex-col items-end gap-2', demo ? 'right-[308px]' : 'right-4')}>{toasts.map((t) => <div key={t.id} className="pop flex max-w-[292px] items-start gap-2 rounded-ctl bg-ink px-4 py-2.5 text-[13.5px] text-white shadow-pop">{t.tone === 'crit' ? <OctagonAlert className="size-4 shrink-0 text-[#ff9c9c]" /> : t.tone === 'warn' ? <FlaskConical className="size-4 shrink-0 text-[#f3c980]" /> : <CheckCircle2 className="size-4 shrink-0 text-[#7fd1c7]" />}{t.text}</div>)}</div>;
};

export function Shell() {
  const { cases, config, now, demoOpen, setDemo } = useStore(), me = useMe();
  const count = cases.flatMap((c) => deriveTasks(c, config)).filter((t) => t.role === me.role).length;
  return (
    <div className="flex h-full flex-col">
      <header className="no-print z-30 flex h-14 shrink-0 items-center gap-4 border-b border-line bg-card px-4">
        <NavLink to="/" aria-label="PeriFlow, zur Übersicht" className="w-[176px] rounded-ctl"><Wordmark /></NavLink>
        <SearchBox />
        <p className="ml-auto text-right text-[12px] leading-tight"><span className="font-semibold">Demoumgebung</span><br /><span className="text-muted">nicht für den klinischen Einsatz</span></p>
        <div className="flex items-center gap-2.5">
          <button onClick={() => setDemo(!demoOpen)} aria-expanded={demoOpen} className="demo-stripe flex h-10 items-center gap-2 rounded-ctl border border-dashed border-muted px-3 text-left"><FlaskConical className="size-4" aria-hidden /><span className="leading-tight"><span className="block text-[12.5px] font-semibold">Demosteuerung</span><span className="tnum block text-[11.5px] text-muted">Demozeit {fmtTime(now)}</span></span></button>
          <Notifications /><RoleMenu />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside className="no-print flex w-[192px] shrink-0 flex-col border-r border-line bg-[#eef2f5] px-2.5 py-3">
          <nav aria-label="Hauptnavigation" className="space-y-0.5">{NAV.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => cn('flex h-10 items-center gap-3 rounded-ctl px-3 text-[14px]', isActive ? 'bg-petrol font-semibold text-white' : 'text-ink hover:bg-white')}>{({ isActive }) => <><Icon className="size-[18px]" aria-hidden /><span className="flex-1">{label}</span>{to === '/aufgaben' && count > 0 && <span className={cn('tnum rounded-md px-1.5 text-[12px] font-semibold', isActive ? 'bg-white/20' : 'bg-[#cfe9e5] text-petrol-dark')} aria-label={`${count} offene Aufgaben`}>{count}</span>}</>}</NavLink>)}</nav>
          <div className="mt-auto rounded-ctl border border-dashed border-muted px-2.5 py-2 text-[12px] leading-snug text-ink">Prototyp mit erfundenen Daten. Rollen, Schnittstellen und Protokolle sind simuliert.</div>
        </aside>
        <main id="inhalt" className="min-w-0 flex-1 overflow-y-auto"><Outlet /></main>
        {demoOpen && <DemoPanel />}
      </div>
      <Toasts />
    </div>
  );
}
