import { FastForward, FlaskConical, FlaskRound, RotateCcw, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { CHECKPOINTS, resultStep } from '@/domain/autoplay';
import { FINDING, fmtTime, phaseTitle, ROLE } from '@/domain/labels';
import { PEOPLE } from '@/data/people';
import { useStore } from '@/store/store';
import { Button, cn, Select } from './ui';

const SCEN = { A: 'Elektiver Standardeingriff', B: 'Neuer Befund nach Freigabe', C: 'Dringlicher Eingriff mit Abweichung' };
const Block = ({ title, children }: { title: string; children: React.ReactNode }) => <section className="space-y-2 border-t border-dashed border-muted/60 pt-3"><h3 className="text-[13px] font-semibold">{title}</h3>{children}</section>;

/** Simulation controls. Visually separate from every clinical action. */
export function DemoPanel() {
  const { cases, activeId, config, now, personId, setPerson, setDemo, simulateResult, jump, forward, reset } = useStore(), nav = useNavigate();
  const c = cases.find((x) => x.id === activeId);
  const waiting = c?.requests.find((r) => !r.resultAt), step = c && resultStep(c);
  const sim = !c ? 'Bitte zuerst einen Demofall auswählen.' : c.closed || c.scheduling === 'abgesagt' ? 'Der Fall ist beendet.' : waiting && !waiting.arranged ? 'Die angeforderte Diagnostik muss zuerst durch die Chirurgie veranlasst werden.' : !step ? 'Alle vorbereiteten Befunde sind bereits eingegangen.' : null;
  return (
    <aside aria-label="Demosteuerung" className="no-print fixed bottom-0 right-0 top-14 z-40 w-[292px] space-y-3.5 overflow-y-auto border-l border-dashed border-muted bg-[#f8fafb] p-3.5 shadow-pop">
      <div className="flex items-start justify-between gap-2"><div><h2 className="flex items-center gap-2 text-[15px] font-semibold"><FlaskConical className="size-4" aria-hidden />Demosteuerung</h2><p className="mt-0.5 text-[12px] text-muted">Simulation, keine klinischen Aktionen</p></div><button aria-label="Demosteuerung schließen" onClick={() => setDemo(false)} className="rounded-ctl p-1 text-muted hover:bg-neutral-bg"><X className="size-4" /></button></div>
      <Block title="Demofall auswählen">
        {(['A', 'B', 'C'] as const).map((k) => { const x = cases.find((y) => y.scenario === k); return x && <button key={k} onClick={() => nav(`/fall/${x.id}`)} aria-pressed={x.id === activeId} className={cn('flex w-full gap-2.5 rounded-ctl border px-2.5 py-2 text-left', x.id === activeId ? 'border-ink bg-card' : 'border-line bg-card hover:border-control')}><span className="grid size-6 shrink-0 place-items-center rounded bg-ink text-[12px] font-semibold text-white">{k}</span><span><span className="block text-[13px] font-medium leading-tight">{SCEN[k]}</span><span className="text-[12px] text-muted">{x.patient.name}</span></span></button>; })}
      </Block>
      <Block title="Befundeingang">
        <Button variant="demo" icon={FlaskRound} className="h-auto min-h-9 w-full whitespace-normal py-1.5" disabled={!!sim} onClick={() => c && simulateResult(c.id)}>{waiting?.arranged ? 'Angeforderte Befunde eintreffen lassen' : 'Neuen Laborbefund simulieren'}</Button>
        <p className="text-[12px] text-muted">{sim ?? (waiting?.arranged ? waiting.tests.map((t) => FINDING[t]).join(', ') : step?.payload.finding.title)}</p>
      </Block>
      <Block title="Rolle wechseln"><Select aria-label="Rolle wechseln" value={personId} onChange={(e) => setPerson(e.target.value)}>{PEOPLE.map((p) => <option key={p.id} value={p.id}>{ROLE[p.role]} – {p.name}</option>)}</Select></Block>
      <Block title="Zu Abschnitt springen">
        <p className="text-[12px] text-muted">Führt die regulären Schritte mit simuliertem Personal aus. Jeder Eintrag wird als „Demo“ gekennzeichnet.</p>
        <div className="grid gap-1">{CHECKPOINTS.map((k) => { const off = !c || !!c.closed || c.scheduling === 'abgesagt' || k.reached(c, config); return <Button key={k.id} size="sm" variant="demo" className="justify-start" icon={FastForward} disabled={off} onClick={() => { jump(c!.id, k.id); nav(`/fall/${c!.id}`); }}>{k.label}</Button>; })}</div>
        {c && <p className="text-[12px] text-muted">Aktuell: {phaseTitle(c.phase)}. Erreichte Abschnitte sind deaktiviert.</p>}
      </Block>
      <Block title="Demozeit"><div className="flex items-center gap-2"><span className="tnum flex-1 text-[15px] font-semibold">{fmtTime(now)} Uhr</span><Button size="sm" variant="demo" onClick={() => forward(15)}>+ 15 Minuten</Button></div></Block>
      <Block title="Ausgangszustand"><Button variant="demo" icon={RotateCcw} className="w-full" onClick={reset}>Demo zurücksetzen</Button></Block>
    </aside>
  );
}
