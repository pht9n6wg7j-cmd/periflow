import { AlertTriangle, CheckCircle2, Circle, CircleSlash, OctagonAlert } from 'lucide-react';
import { Button, Card, cn, Pill, SigLine } from '@/components/ui';
import { CHECKLISTS, checklistPhase, checklistRole, entryOf, getRun, itemDef, runProgress } from '@/domain/checklists';
import { ROLE } from '@/domain/labels';
import { gateRecord, incisionDone } from '@/domain/rules';
import type { ChecklistKey, SurgicalCase } from '@/domain/types';
import { useCheck, useMe, useStore } from '@/store/store';
import { useDialog } from './dialog-store';

export function Checklist({ c, k, extra }: { c: SurgicalCase; k: ChecklistKey; extra?: (item: string) => React.ReactNode }) {
  const config = useStore((s) => s.config), exec = useStore((s) => s.exec), me = useMe(), can = useCheck(), open = useDialog((s) => s.open);
  const run = getRun(c, k, config), p = runProgress(run), def = CHECKLISTS[k];
  const locked = c.phase > checklistPhase[k] || (k === 'timeout' && (!!gateRecord(c, 'timeout') || incisionDone(c)));
  const owner = k === 'timeout' ? ['op_pflege', 'chirurgie', 'anaesthesie'] : [checklistRole(k, config)];
  const mine = owner.includes(me.role);
  // A reason that applies to every item is shown once in the header.
  const shared = locked || !mine ? [] : can(c, 'resetItem', { list: k, item: run.itemIds[0] });
  return (
    <Card title={def.title} sub={def.intro} pad={false} action={<div className="flex shrink-0 items-center gap-2 text-[12.5px]">{p.issues > 0 && <Pill tone="crit" icon={OctagonAlert}>{p.issues} Abweichung</Pill>}<Pill tone={p.done === p.total ? 'ok' : 'neutral'} icon={p.done === p.total ? CheckCircle2 : undefined}>{p.done} von {p.total}</Pill></div>}>
      <p className="border-t border-line px-4 py-1.5 text-[12px] text-muted">Zuständig: {k === 'timeout' ? 'gesamtes OP-Team, Leitung OP-Pflege' : ROLE[checklistRole(k, config)]} · Vorlage Version {run.version}{!mine && !locked && ' · Ihre Rolle kann diese Punkte einsehen'}{shared.length > 0 && <span className="font-medium text-warn-ink"> · {shared[0]}</span>}</p>
      <ul>{run.itemIds.map((id) => {
        const it = itemDef(k, id), e = entryOf(run, id), done = e.status === 'bestaetigt', na = e.status === 'nicht_zutreffend', bad = e.status === 'abweichung', last = e.discrepancies.at(-1);
        const why = locked || done || na || !mine || shared.length ? [] : can(c, 'confirmItem', { list: k, item: id });
        const Icon = done ? CheckCircle2 : na ? CircleSlash : bad ? OctagonAlert : locked ? AlertTriangle : Circle;
        return (
          <li key={id} data-item={`${k}.${id}`} className={cn('flex items-center gap-3 border-t border-line px-4 py-2', bad && 'bg-crit-bg/60')}>
            <Icon className={cn('size-5 shrink-0', done ? 'text-ok' : bad ? 'text-crit' : locked && !na ? 'text-warn' : 'text-control')} aria-hidden />
            <div className="min-w-0 flex-1"><p className="text-[13.5px] font-medium leading-snug">{it.label}</p><p className="text-[12.5px] leading-snug text-muted">{it.data(c)}</p>
              {bad && last && <p className="mt-0.5 text-[12.5px]"><span className="font-medium text-crit-ink">{last.note}</span> · <SigLine sig={last.reported} /></p>}
              {!bad && last?.resolved && <p className="mt-0.5 text-[12px] text-muted">Abweichung „{last.note}“ geklärt: {last.resolved.resolution} · <SigLine sig={last.resolved} /></p>}
              {why.length > 0 && !bad && <p className="mt-0.5 text-[12px] font-medium text-warn-ink">{why[0]}</p>}{extra?.(id)}</div>
            {done || na ? <div className="shrink-0 text-right"><p className="text-[12.5px] font-medium">{done ? 'Bestätigt' : 'Nicht zutreffend'}</p>{e.sig && <SigLine sig={e.sig} role={false} />}{mine && !locked && !shared.length && <button onClick={() => exec(c.id, 'resetItem', { list: k, item: id })} className="ml-2 text-[12px] font-medium text-petrol hover:underline">Zurücknehmen</button>}</div>
              : locked ? <Pill tone="warn">Nicht bestätigt</Pill>
              : bad ? <Button size="sm" disabled={!!can(c, 'resolveDiscrepancy', { list: k, item: id, resolution: 'x' }).length} onClick={() => open({ t: 'resolve', list: k, item: id })}>Abweichung klären</Button>
              : <div className="flex shrink-0 items-center gap-1.5">
                  <Button size="sm" variant="ghost" className="text-crit-ink hover:bg-crit-bg" aria-label={`Abweichung melden: ${it.label}`} disabled={!mine || !!shared.length} onClick={() => open({ t: 'discrepancy', list: k, item: id })}>Abweichung</Button>
                  {it.allowNA && <Button size="sm" aria-label={`Nicht zutreffend: ${it.label}`} disabled={!mine || !!shared.length} onClick={() => exec(c.id, 'confirmItem', { list: k, item: id, na: true })}>Nicht zutreffend</Button>}
                  <Button size="sm" className="border-petrol text-petrol" aria-label={`Bestätigen: ${it.label}`} disabled={!mine || !!shared.length || !!why.length} onClick={() => exec(c.id, 'confirmItem', { list: k, item: id })}>Bestätigen</Button>
                </div>}
          </li>
        );
      })}</ul>
    </Card>
  );
}
