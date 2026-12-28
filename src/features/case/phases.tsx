import { AlertTriangle, CheckCircle2, ChevronRight, Printer } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Button, Card, Check, cn, Empty, Notice, Pill, Reasons, Ring, SigLine, StatusPill, STATUS_ICON, STATUS_TONE, Textarea } from '@/components/ui';
import { DESTINATION, fmtDate, fmtStamp, fmtTime, MODE, GATES, ROLE, URGENCY } from '@/domain/labels';
import { closureMissing, gateRecord, incisionDone, openFollowUps, readinessSummary } from '@/domain/rules';
import type { ReadinessKey, ReportKind, SurgicalCase } from '@/domain/types';
import { useCheck, useMe, useStore } from '@/store/store';
import { Checklist } from './Checklist';
import { useDialog } from './dialog-store';
import { Findings } from './Findings';
import { Timeline, Vitals } from './Timeline';

type P = { c: SurgicalCase };
export const Facts = ({ rows, cols = 2 }: { rows: [string, ReactNode][]; cols?: 1 | 2 }) => <dl className={cn('grid gap-x-6 gap-y-2.5 text-[13.5px]', cols === 2 && 'grid-cols-2')}>{rows.map(([k, v]) => <div key={k}><dt className="text-[12px] text-muted">{k}</dt><dd>{v}</dd></div>)}</dl>;
/** Bypassed or retrospectively documented gates stay visible. */
export const GateNote = ({ c, phase }: P & { phase: number }) => <>{c.gates.filter((g) => GATES[g.gate].phase === phase && g.mode !== 'regulaer').map((g) => <Notice key={g.gate} tone="crit" title={`${GATES[g.gate].label}: ${MODE[g.mode]}`}>{g.reason && `${g.reason}. `}{g.missing.length > 0 && `${g.missing.length} Punkt${g.missing.length === 1 ? '' : 'e'} nicht bestätigt, zur Nachdokumentation zugewiesen. `}<SigLine sig={g.sig} /></Notice>)}</>;

export function Resources({ c }: P) {
  const exec = useStore((s) => s.exec), can = useCheck(), open = useDialog((s) => s.open);
  return <Card pad={false} title="Ressourcen" sub="Quelle: OP-Ressourcenplanung (simuliert)"><ul>{c.resources.map((r) => { const why = can(c, r.status === 'konflikt' ? 'resolveConflict' : 'confirmResource', { key: r.key, resolution: 'x' }); return <li key={r.key} className="flex items-center gap-3 border-t border-line px-4 py-2.5"><div className="flex-1"><p className="text-[13.5px] font-medium">{r.label}</p><p className="text-[12.5px] text-muted">{r.detail}</p></div>{r.sig && r.status === 'verfuegbar' && <SigLine sig={r.sig} role={false} />}<StatusPill status={r.status === 'verfuegbar' ? 'erfuellt' : r.status === 'konflikt' ? 'blockiert' : 'offen'} label={r.status === 'verfuegbar' ? 'Verfügbar' : r.status === 'konflikt' ? 'Konflikt' : 'Offen'} />{r.status !== 'verfuegbar' && <Button size="sm" disabled={!!why.length} title={why[0]} aria-label={`${r.label} ${r.status === 'konflikt' ? 'Konflikt lösen' : 'bestätigen'}`} onClick={() => (r.status === 'konflikt' ? open({ t: 'conflict', key: r.key }) : exec(c.id, 'confirmResource', { key: r.key }))}>{r.status === 'konflikt' ? 'Konflikt lösen' : 'Bestätigen'}</Button>}</li>; })}</ul></Card>;
}
export const Phase1 = ({ c }: P) => <>
  <Card title="OP-Anmeldung" sub="Durch die Chirurgie registriert"><Facts rows={[['Eingriff', c.procedure], ['Indikation', c.indication], ['Eingriffsort', `${c.site} · ${c.siteMarking}`], ['Dringlichkeit', URGENCY[c.urgency]], ['Termin', `${fmtDate(c.start)}, ${fmtTime(c.start)} Uhr, ca. ${c.durationMin} Minuten`], ['Saal', c.room], ['Team', `${c.team.surgeon}, ${c.team.anaesthetist}, ${c.team.nurse}`], ['Fachabteilung', c.specialty]]} /></Card>
  <Resources c={c} /><GateNote c={c} phase={1} />
</>;

const TAB_OF: Record<ReadinessKey, string> = { chir_einw: 'einwilligung', anae_einw: 'einwilligung', befunde: 'befunde', station: 'station', pflege: 'pflege', ressourcen: 'ressourcen', anae_freigabe: 'befunde' };
const TABS = [['befunde', 'Befunde'], ['station', 'Stationskontrolle'], ['pflege', 'Pflege'], ['ressourcen', 'Ressourcen'], ['einwilligung', 'Einwilligungen']] as const;
function Consents({ c }: P) {
  const exec = useStore((s) => s.exec), can = useCheck(), open = useDialog((s) => s.open);
  return <Card pad={false} title="Aufklärung und Einwilligung" sub="Chirurgische und anästhesiologische Einwilligung werden getrennt dokumentiert.">{(['chirurgisch', 'anaesthesiologisch'] as const).map((k) => { const x = c.consents[k], why = can(c, 'giveConsent', { kind: k }); return <div key={k} className="flex items-center gap-3 border-t border-line px-4 py-3"><div className="flex-1"><p className="font-medium">{k === 'chirurgisch' ? 'Chirurgische Einwilligung' : 'Anästhesiologische Einwilligung'}</p><p className="text-[12.5px] text-muted">{x.note}{x.sig && <> · <SigLine sig={x.sig} /></>}</p></div><StatusPill status={x.status === 'erteilt' ? 'erfuellt' : x.status === 'widerrufen' ? 'blockiert' : 'offen'} label={{ erteilt: 'Erteilt', widerrufen: 'Widerrufen', offen: 'Offen' }[x.status]} />{x.status === 'erteilt' ? <Button size="sm" variant="ghost" onClick={() => open({ t: 'withdraw', kind: k })}>Widerruf erfassen</Button> : <Button size="sm" disabled={!!why.length} title={why[0]} onClick={() => exec(c.id, 'giveConsent', { kind: k })}>Einwilligung dokumentieren</Button>}</div>; })}</Card>;
}
export function Phase2({ c }: P) {
  const config = useStore((s) => s.config), now = useStore((s) => s.now), me = useMe(), open = useDialog((s) => s.open), r = readinessSummary(c, config);
  const byRole = { stationsarzt: 'station', stationspflege: 'pflege', op_koordination: 'ressourcen' } as Record<string, string>;
  const [tab, setTab] = useState(byRole[me.role] ?? 'befunde'); useEffect(() => setTab(byRole[me.role] ?? 'befunde'), [me.role]); // eslint-disable-line
  return <>
    <Card pad={false} title="OP-Bereitschaft" sub="Voraussetzungen für den geplanten OP-Beginn" action={<div className="flex items-center gap-3" data-testid="readiness"><Ring value={r.done} total={r.total} /><p className="text-[14px]"><span className="tnum text-[17px] font-semibold">{r.done} von {r.total}</span><br /><span className="text-[12.5px] text-muted">erfüllt{r.dev > 0 && `, ${r.dev} begründet abweichend`}</span></p></div>}>
      <ul>{r.items.map((i) => { const Icon = STATUS_ICON[i.status], tone = STATUS_TONE[i.status], active = TAB_OF[i.key] === tab; return (
        <li key={i.key} data-readiness={i.key} data-status={i.status} className="border-t border-line"><button onClick={() => setTab(TAB_OF[i.key])} aria-label={`${i.label}: Details anzeigen`} className="grid w-full grid-cols-[20px_1fr_190px_156px_16px] items-center gap-3 px-4 py-2 text-left hover:bg-app">
          <Icon className={cn('size-5', { ok: 'text-ok', warn: 'text-warn', crit: 'text-crit', neutral: 'text-control', teal: 'text-teal' }[tone])} aria-hidden />
          <span className="min-w-0"><span className="block text-[13.5px] font-medium">{i.label}</span><span className="block text-[12.5px] leading-snug text-muted">{i.detail}</span></span>
          <span className="text-[12.5px] leading-snug"><span className="block">{ROLE[i.role]}</span>{i.sig && <span className="tnum block text-[12px] text-muted">{i.sig.name}, {fmtStamp(i.sig.at, now)}</span>}</span>
          <span><StatusPill status={i.status} /></span><ChevronRight className={cn('size-4 text-control', active && 'rotate-90')} aria-hidden /></button></li>); })}</ul>
      {c.urgency !== 'elektiv' && c.phase === 2 && !r.ready && <div className="border-t border-line px-4 py-2.5"><Button size="sm" onClick={() => open({ t: 'deviation' })}>Abweichung begründen</Button><span className="ml-3 text-[12.5px] text-muted">Bei {URGENCY[c.urgency] === 'Notfall' ? 'Notfällen' : 'dringlichen Eingriffen'} mit dokumentierter Verantwortung möglich</span></div>}
    </Card>
    {c.deviations.map((d) => <Notice key={d.id} tone="warn" title={`Begründete Abweichung: ${r.items.find((i) => i.key === d.key)!.label}`}>{d.reason} · Risiko: {d.risk} · Maßnahmen: {d.measures} · Verantwortlich: {d.responsible}<br /><SigLine sig={d.sig} /></Notice>)}
    <GateNote c={c} phase={2} />
    <div><div role="tablist" aria-label="Details zur OP-Bereitschaft" className="mb-2 flex gap-1">{TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn('rounded-ctl px-3 py-1.5 text-[13px]', tab === k ? 'bg-teal-light font-semibold text-petrol-dark' : 'text-muted hover:bg-neutral-bg')}>{l}</button>)}</div>
      {tab === 'befunde' ? <Findings c={c} /> : tab === 'station' ? <Checklist c={c} k="station" /> : tab === 'pflege' ? <Checklist c={c} k="pflege" /> : tab === 'ressourcen' ? <Resources c={c} /> : <Consents c={c} />}</div>
  </>;
}
export function Phase3({ c }: P) {
  return <>
    <Card title="Übernahme im OP" sub="Transport von Station, Übergabe an die OP-Pflege">{c.arrival ? <p className="flex items-center gap-2 text-[13.5px]"><CheckCircle2 className="size-4 text-ok" aria-hidden />Patient:in übernommen · <SigLine sig={c.arrival} /></p> : <p className="text-[13.5px] text-muted">{c.phase < 3 ? 'Die Freigabe durch die Station steht noch aus.' : 'Übernahme noch nicht bestätigt. Zuständig: OP-Pflege.'}</p>}</Card>
    <Checklist c={c} k="signin1" /><Checklist c={c} k="signin2" /><GateNote c={c} phase={3} />
  </>;
}
export function Phase4({ c }: P) {
  const op = gateRecord(c, 'op_start'), to = gateRecord(c, 'timeout'), before = !incisionDone(c);
  const Step = ({ ok, bad, t, s }: { ok: boolean; bad?: boolean; t: string; s?: ReactNode }) => <div className="flex items-center gap-2 px-4 py-2.5">{ok ? <CheckCircle2 className="size-4 shrink-0 text-ok" aria-hidden /> : <AlertTriangle className={cn('size-4 shrink-0', bad ? 'text-crit' : 'text-control')} aria-hidden />}<div><p className="text-[13px] font-medium">{t}</p><p className="text-[12px] text-muted">{s}</p></div></div>;
  const cut = c.events.find((e) => e.key === 'schnitt');
  return <>
    <Card pad={false}><div className="grid grid-cols-3 divide-x divide-line"><Step ok={op?.mode === 'regulaer'} bad={!!op} t="OP-Freigabe nach Einleitung" s={op ? `${MODE[op.mode]}, ${fmtTime(op.performedAt)}` : 'Ausstehend, Anästhesie'} /><Step ok={to?.mode === 'regulaer'} bad={!!to || !before} t="Team-Time-out" s={to ? `${MODE[to.mode]}, ${fmtTime(to.performedAt)}` : before ? 'Ausstehend, gesamtes Team' : 'Nicht bestätigt'} /><Step ok={!!cut && !cut.flag} bad={!!cut?.flag} t="Schnitt" s={cut ? `Dokumentiert, ${fmtTime(cut.eventTime)}` : to ? 'Freigegeben' : 'Noch nicht freigegeben'} /></div></Card>
    <GateNote c={c} phase={4} />
    {before ? <>{op && <Checklist c={c} k="timeout" />}<Timeline c={c} />{!op && <Checklist c={c} k="timeout" />}</> : <><Vitals c={c} /><Timeline c={c} /><Checklist c={c} k="timeout" /></>}
  </>;
}
export function Phase5({ c }: P) {
  const exec = useStore((s) => s.exec), can = useCheck(), open = useDialog((s) => s.open);
  const scan = (item: string) => {
    if (c.phase !== 5) return null;
    if (item === 'implantate') return c.planned.implants.filter((i) => !c.implants.some((x) => x.lot === i.lot)).map((i) => <Button key={i.lot} size="sm" className="mt-1" disabled={!!can(c, 'recordImplant', { implant: i }).length} onClick={() => exec(c.id, 'recordImplant', { implant: i })}>{i.name} erfassen (Scan simuliert)</Button>);
    if (item === 'praeparate') return c.planned.specimens.filter((i) => !c.specimens.some((x) => x.label === i.label)).map((i) => <Button key={i.label} size="sm" className="mt-1" disabled={!!can(c, 'recordSpecimen', { specimen: i }).length} onClick={() => exec(c.id, 'recordSpecimen', { specimen: i })}>{i.label} erfassen, Ziel {i.destination}</Button>);
    return null;
  };
  const procWhy = can(c, 'documentProcedure', { procedure: c.procedure, orders: c.demo.orders, destination: 'aufwachraum' }), emWhy = can(c, 'emergence', { status: 'extubiert' });
  return <>
    <Checklist c={c} k="abschluss" extra={scan} /><GateNote c={c} phase={5} />
    <Card title="Eingriff und postoperative Anordnungen" sub="Zuständig: Chirurgie" action={<Button size="sm" disabled={!!procWhy.length} title={procWhy[0]} onClick={() => open({ t: 'procedure' })}>{c.performed ? 'Bearbeiten' : 'Dokumentieren'}</Button>}>{c.performed ? <div className="space-y-2 text-[13.5px]"><Facts rows={[['Durchgeführter Eingriff', c.performed.procedure], ['Geplantes Verlegungsziel', DESTINATION[c.performed.destination]]]} />{c.performed.deviationNote && <Notice tone="warn" title="Abweichung vom geplanten Eingriff">{c.performed.deviationNote}</Notice>}<ul>{c.performed.orders.map((o) => <li key={o.id} className="flex gap-3 border-t border-line py-1.5"><span className="w-28 text-muted">{o.kind}</span>{o.text}</li>)}</ul><SigLine sig={c.performed.sig} /></div> : <Empty>Noch nicht dokumentiert. Geplant: {c.procedure}</Empty>}</Card>
    <Card title="Ausleitung und Verlegungsfähigkeit" sub="Zuständig: Anästhesie" action={<Button size="sm" disabled={!!emWhy.length} title={emWhy[0]} onClick={() => open({ t: 'emergence' })}>{c.emergence ? 'Bearbeiten' : 'Dokumentieren'}</Button>}>{c.emergence ? <p className="text-[13.5px]">{{ extubiert: 'Extubiert, ausreichende Spontanatmung', beatmet: 'Weiter beatmet', spontan: 'Durchgehend spontan atmend' }[c.emergence.status]}{c.emergence.note && ` · ${c.emergence.note}`}<br /><SigLine sig={c.emergence.sig} /></p> : <Empty>Atemweg und Beatmungsstatus noch nicht dokumentiert.</Empty>}{c.emergence?.status === 'beatmet' && c.performed?.destination !== 'its_imc' && <Notice tone="crit" className="mt-2" title="Verlegungsziel neu prüfen">Fortgeführte Beatmung bei geplantem Ziel {DESTINATION[c.performed?.destination ?? 'aufwachraum']}.</Notice>}</Card>
  </>;
}

export function ReportCard({ c, kind }: P & { kind: ReportKind }) {
  const { exec } = useStore(), can = useCheck(), open = useDialog((s) => s.open), r = c.reports[kind]; const [text, setText] = useState(r.text), [seen, setSeen] = useState(false); useEffect(() => setText(r.text), [r.text]);
  const name = kind === 'op' ? 'OP-Bericht' : 'Anästhesieprotokoll', dw = can(c, 'draftReport', { kind }), fw = can(c, 'finalizeReport', { kind }), dirty = text !== r.text;
  return <Card title={name} sub={`Zuständig: ${kind === 'op' ? 'Chirurgie' : 'Anästhesie'}`} action={<StatusPill status={r.status === 'finalisiert' ? 'erfuellt' : r.status === 'entwurf' ? 'in_bearbeitung' : 'offen'} label={{ ausstehend: 'Ausstehend', entwurf: 'Entwurf', finalisiert: 'Finalisiert' }[r.status]} />}>
    {r.status === 'ausstehend' ? <div className="flex items-center justify-between gap-3"><p className="text-[13px] text-muted">Der Entwurf wird per Textvorlage aus der vorhandenen Dokumentation erstellt.</p><Button size="sm" disabled={!!dw.length} title={dw[0]} onClick={() => exec(c.id, 'draftReport', { kind })}>Entwurf erstellen</Button></div>
      : r.status === 'entwurf' ? <div className="space-y-2"><Notice tone="warn" title="Entwurf">Aus dokumentierten Daten zusammengestellt. Vor der Finalisierung ärztlich prüfen.</Notice><Textarea aria-label={`${name}, Entwurf`} rows={14} value={text} disabled={!!fw.length} onChange={(e) => setText(e.target.value)} className="font-sans text-[13px]" />
        {fw.length ? <Reasons reasons={fw} /> : <div className="flex flex-wrap items-center justify-between gap-2"><Check checked={seen} onChange={setSeen}>Ich habe den Entwurf inhaltlich geprüft.</Check><div className="flex gap-2">{dirty && <Button size="sm" onClick={() => exec(c.id, 'saveReport', { kind, text })}>Änderungen speichern</Button>}<Button size="sm" disabled={!seen} onClick={() => { if (dirty) exec(c.id, 'saveReport', { kind, text }); exec(c.id, 'finalizeReport', { kind }); }}>Bericht finalisieren</Button></div></div>}</div>
      : <div className="space-y-2"><p className="text-[13px]"><SigLine sig={r.finalized!} prefix="Finalisiert" /></p><details><summary className="cursor-pointer text-[13px] font-medium text-petrol">Bericht anzeigen</summary><pre className="mt-2 whitespace-pre-wrap rounded-ctl bg-app p-3 font-sans text-[13px]">{r.text}</pre></details>{r.amendments.map((a, i) => <div key={i} className="rounded-ctl bg-app px-3 py-2 text-[13px]"><span className="font-medium">Nachtrag {i + 1}:</span> {a.text}<br /><SigLine sig={a.sig} /></div>)}<Button size="sm" disabled={!!can(c, 'amendReport', { kind, text: 'x' }).length} onClick={() => open({ t: 'amend', kind })}>Nachtrag erfassen</Button></div>}
  </Card>;
}
export function HandoverCard({ c }: P) {
  const exec = useStore((s) => s.exec), can = useCheck(), open = useDialog((s) => s.open), h = c.handover;
  if (!h) { const why = can(c, 'prepareHandover', { destination: c.performed?.destination ?? 'aufwachraum' }); return <Card title="Klinische Übergabe" action={<Button size="sm" disabled={!!why.length} title={why[0]} onClick={() => open({ t: 'handover' })}>Übergabe vorbereiten</Button>}><Empty>Noch nicht vorbereitet. Zuständig: Anästhesie.</Empty></Card>; }
  const late = c.events.filter((e) => e.documentedAt > h.prepared.at && !['verlauf'].includes(e.category));
  return <Card pad={false} title="Klinische Übergabe" sub={`Ziel: ${DESTINATION[h.destination]}${h.destinationReason ? ` (geändert: ${h.destinationReason})` : ''}`} action={<div className="flex items-center gap-2">{h.accepted ? <Pill tone="ok" icon={CheckCircle2}>Übernommen</Pill> : <Pill tone="warn">Entwurf, Prüfung durch übernehmendes Team</Pill>}<Button size="sm" variant="ghost" icon={Printer} onClick={() => window.print()}>Drucken</Button></div>}>
    <p className="border-t border-line px-4 py-1.5"><SigLine sig={h.prepared} prefix="Vorbereitet" />{h.accepted && <> · <SigLine sig={h.accepted} prefix="Übernommen" /></>}</p>
    {h.sections.map((s) => { const r = h.reviewed[s.key], why = can(c, 'reviewSection', { key: s.key }); return <div key={s.key} data-section={s.key} className="grid grid-cols-[1fr_auto] gap-3 border-t border-line px-4 py-2.5"><div><p className="text-[13.5px] font-semibold">{s.title}</p><ul className="mt-0.5 text-[13px]">{s.lines.map((l) => <li key={l} className={cn(/^(Allergie|Ablehnung|Komplikation|Offen|Begründete)/.test(l) && 'font-medium')}>{l}</li>)}</ul></div>{r ? <div className="text-right"><Pill tone="ok" icon={CheckCircle2}>Geprüft</Pill><br /><SigLine sig={r} role={false} /></div> : <Button size="sm" className="border-petrol text-petrol" aria-label={`Abschnitt geprüft: ${s.title}`} disabled={!!why.length} title={why[0]} onClick={() => exec(c.id, 'reviewSection', { key: s.key })}>Abschnitt geprüft</Button>}</div>; })}
    {h.note && <p className="border-t border-line px-4 py-2.5 text-[13px]"><span className="font-medium">Ergänzung der Anästhesie:</span> {h.note}</p>}
    {late.length > 0 && <div className="p-4 pt-0"><Notice tone="warn" title="Nach Vorbereitung ergänzt">{late.map((e) => `${fmtTime(e.eventTime)} ${e.title}`).join(', ')}</Notice></div>}
  </Card>;
}
export function Phase6({ c }: P) {
  const miss = closureMissing(c), n = (['op', 'anaesthesie'] as const).filter((k) => c.reports[k].status === 'finalisiert').length;
  return <>
    <Card pad={false}><div className="grid grid-cols-2 divide-x divide-line"><div className="px-4 py-3"><p className="text-[12px] text-muted">Klinische Übergabe</p><p className="mt-0.5 flex items-center gap-2 font-semibold">{c.handover?.accepted ? <><CheckCircle2 className="size-4 text-ok" aria-hidden />Versorgung übernommen</> : c.handover ? 'Wartet auf übernehmendes Team' : 'Noch nicht vorbereitet'}</p></div><div className="px-4 py-3"><p className="text-[12px] text-muted">Administrativer Abschluss</p><p className="mt-0.5 flex items-center gap-2 font-semibold">{c.closed ? <><CheckCircle2 className="size-4 text-ok" aria-hidden />Fall abgeschlossen</> : miss.length ? `${n} von 2 Berichten finalisiert` : 'Bereit zum Abschluss'}</p></div></div>
      {c.handover?.accepted && !c.closed && miss.length > 0 && <p className="border-t border-line px-4 py-2 text-[12.5px] text-muted">Fehlende Dokumentation hält die Verlegung nicht auf. Offene Aufgaben sind den Verantwortlichen zugewiesen.</p>}</Card>
    <GateNote c={c} phase={6} /><HandoverCard c={c} /><ReportCard c={c} kind="op" /><ReportCard c={c} kind="anaesthesie" />{(c.handover?.accepted || c.events.some((e) => e.category === 'verlauf')) && <Timeline c={c} title="Verlauf nach Übernahme" />}<FollowUps c={c} />
  </>;
}
export function FollowUps({ c, always }: P & { always?: boolean }) {
  const open = useDialog((s) => s.open), can = useCheck(); if (!c.followUps.length) return always ? <Card title="Nachdokumentation"><Empty>Keine Nachdokumentation erforderlich.</Empty></Card> : null;
  return <Card pad={false} id="nachdokumentation" title="Nachdokumentation" sub="Hält die Versorgung nicht auf, muss aber vor dem Fallabschluss bearbeitet werden." action={<Pill tone={openFollowUps(c).length ? 'warn' : 'ok'}>{openFollowUps(c).length} offen</Pill>}><ul>{c.followUps.map((f) => { const why = f.resolution ? [] : can(c, 'resolveFollowUp', { id: f.id, outcome: 'nicht_durchgefuehrt', note: 'x' }); return <li key={f.id} className="flex items-center gap-3 border-t border-line px-4 py-2.5"><div className="flex-1"><p className="text-[13.5px] font-medium">{f.title}</p><p className="text-[12.5px] text-muted">{f.context} · {ROLE[f.role]}</p>{f.resolution && <p className="text-[12.5px]">{f.resolution.outcome === 'durchgefuehrt' ? `Durchgeführt um ${fmtTime(f.resolution.performedAt!)}, nachträglich dokumentiert` : 'Nicht durchgeführt'}: {f.resolution.note} · <SigLine sig={f.resolution} /></p>}</div>{f.resolution ? <Pill tone={f.resolution.outcome === 'durchgefuehrt' ? 'neutral' : 'warn'}>{f.resolution.outcome === 'durchgefuehrt' ? 'Nachgetragen' : 'Nicht durchgeführt'}</Pill> : <Button size="sm" disabled={!!why.length} title={why[0]} onClick={() => open({ t: 'followup', id: f.id })}>Bearbeiten</Button>}</li>; })}</ul></Card>;
}
