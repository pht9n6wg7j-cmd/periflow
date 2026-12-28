import { Activity, AlertTriangle, ClipboardList, Clock, HeartPulse, OctagonAlert, Pill as PillIcon, Scissors, Stethoscope, Wind } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Line, LineChart, ResponsiveContainer, Tooltip, YAxis } from 'recharts';
import { Button, Card, cn, DemoTag, Empty } from '@/components/ui';
import { eventAt } from '@/domain/events';
import { EVENT, fmtTime, ROLE } from '@/domain/labels';
import type { EventCategory, Role, SurgicalCase, TimelineEvent } from '@/domain/types';
import { useMe, useStore } from '@/store/store';
import { useDialog, type Dlg } from './dialog-store';

const ICON = { monitoring: Activity, medikament: PillIcon, anaesthesie: Wind, chirurgie: Scissors, pflege: ClipboardList, ereignis: AlertTriangle, komplikation: OctagonAlert, zeitpunkt: Clock, verlauf: HeartPulse } satisfies Record<EventCategory, unknown>;
type Preset = NonNullable<Extract<Dlg, { t: 'event' }>['preset']>;
export const QUICK: Partial<Record<Role, Preset[]>> = {
  anaesthesie: [
    { key: 'monitoring', title: 'Standardmonitoring angelegt', category: 'monitoring', note: 'EKG, SpO₂, nichtinvasiver Blutdruck' }, { key: 'einleitung', title: 'Narkoseeinleitung', category: 'anaesthesie' },
    { key: 'antibiotikum', title: 'Antibiotikaprophylaxe verabreicht', category: 'medikament' }, { title: 'Medikamentengabe', category: 'medikament' }, { key: 'blutprodukt', title: 'Blutprodukt verabreicht', category: 'medikament' }, { title: 'Hypotonie', category: 'ereignis' },
  ],
  op_pflege: [{ key: 'lagerung', title: 'Lagerung und sterile Vorbereitung abgeschlossen', category: 'pflege' }, { title: 'Zwischenzählung vollständig', category: 'pflege' }],
  chirurgie: [{ key: 'schnitt', title: 'Schnitt', category: 'zeitpunkt' }, { title: 'Präparat entnommen', category: 'chirurgie' }, { title: 'Blutungskomplikation', category: 'komplikation' }, { key: 'naht', title: 'Naht', category: 'zeitpunkt' }],
  aufwachraum: [{ title: 'Ankunft', category: 'verlauf' }, { title: 'Schmerzscore erhoben', category: 'verlauf' }, { title: 'Verlegungskriterien erfüllt', category: 'verlauf' }],
};
const GROUPS: { id: string; label: string; test: (e: TimelineEvent) => boolean }[] = [{ id: 'alle', label: 'Alle', test: () => true }, { id: 'a', label: 'Anästhesie', test: (e) => e.sig.role === 'anaesthesie' }, { id: 'c', label: 'Chirurgie', test: (e) => e.sig.role === 'chirurgie' }, { id: 'p', label: 'OP-Pflege', test: (e) => e.sig.role === 'op_pflege' }];

export function QuickEvents({ c }: { c: SurgicalCase }) {
  const me = useMe(), open = useDialog((s) => s.open), q = (QUICK[me.role] ?? []).filter((p) => !p.key || p.key === 'blutprodukt' || !c.events.some((e) => e.key === p.key));
  if (!QUICK[me.role]) return <p className="text-[12.5px] text-muted">Ihre Rolle kann den Verlauf einsehen. Einträge erfolgen durch Chirurgie, Anästhesie, OP-Pflege und Aufwachraum.</p>;
  return <div className="flex flex-wrap gap-1.5">{q.map((p) => <Button key={p.title} size="sm" onClick={() => open({ t: 'event', preset: p })}>{p.key === 'schnitt' && !c.gates.some((g) => g.gate === 'timeout') ? 'Bereits erfolgten Schnitt dokumentieren' : p.title}</Button>)}<Button size="sm" variant="ghost" onClick={() => open({ t: 'event' })}>Anderes Ereignis</Button></div>;
}

export function Timeline({ c, title = 'Klinischer Verlauf' }: { c: SurgicalCase; title?: string }) {
  const [g, setG] = useState('alle'), open = useDialog((s) => s.open), me = useMe();
  const replacedBy = new Map(c.events.filter((e) => e.corrects).map((e) => [e.corrects!, e]));
  const rows = [...c.events].filter(GROUPS.find((x) => x.id === g)!.test).sort((a, b) => b.eventTime - a.eventTime || b.documentedAt - a.documentedAt);
  return (
    <Card pad={false} title={title} sub="Jede Berufsgruppe dokumentiert eigene Einträge. Korrekturen erhalten das Original." action={<div role="group" aria-label="Nach Berufsgruppe filtern" className="flex shrink-0 rounded-ctl bg-neutral-bg p-0.5">{GROUPS.map((x) => <button key={x.id} aria-pressed={g === x.id} onClick={() => setG(x.id)} className={cn('whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px]', g === x.id ? 'bg-card font-semibold shadow-card' : 'text-muted')}>{x.label}</button>)}</div>}>
      <div className="border-t border-line px-4 py-2.5"><QuickEvents c={c} /></div>
      {rows.length > 0 ? <table className="w-full text-left text-[13px]"><thead className="border-t border-line bg-app text-[12px] text-muted"><tr><th className="w-20 py-1.5 pl-4 font-medium">Ereignis</th><th className="font-medium">Eintrag</th><th className="w-[190px] font-medium">Dokumentiert</th><th className="w-20"><span className="sr-only">Aktion</span></th></tr></thead>
        <tbody>{rows.map((e) => { const Icon = ICON[e.category], fix = replacedBy.get(e.id); return (
          <tr key={e.id} className={cn('border-t border-line align-top', e.flag && !fix && 'bg-crit-bg/60')}>
            <td className="tnum py-2 pl-4 text-[14px] font-semibold">{fix ? <s className="font-normal text-muted">{fmtTime(e.eventTime)}</s> : fmtTime(e.eventTime)}</td>
            <td className="py-2 pr-3"><p className="flex items-start gap-2"><Icon className={cn('mt-0.5 size-4 shrink-0', e.category === 'komplikation' ? 'text-crit' : e.category === 'ereignis' ? 'text-warn' : 'text-teal')} aria-hidden /><span className={cn('font-medium', fix && 'font-normal text-muted line-through')}>{e.title}</span></p><p className="pl-6 text-[12.5px] text-muted">{EVENT[e.category]}{e.note && ` · ${e.note}`}</p>
              {e.flag && <p className="pl-6 text-[12.5px] font-medium text-crit-ink">{e.flag}</p>}{e.corrects && <p className="pl-6 text-[12.5px] text-muted">Korrektur: {e.correctionReason}</p>}{fix && <p className="pl-6 text-[12.5px] text-muted">Ersetzt durch Eintrag {fmtTime(fix.eventTime)}</p>}</td>
            <td className="tnum py-2 text-[12.5px] text-muted">{fmtTime(e.documentedAt)} · {e.source === 'geraet' ? 'Gerät (simuliert)' : e.source === 'system' ? 'System' : 'Manuell'}<br />{e.sig.name}, {ROLE[e.sig.role]}{e.sig.origin === 'simulated' && <> <DemoTag /></>}</td>
            <td className="py-1.5 pr-3 text-right">{!fix && !c.closed && e.sig.role === me.role && <Button size="sm" variant="ghost" onClick={() => open({ t: 'event', correct: e.id })}>Korrigieren</Button>}</td>
          </tr>); })}</tbody></table> : <div className="p-4 pt-0"><Empty>Noch keine Ereignisse dokumentiert.</Empty></div>}
    </Card>
  );
}

/** Deterministic synthetic device data, derived from induction time. */
export function Vitals({ c }: { c: SurgicalCase }) {
  const now = useStore((s) => s.now), from = eventAt(c, 'monitoring'), end = c.phase > 4 ? eventAt(c, 'schnitt')! + c.durationMin * 60_000 : now;
  const dip = c.events.find((e) => /hypotonie/i.test(e.title))?.eventTime;
  const data = useMemo(() => { if (!from) return []; const n = Math.min(60, Math.max(8, Math.round((Math.min(end, now) - from) / 180_000))); return Array.from({ length: n }, (_, i) => { const t = from + ((Math.min(end, now) - from) * i) / (n - 1), w = Math.sin(i * 1.7) + Math.sin(i * 0.63), d = dip ? Math.exp(-(((t - dip) / 300_000) ** 2)) : 0; return { t, hf: Math.round(68 + w * 2.5 + d * 14), map: Math.round(84 + w * 2 - d * 27), spo2: Math.round(98 + (w > 1.2 ? 1 : 0) - d) }; }); }, [from, end, now, dip]);
  if (!from) return null;
  const S = [{ k: 'hf', l: 'Herzfrequenz', u: '/min', d: [40, 110] }, { k: 'map', l: 'Mittlerer arterieller Druck', u: 'mmHg', d: [40, 110] }, { k: 'spo2', l: 'Sauerstoffsättigung', u: '%', d: [88, 101] }] as const;
  return <Card><div className="grid grid-cols-3 gap-5">{S.map((s) => <div key={s.k}><p className="text-[12px] text-muted">{s.l}</p><p className="tnum text-[19px] font-semibold leading-tight">{data.at(-1)![s.k]} <span className="text-[12px] font-normal text-muted">{s.u}</span></p><div className="h-12" role="img" aria-label={`${s.l}, Verlauf seit ${fmtTime(from)}`}><ResponsiveContainer><LineChart data={data} margin={{ top: 4, right: 4, bottom: 2, left: 2 }}><YAxis hide domain={[...s.d]} /><Tooltip cursor={{ stroke: '#8494a3' }} content={({ active, payload }) => active && payload?.length ? <div className="tnum rounded-md border border-line bg-card px-2 py-1 text-[12px] shadow-pop">{fmtTime(payload[0].payload.t)} · {payload[0].value} {s.u}</div> : null} /><Line dataKey={s.k} stroke="#008f83" strokeWidth={2} dot={false} isAnimationActive={false} activeDot={{ r: 4, stroke: '#fff', strokeWidth: 2 }} /></LineChart></ResponsiveContainer></div></div>)}</div><p className="mt-1.5 flex items-center gap-1.5 text-[12px] text-muted"><Stethoscope className="size-3.5" aria-hidden />Quelle: Patientenmonitor (simuliert), {fmtTime(from)} bis {fmtTime(Math.min(end, now))} Uhr</p></Card>;
}
