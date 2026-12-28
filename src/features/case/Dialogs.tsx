import { useState, type ReactNode } from 'react';
import { Button, Check, Choice, Field, Input, Modal, Notice, Reasons, Select, SigLine, Textarea } from '@/components/ui';
import { CHECKLISTS, itemDef } from '@/domain/checklists';
import { check, type Command, type Payloads } from '@/domain/engine';
import { CLEARANCE, DESTINATION, EVENT, FINDING, fmtDate, fmtStamp, fmtTime, GATES, parseTime, ROLE, URGENCY } from '@/domain/labels';
import { closureMissing, gateMissing, getReadiness, lastClearance, READINESS } from '@/domain/rules';
import { handoverSections } from '@/domain/templates';
import type { ConsentKind, Destination, EventCategory, FindingCategory, PostopOrder, ReadinessKey, SurgicalCase, Urgency } from '@/domain/types';
import { context, useMe, useStore } from '@/store/store';
import { useDialog, type Dlg } from './dialog-store';
import { FindingValues } from './Findings';

type Body<K extends Dlg['t']> = { c: SurgicalCase; d: Extract<Dlg, { t: K }>; close: () => void };

/** Shared footer behaviour: reasons are shown from the same rule engine that executes the command. */
function useSubmit<K extends Command>(c: SurgicalCase, k: K, p: Payloads[K], close: () => void) {
  const s = useStore(); const [tried, setTried] = useState(false);
  const all = check(c, k, p, context(s)); const form = (r: string) => /erforderlich\.$|auswählen\.$|angeben\.$|begründen\.$/.test(r);
  const hard = all.filter((r) => !form(r)), soft = all.filter(form);
  return { disabled: hard.length > 0, submit: () => { setTried(true); if (!all.length && !s.exec(c.id, k, p).length) close(); }, note: hard.length ? <Reasons reasons={hard} /> : tried && soft.length ? <Notice tone="warn" title="Bitte ergänzen"><ul>{soft.map((r) => <li key={r}>{r}</li>)}</ul></Notice> : null };
}
const Foot = ({ close, children }: { close: () => void; children: ReactNode }) => <><Button onClick={close}>Abbrechen</Button>{children}</>;
const Reason = ({ label = 'Begründung', value, set, hint, placeholder }: { label?: string; value: string; set: (v: string) => void; hint?: string; placeholder?: string }) => <Field label={label} hint={hint}>{(id) => <Textarea id={id} value={value} placeholder={placeholder} onChange={(e) => set(e.target.value)} />}</Field>;
const useTime = () => { const now = useStore((s) => s.now); const [t, setT] = useState(fmtTime(now)); return { t, setT, ms: parseTime(t, now) ?? NaN }; };
const TimeField = ({ label, t, set }: { label: string; t: string; set: (v: string) => void }) => <Field label={label} hint="24-Stunden-Format, z. B. 08:42">{(id) => <Input id={id} value={t} onChange={(e) => set(e.target.value)} inputMode="numeric" maxLength={5} className="tnum w-28" />}</Field>;

const TESTS: FindingCategory[] = ['blutbild', 'gerinnung', 'blutgruppe', 'elektrolyte', 'ekg', 'echokardiografie', 'bildgebung'];
const Tests = ({ value, set }: { value: FindingCategory[]; set: (v: FindingCategory[]) => void }) => <fieldset><legend className="mb-1 text-[13px] font-medium">Untersuchungen</legend><div className="grid grid-cols-2 gap-x-4">{TESTS.map((t) => <Check key={t} checked={value.includes(t)} onChange={(v) => set(v ? [...value, t] : value.filter((x) => x !== t))}>{t === 'blutbild' ? 'Kontroll-Blutbild' : FINDING[t]}</Check>)}</div></fieldset>;

function Review({ c, d, close }: Body<'review'>) {
  const f = c.findings.find((x) => x.id === d.findingId)!, exec = useStore((s) => s.exec);
  const [mode, setMode] = useState<'ok' | 'mehr' | null>(null), [note, setNote] = useState(''), [tests, setTests] = useState<FindingCategory[]>([]);
  const canRequest = !c.events.some((e) => e.key === 'schnitt');
  const a = useSubmit(c, 'reviewFinding', { findingId: f.id, assessment: mode === 'ok' ? `Geprüft, für die Freigabe ausreichend${note ? `. ${note}` : ''}` : mode === 'mehr' ? `Geprüft, weitere Diagnostik erforderlich${note ? `. ${note}` : ''}` : '' }, () => {});
  const incomplete = mode === 'mehr' && (!tests.length || !note.trim());
  const [tried, setTried] = useState(false);
  const go = () => { setTried(true); if (!mode || incomplete) return; a.submit(); if (mode === 'mehr') exec(c.id, 'requestDiagnostics', { tests, reason: note }); close(); };
  return (
    <Modal title="Befund prüfen" sub={`${f.title} · eingegangen ${fmtTime(f.receivedAt)} Uhr · ${f.source}`} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={a.disabled} onClick={go}>{mode === 'mehr' ? 'Befund prüfen und Diagnostik anfordern' : 'Prüfung bestätigen'}</Button></Foot>}>
      <FindingValues f={f} />
      <Choice legend="Ihre ärztliche Bewertung" value={mode} onChange={setMode} options={[{ value: 'ok', label: 'Für die Freigabe ausreichend bewertet', hint: 'Der Befund gilt als geprüft. Die Freigabe muss danach gesondert erfolgen.' }, ...(canRequest ? [{ value: 'mehr' as const, label: 'Weitere Diagnostik erforderlich', hint: 'Die Chirurgie erhält eine Aufgabe zur Veranlassung.' }] : [])]} />
      {mode === 'mehr' && <Tests value={tests} set={setTests} />}
      <Reason label={mode === 'mehr' ? 'Begründung' : 'Anmerkung (optional)'} value={note} set={setNote} placeholder={mode === 'mehr' ? 'z. B. Hb-Abfall abklären, Verlauf kontrollieren' : ''} />
      {a.disabled ? a.note : tried && (!mode || incomplete) && <Notice tone="warn" title="Bitte ergänzen">{!mode ? 'Bitte eine Bewertung auswählen.' : 'Bitte mindestens eine Untersuchung und eine Begründung angeben.'}</Notice>}
    </Modal>
  );
}
function Request({ c, d, close }: Body<'request'>) {
  const [tests, setTests] = useState<FindingCategory[]>(d.preset ?? []), [reason, setReason] = useState(''); const s = useSubmit(c, 'requestDiagnostics', { tests, reason }, close);
  return <Modal title="Diagnostik anfordern" sub="Die Chirurgie erhält eine Aufgabe zur Veranlassung." onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Diagnostik anfordern</Button></Foot>}><Tests value={tests} set={setTests} /><Reason value={reason} set={setReason} />{s.note}</Modal>;
}
function ClearanceDlg({ c, d, close }: Body<'clearance'>) {
  const [mode, setMode] = useState<'ja' | 'nein'>('ja'), [seen, setSeen] = useState(false), [note, setNote] = useState(''), last = lastClearance(c, d.kind), now = useStore((s) => s.now);
  const s = useSubmit(c, 'clearance', { kind: d.kind, granted: mode === 'ja', note: note || undefined }, close); const [tried, setTried] = useState(false);
  const recent = last?.superseded ? c.findings.filter((f) => !last.basedOn.includes(f.id)) : [];
  return (
    <Modal title={last ? 'Freigabe erneut prüfen' : `${CLEARANCE[d.kind]}`} sub={`${c.patient.name} · ${c.procedure}`} onClose={close} footer={<Foot close={close}>{mode === 'ja' ? <Button variant="primary" disabled={s.disabled} onClick={() => { setTried(true); if (seen) s.submit(); }}>Freigabe bestätigen</Button> : <Button variant="danger" disabled={s.disabled} onClick={s.submit}>Freigabe nicht erteilen</Button>}</Foot>}>
      {last?.superseded && <Notice tone="warn" title={`Freigabe vom ${fmtStamp(last.sig.at, now)} Uhr ist überholt`}>Anlass: {last.superseded.reason} um {fmtTime(last.superseded.at)} Uhr. Die ursprüngliche Freigabe bleibt dokumentiert.</Notice>}
      {recent.length > 0 && <div><p className="mb-1 text-[13px] font-medium">Seit der letzten Freigabe hinzugekommen</p><div className="space-y-2">{recent.map((f) => <div key={f.id} className="rounded-ctl border border-line p-3"><p className="mb-1 font-medium">{f.title}</p><FindingValues f={f} compact />{f.review ? <p className="mt-1.5 text-[12.5px] text-muted">{f.review.assessment} · <SigLine sig={f.review} /></p> : <p className="mt-1 text-[12.5px] font-medium text-warn-ink">Nicht geprüft</p>}</div>)}</div></div>}
      {!recent.length && d.kind !== 'pflege' && <ul className="space-y-1 rounded-ctl bg-app p-3 text-[13px]">{getReadiness(c, useStore.getState().config).filter((i) => ['chir_einw', 'anae_einw', 'befunde'].includes(i.key)).map((i) => <li key={i.key}><span className="font-medium">{i.label}:</span> {i.detail}</li>)}<li><span className="font-medium">Risiken:</span> ASA {c.asa} · {c.airway} · {c.aspiration}</li></ul>}
      <Choice legend="Entscheidung" value={mode} onChange={setMode} options={[{ value: 'ja', label: 'Freigabe bestätigen' }, { value: 'nein', label: 'Freigabe nicht erteilen', hint: 'Begründung erforderlich. Alle beteiligten Teams werden informiert.' }]} />
      <Reason label={mode === 'nein' ? 'Begründung' : 'Anmerkung (optional)'} value={note} set={setNote} />
      {mode === 'ja' && <Check checked={seen} onChange={setSeen}>{d.kind === 'pflege' ? 'Ich habe die pflegerische Vorbereitung vollständig geprüft.' : 'Ich habe die aktuellen Befunde und Risiken geprüft und bewertet.'}</Check>}
      {s.note ?? (tried && !seen && mode === 'ja' && <Notice tone="warn">Bitte die eigene Prüfung bestätigen.</Notice>)}
    </Modal>
  );
}
function DeviationDlg({ c, d, close }: Body<'deviation'>) {
  const me = useMe(), config = useStore((s) => s.config), open = getReadiness(c, config).filter((i) => !['erfuellt', 'abweichung'].includes(i.status));
  const [key, setKey] = useState<ReadinessKey>(d.key ?? open[0]?.key ?? 'befunde'), [reason, setReason] = useState(''), [risk, setRisk] = useState(''), [measures, setM] = useState(''), [responsible, setR] = useState(me.name);
  const s = useSubmit(c, 'deviation', { key, reason, risk, measures, responsible }, close);
  return (
    <Modal title="Abweichung begründen" sub="Nur für dringliche Eingriffe und Notfälle. Die Voraussetzung gilt damit nicht als erfüllt." onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Abweichung dokumentieren</Button></Foot>}>
      <Field label="Voraussetzung">{(id) => <Select id={id} value={key} onChange={(e) => setKey(e.target.value as ReadinessKey)}>{(open.length ? open.map((i) => i.key) : [key]).map((k) => <option key={k} value={k}>{READINESS[k].label}</option>)}</Select>}</Field>
      <p className="rounded-ctl bg-app px-3 py-2 text-[13px]">{getReadiness(c, config).find((i) => i.key === key)?.detail}</p>
      <Reason value={reason} set={setReason} placeholder="Warum kann die Voraussetzung nicht abgewartet werden?" /><Reason label="Risikobewertung" value={risk} set={setRisk} /><Reason label="Maßnahmen zur Risikominderung" value={measures} set={setM} />
      <Field label="Verantwortliche Ärztin / verantwortlicher Arzt">{(id) => <Input id={id} value={responsible} onChange={(e) => setR(e.target.value)} />}</Field>
      <p className="text-[12.5px] text-muted">Eine Aufgabe zur Nachbearbeitung wird automatisch angelegt.</p>{s.note}
    </Modal>
  );
}
function Emergency({ c, close }: Body<'emergency'>) {
  const [reason, setReason] = useState(''); const s = useSubmit(c, 'activateEmergency', { reason }, close);
  return <Modal title="Notfallpfad aktivieren" sub="Für zeitkritische Versorgung, die nicht auf digitale Dokumentation warten kann" onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Notfallpfad aktivieren</Button></Foot>}>
    <ul className="list-disc space-y-1 pl-5 text-[13.5px]"><li>Fehlende digitale Bestätigungen halten den Ablauf nicht mehr auf.</li><li>Nicht durchgeführte Prüfungen bleiben als „Nicht bestätigt“ sichtbar und werden zur Nachdokumentation zugewiesen.</li><li>Dokumentierte Behandlungsablehnungen, Widerrufe und gemeldete Verwechslungen bleiben wirksam.</li></ul>
    <Reason label="Medizinische Begründung" value={reason} set={setReason} />{s.note}</Modal>;
}
function RefusalDlg({ c, close }: Body<'refusal'>) {
  const [scope, setScope] = useState<'eingriff' | 'massnahme'>('massnahme'), [subject, setS] = useState(''), [basis, setB] = useState(''); const s = useSubmit(c, 'recordRefusal', { scope, subject, basis }, close);
  return <Modal title="Behandlungsablehnung dokumentieren" onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Ablehnung dokumentieren</Button></Foot>}>
    <Choice legend="Umfang" value={scope} onChange={setScope} options={[{ value: 'massnahme', label: 'Einzelne Maßnahme', hint: 'Bleibt in allen Phasen und in der Übergabe sichtbar.' }, { value: 'eingriff', label: 'Gesamter Eingriff', hint: 'Stoppt den Ablauf, auch im Notfallpfad.' }]} />
    <Reason label="Gegenstand der Ablehnung" value={subject} set={setS} /><Reason label="Grundlage" value={basis} set={setB} placeholder="z. B. Patientenverfügung, mündliche Äußerung im Gespräch" />{s.note}</Modal>;
}
function Lift({ c, d, close }: Body<'liftRefusal'>) {
  const [basis, setB] = useState<'Patient:in hat die Ablehnung ausdrücklich widerrufen' | 'Ablehnung trifft auf die aktuelle Situation nicht zu' | null>(null), [note, setN] = useState(''); const s = useSubmit(c, 'liftRefusal', { id: d.id, basis: basis ?? '', note }, close);
  return <Modal title="Behandlungsablehnung neu bewerten" sub={c.refusals.find((r) => r.id === d.id)?.subject} onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Neubewertung dokumentieren</Button></Foot>}>
    <Notice tone="warn">Die Bewertung liegt in ärztlicher Verantwortung. PeriFlow prüft nicht, ob eine Ablehnung rechtlich oder medizinisch gilt.</Notice>
    <Choice legend="Grundlage" value={basis} onChange={setB} options={[{ value: 'Patient:in hat die Ablehnung ausdrücklich widerrufen', label: 'Patient:in hat die Ablehnung ausdrücklich widerrufen' }, { value: 'Ablehnung trifft auf die aktuelle Situation nicht zu', label: 'Ablehnung trifft auf die aktuelle Situation nicht zu' }]} /><Reason label="Erläuterung" value={note} set={setN} />{s.note}</Modal>;
}
function Withdraw({ c, d, close }: Body<'withdraw'>) {
  const [kind, setK] = useState<ConsentKind>(d.kind ?? 'chirurgisch'), [reason, setR] = useState(''); const s = useSubmit(c, 'withdrawConsent', { kind, reason }, close);
  return <Modal title="Widerruf der Einwilligung dokumentieren" sub="Stoppt den Ablauf sofort. Alle Teams werden informiert." onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Widerruf dokumentieren</Button></Foot>}><Choice legend="Einwilligung" value={kind} onChange={setK} options={[{ value: 'chirurgisch', label: 'Chirurgische Einwilligung' }, { value: 'anaesthesiologisch', label: 'Anästhesiologische Einwilligung' }]} /><Reason label="Äußerung der Patientin / des Patienten" value={reason} set={setR} />{s.note}</Modal>;
}
function Conflict({ c, d, close }: Body<'conflict'>) {
  const [v, setV] = useState(''); const s = useSubmit(c, 'resolveConflict', { key: d.key, resolution: v }, close);
  return <Modal title="Ressourcenkonflikt lösen" sub={c.resources.find((r) => r.key === d.key)?.detail} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Konflikt als gelöst dokumentieren</Button></Foot>}><Reason label="Lösung" value={v} set={setV} placeholder="z. B. Laparoskopieturm aus OP 04 zugeteilt" />{s.note}<p className="text-[12.5px] text-muted">Ist keine Lösung möglich, kann der Eingriff über „Weitere Aktionen“ verschoben werden.</p></Modal>;
}
function Postpone({ c, close }: Body<'postpone'>) {
  const iso = (t: number) => { const x = new Date(t); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const [date, setD] = useState(iso(c.start + 86_400_000)), [t, setT] = useState(fmtTime(c.start)), [reason, setR] = useState(''); const start = parseTime(t, new Date(`${date}T12:00`).getTime()) ?? NaN; const s = useSubmit(c, 'postpone', { start, reason }, close);
  return <Modal title="Eingriff verschieben" sub={`Bisher: ${fmtDate(c.start)}, ${fmtTime(c.start)} Uhr`} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Eingriff verschieben</Button></Foot>}><div className="flex gap-4"><Field label="Neues Datum">{(id) => <Input id={id} type="date" lang="de" value={date} onChange={(e) => setD(e.target.value)} />}</Field><TimeField label="Neue Uhrzeit" t={t} set={setT} /></div><Reason value={reason} set={setR} /><Notice tone="teal">Nüchternheit und Ressourcen müssen nach der Verschiebung erneut geprüft werden.</Notice>{s.note}</Modal>;
}
function Cancel({ c, close }: Body<'cancel'>) { const [reason, setR] = useState(''); const s = useSubmit(c, 'cancel', { reason }, close); return <Modal title="Eingriff absagen" sub="Der Fall bleibt mit vollständigem Verlauf erhalten." onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Eingriff absagen</Button></Foot>}><Reason value={reason} set={setR} />{s.note}</Modal>; }
function UrgencyDlg({ c, close }: Body<'urgency'>) { const [u, setU] = useState<Urgency>(c.urgency), [reason, setR] = useState(''); const s = useSubmit(c, 'reprioritize', { urgency: u, reason }, close); return <Modal title="Dringlichkeit ändern" onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Dringlichkeit ändern</Button></Foot>}><Choice legend="Neue Dringlichkeit" value={u} onChange={setU} options={(Object.keys(URGENCY) as Urgency[]).map((k) => ({ value: k, label: URGENCY[k] }))} /><Reason value={reason} set={setR} />{s.note}</Modal>; }

function DiscrepancyDlg({ c, d, close }: Body<'discrepancy'>) { const [note, setN] = useState(''); const s = useSubmit(c, 'reportDiscrepancy', { list: d.list, item: d.item, note }, close); return <Modal title="Abweichung melden" sub={`${CHECKLISTS[d.list].title}: ${itemDef(d.list, d.item).label}`} onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Abweichung melden</Button></Foot>}><Reason label="Beschreibung" value={note} set={setN} /><Notice tone="warn">Der reguläre Ablauf wird angehalten. Chirurgie, Anästhesie, OP-Pflege und OP-Koordination werden informiert.</Notice>{s.note}</Modal>; }
function Resolve({ c, d, close }: Body<'resolve'>) { const [v, setV] = useState(''); const s = useSubmit(c, 'resolveDiscrepancy', { list: d.list, item: d.item, resolution: v }, close); const x = c.checklists[d.list]!.entries[d.item].discrepancies.at(-1)!; return <Modal title="Abweichung klären" sub={`${CHECKLISTS[d.list].title}: ${itemDef(d.list, d.item).label}`} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Klärung dokumentieren</Button></Foot>}><div className="rounded-ctl bg-crit-bg px-3 py-2 text-[13px]"><p className="font-medium text-crit-ink">{x.note}</p><SigLine sig={x.reported} prefix="Gemeldet" /></div><Reason label="Klärung und Ergebnis" value={v} set={setV} /><p className="text-[12.5px] text-muted">Der Punkt muss danach erneut aktiv bestätigt werden.</p>{s.note}</Modal>; }

const ROLE_CATS: Partial<Record<string, EventCategory[]>> = { chirurgie: ['chirurgie', 'zeitpunkt', 'ereignis', 'komplikation'], anaesthesie: ['anaesthesie', 'medikament', 'monitoring', 'zeitpunkt', 'ereignis', 'komplikation'], op_pflege: ['pflege', 'zeitpunkt', 'ereignis', 'komplikation'], aufwachraum: ['verlauf', 'medikament', 'monitoring', 'ereignis', 'komplikation'] };
function EventDlg({ c, d, close }: Body<'event'>) {
  const me = useMe(), old = c.events.find((e) => e.id === d.correct), tm = useTime(), cats = ROLE_CATS[me.role] ?? (Object.keys(EVENT) as EventCategory[]);
  const [cat, setCat] = useState<EventCategory>(old?.category ?? d.preset?.category ?? cats[0]), [title, setTitle] = useState(old?.title ?? d.preset?.title ?? ''), [note, setNote] = useState(old?.note ?? d.preset?.note ?? ''), [reason, setR] = useState(''), [t, setT] = useState(old ? fmtTime(old.eventTime) : tm.t);
  const now = useStore((s) => s.now), eventTime = parseTime(t, old?.eventTime ?? now) ?? NaN;
  const a = useSubmit(c, 'addEvent', { key: d.preset?.key, category: cat, title, note, eventTime }, close), b = useSubmit(c, 'correctEvent', { id: d.correct ?? '', title, note, eventTime, reason }, close), s = old ? b : a;
  const unreleased = d.preset?.key === 'schnitt' && !c.gates.some((g) => g.gate === 'timeout');
  return (
    <Modal title={old ? 'Ereignis korrigieren' : 'Ereignis dokumentieren'} sub={old ? 'Der ursprüngliche Eintrag bleibt sichtbar.' : `Dokumentationszeit: ${fmtTime(now)} Uhr`} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>{old ? 'Korrektur speichern' : 'Ereignis dokumentieren'}</Button></Foot>}>
      {unreleased && <Notice tone="crit" title="Es liegt kein bestätigtes Time-out vor">Dies ist die Dokumentation eines bereits erfolgten Schnitts, keine Freigabe. Die Abweichung wird gekennzeichnet und zur Klärung zugewiesen.</Notice>}
      <div className="grid grid-cols-[1fr_auto] gap-4"><Field label="Kategorie">{(id) => <Select id={id} value={cat} disabled={!!old || !!d.preset?.key} onChange={(e) => setCat(e.target.value as EventCategory)}>{[...new Set([cat, ...cats])].map((k) => <option key={k} value={k}>{EVENT[k]}</option>)}</Select>}</Field><TimeField label="Ereigniszeit" t={t} set={setT} /></div>
      <Field label="Bezeichnung">{(id) => <Input id={id} value={title} onChange={(e) => setTitle(e.target.value)} />}</Field>
      <Reason label="Details (optional)" value={note} set={setNote} />{old && <Reason label="Korrekturgrund" value={reason} set={setR} />}{s.note}
    </Modal>
  );
}
function Retro({ c, d, close }: Body<'retro'>) {
  const config = useStore((s) => s.config), tm = useTime(), [reason, setR] = useState(''), g = GATES[d.gate], miss = gateMissing(c, d.gate, config); const s = useSubmit(c, 'gate', { gate: d.gate, retro: { performedAt: tm.ms, reason } }, close);
  return <Modal title="Nachträglich dokumentieren" sub={g.fact} onClose={close} footer={<Foot close={close}><Button variant="danger" disabled={s.disabled} onClick={s.submit}>Tatsache dokumentieren</Button></Foot>}>
    <Notice tone="warn" title="Keine nachträgliche Freigabe">Hier wird festgehalten, was tatsächlich geschehen ist. „{g.label}“ gilt damit nicht als erfolgt.</Notice>
    <TimeField label="Tatsächlicher Zeitpunkt" t={tm.t} set={tm.setT} /><Reason value={reason} set={setR} placeholder="Warum lag vorher keine Freigabe vor?" />
    {miss.length > 0 && <div className="text-[13px]"><p className="font-medium">Bleibt als „Nicht bestätigt“ sichtbar und wird zugewiesen:</p><ul className="mt-1 list-disc pl-5 text-muted">{miss.slice(0, 6).map((m) => <li key={m.key}>{m.label} ({ROLE[m.role]})</li>)}{miss.length > 6 && <li>und {miss.length - 6} weitere</li>}</ul></div>}{s.note}</Modal>;
}
function FollowUpDlg({ c, d, close }: Body<'followup'>) {
  const f = c.followUps.find((x) => x.id === d.id)!, tm = useTime(), [o, setO] = useState<'durchgefuehrt' | 'nicht_durchgefuehrt' | null>(null), [note, setN] = useState(''), [tried, setTried] = useState(false);
  const s = useSubmit(c, 'resolveFollowUp', { id: d.id, outcome: o ?? 'nicht_durchgefuehrt', performedAt: o === 'durchgefuehrt' ? tm.ms : undefined, note }, close);
  return <Modal title="Nachdokumentation" sub={f.title} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={() => { setTried(true); if (o) s.submit(); }}>Nachdokumentation abschließen</Button></Foot>}>
    <p className="text-[13px] text-muted">{f.context}</p>
    <Choice legend="Was ist tatsächlich geschehen?" value={o} onChange={setO} options={[{ value: 'durchgefuehrt', label: 'Durchgeführt, aber nicht rechtzeitig dokumentiert' }, { value: 'nicht_durchgefuehrt', label: 'Nicht durchgeführt' }]} />
    {o === 'durchgefuehrt' && <TimeField label="Durchgeführt um" t={tm.t} set={tm.setT} />}<Reason label="Erläuterung" value={note} set={setN} />{s.note ?? (tried && !o && <Notice tone="warn">Bitte eine Angabe auswählen.</Notice>)}</Modal>;
}
const KINDS: PostopOrder['kind'][] = ['Medikation', 'Überwachung', 'Mobilisation', 'Diagnostik', 'Ernährung', 'Kontrolle'];
const DEST = Object.keys(DESTINATION) as Destination[];
function Procedure({ c, close }: Body<'procedure'>) {
  const [procedure, setP] = useState(c.performed?.procedure ?? c.procedure), [dev, setDev] = useState(c.performed?.deviationNote ?? ''), [orders, setO] = useState<PostopOrder[]>(c.performed?.orders ?? c.demo.orders), [dest, setD] = useState<Destination>(c.performed?.destination ?? c.demo.destination), [seen, setSeen] = useState(false), [tried, setT] = useState(false);
  const s = useSubmit(c, 'documentProcedure', { procedure, deviationNote: dev || undefined, orders, destination: dest }, close); const upd = (i: number, x: Partial<PostopOrder>) => setO(orders.map((o, j) => (j === i ? { ...o, ...x } : o)));
  return <Modal wide title="Eingriff und Anordnungen dokumentieren" onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={() => { setT(true); if (seen) s.submit(); }}>Eingriff und Anordnungen bestätigen</Button></Foot>}>
    <Field label="Tatsächlich durchgeführter Eingriff" hint="Aus der Planung übernommen. Bitte bei Abweichung anpassen.">{(id) => <Input id={id} value={procedure} onChange={(e) => setP(e.target.value)} />}</Field>
    {procedure.trim() !== c.procedure && <Reason label="Begründung der Abweichung vom geplanten Eingriff" value={dev} set={setDev} />}
    <fieldset><legend className="mb-1 text-[13px] font-medium">Postoperative Anordnungen <span className="font-normal text-muted">(Vorlage der Fachabteilung)</span></legend><div className="space-y-1.5">{orders.map((o, i) => <div key={o.id} className="flex gap-2"><Select aria-label="Art der Anordnung" className="w-40" value={o.kind} onChange={(e) => upd(i, { kind: e.target.value as PostopOrder['kind'] })}>{KINDS.map((k) => <option key={k}>{k}</option>)}</Select><Input aria-label="Anordnung" value={o.text} onChange={(e) => upd(i, { text: e.target.value })} /><Button variant="ghost" size="sm" className="h-9" onClick={() => setO(orders.filter((_, j) => j !== i))}>Entfernen</Button></div>)}</div><Button size="sm" className="mt-2" onClick={() => setO([...orders, { id: `x${Date.now()}`, kind: 'Kontrolle', text: '' }])}>Anordnung hinzufügen</Button></fieldset>
    <Field label="Geplantes Verlegungsziel">{(id) => <Select id={id} value={dest} onChange={(e) => setD(e.target.value as Destination)}>{DEST.map((k) => <option key={k} value={k}>{DESTINATION[k]}</option>)}</Select>}</Field>
    <Check checked={seen} onChange={setSeen}>Ich habe den dokumentierten Eingriff und alle Anordnungen geprüft.</Check>{s.note ?? (tried && !seen && <Notice tone="warn">Bitte die Prüfung bestätigen.</Notice>)}</Modal>;
}
function Emergence({ c, close }: Body<'emergence'>) {
  const [st, setS] = useState<'extubiert' | 'beatmet' | 'spontan' | null>(null), [note, setN] = useState(''), [tried, setT] = useState(false); const s = useSubmit(c, 'emergence', { status: st ?? 'extubiert', note: note || undefined }, close);
  return <Modal title="Ausleitung dokumentieren" onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={() => { setT(true); if (st) s.submit(); }}>Status dokumentieren</Button></Foot>}><Choice legend="Atemweg und Beatmung" value={st} onChange={setS} options={[{ value: 'extubiert', label: 'Extubiert, ausreichende Spontanatmung' }, { value: 'beatmet', label: 'Weiter beatmet', hint: 'Das Verlegungsziel muss neu geprüft werden.' }, { value: 'spontan', label: 'Durchgehend spontan atmend (Regionalanästhesie)' }]} /><Reason label="Anmerkung (optional)" value={note} set={setN} />{s.note ?? (tried && !st && <Notice tone="warn">Bitte einen Status auswählen.</Notice>)}</Modal>;
}
function HandoverDlg({ c, close }: Body<'handover'>) {
  const planned = c.performed?.destination ?? 'aufwachraum', [dest, setD] = useState<Destination>(planned), [reason, setR] = useState(''), [note, setN] = useState(''); const s = useSubmit(c, 'prepareHandover', { destination: dest, reason: dest !== planned ? reason : undefined, note: note || undefined }, close);
  return <Modal wide title="Übergabe vorbereiten" sub="Entwurf aus vorhandener Dokumentation. Bitte prüfen und ergänzen." onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Entwurf prüfen und bereitstellen</Button></Foot>}>
    <div className="grid grid-cols-2 gap-3">{handoverSections(c).map((x) => <div key={x.key} className="rounded-ctl border border-line p-3 last:col-span-2"><p className="text-[13px] font-semibold">{x.title}</p><ul className="mt-1 space-y-0.5 text-[12.5px] text-muted">{x.lines.map((l) => <li key={l}>{l}</li>)}</ul></div>)}</div>
    <Field label="Bestätigtes Verlegungsziel" hint={`Chirurgisch geplant: ${DESTINATION[planned]}`}>{(id) => <Select id={id} value={dest} onChange={(e) => setD(e.target.value as Destination)}>{DEST.map((k) => <option key={k} value={k}>{DESTINATION[k]}</option>)}</Select>}</Field>
    {dest !== planned && <Reason label="Begründung der Zieländerung" value={reason} set={setR} />}<Reason label="Ergänzung der Anästhesie (optional)" value={note} set={setN} />{s.note}</Modal>;
}
function Amend({ c, d, close }: Body<'amend'>) { const [text, setT] = useState(''); const s = useSubmit(c, 'amendReport', { kind: d.kind, text }, close); return <Modal title="Nachtrag erfassen" sub="Der finalisierte Bericht bleibt unverändert." onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Nachtrag speichern</Button></Foot>}><Reason label="Nachtrag" value={text} set={setT} />{s.note}</Modal>; }
function Close({ c, close }: Body<'close'>) { const s = useSubmit(c, 'closeCase', {}, close); return <Modal title="Fall abschließen" sub={`${c.patient.name} · ${c.caseNo}`} onClose={close} footer={<Foot close={close}><Button variant="primary" disabled={s.disabled} onClick={s.submit}>Fall abschließen</Button></Foot>}><p className="text-[13.5px]">Der administrative Fall wird abgeschlossen. Die weitere klinische Versorgung läuft unabhängig davon weiter. Ergänzungen sind danach nur als Nachtrag möglich.</p>{!closureMissing(c).length && <Notice tone="ok" title="Alle Voraussetzungen erfüllt">Übergabe bestätigt, OP-Bericht und Anästhesieprotokoll finalisiert.</Notice>}{s.note}</Modal>; }

const MAP: { [K in Dlg['t']]: (p: Body<K>) => ReactNode } = { review: Review, request: Request, clearance: ClearanceDlg, deviation: DeviationDlg, emergency: Emergency, refusal: RefusalDlg, liftRefusal: Lift, withdraw: Withdraw, conflict: Conflict, postpone: Postpone, cancel: Cancel, urgency: UrgencyDlg, discrepancy: DiscrepancyDlg, resolve: Resolve, event: EventDlg, retro: Retro, followup: FollowUpDlg, procedure: Procedure, emergence: Emergence, handover: HandoverDlg, amend: Amend, close: Close };
export function Dialogs({ c }: { c: SurgicalCase }) {
  const { dlg, close } = useDialog(); if (!dlg) return null;
  const C = MAP[dlg.t] as (p: { c: SurgicalCase; d: Dlg; close: () => void }) => ReactNode;
  return <C key={JSON.stringify(dlg)} c={c} d={dlg} close={close} />;
}
