// Derived state: readiness, gates, tasks. Pure functions, nothing here is stored.
import { CHECKLISTS, checklistPhase, checklistRole, entryOf, getRun, itemDef, itemOk, runComplete, runProgress } from './checklists';
import { hasEvent } from './events';
import { CLEARANCE, FINDING, fmtTime, GATES, ROLE, STATUS } from './labels';
import type { ChecklistKey, Clearance, ClearanceKind, Config, Gate, ItemStatus, Missing, Phase, ReadinessKey, Refusal, Role, Sig, SurgicalCase } from './types';

export interface ReadinessItem { key: ReadinessKey; label: string; role: Role; status: ItemStatus; detail: string; sig?: Sig }

export const lastClearance = (c: SurgicalCase, k: ClearanceKind): Clearance | undefined => [...c.clearances].reverse().find((x) => x.kind === k);
export const clearanceValid = (c: SurgicalCase, k: ClearanceKind) => { const l = lastClearance(c, k); return !!l && l.granted && !l.superseded; };
export const openRequests = (c: SurgicalCase) => c.requests.filter((r) => !r.resultAt);
export const unreviewed = (c: SurgicalCase) => c.findings.filter((f) => !f.review);
export const missingFindings = (c: SurgicalCase) => c.requiredFindings.filter((k) => !c.findings.some((f) => f.category === k));
export const activeRefusals = (c: SurgicalCase): Refusal[] => c.refusals.filter((r) => !r.lifted);
export const deviationFor = (c: SurgicalCase, k: ReadinessKey) => c.deviations.find((d) => d.key === k);
export const gateRecord = (c: SurgicalCase, g: Gate) => c.gates.find((x) => x.gate === g);
export const incisionDone = (c: SurgicalCase) => hasEvent(c, 'schnitt');
export const openFollowUps = (c: SurgicalCase) => c.followUps.filter((f) => !f.resolution);

export const READINESS: Record<ReadinessKey, { label: string; role: Role }> = {
  chir_einw: { label: 'Chirurgische Einwilligung', role: 'chirurgie' },
  anae_einw: { label: 'Anästhesiologische Einwilligung', role: 'anaesthesie' },
  befunde: { label: 'Diagnostische Befunde', role: 'anaesthesie' },
  station: { label: 'Ärztliche Stationsfreigabe', role: 'stationsarzt' },
  pflege: { label: 'Pflegerische Vorbereitung', role: 'stationspflege' },
  ressourcen: { label: 'Ressourcenverfügbarkeit', role: 'op_koordination' },
  anae_freigabe: { label: 'Anästhesiologische Freigabe', role: 'anaesthesie' },
};
const KEYS = Object.keys(READINESS) as ReadinessKey[];

function rawStatus(c: SurgicalCase, key: ReadinessKey, config: Config): { status: ItemStatus; detail: string; sig?: Sig } {
  switch (key) {
    case 'chir_einw': case 'anae_einw': {
      const refused = key === 'chir_einw' && activeRefusals(c).find((r) => r.scope === 'eingriff');
      if (refused) return { status: 'blockiert', detail: `Behandlungsablehnung dokumentiert: ${refused.subject}`, sig: refused.sig };
      const x = c.consents[key === 'chir_einw' ? 'chirurgisch' : 'anaesthesiologisch'];
      if (x.status === 'widerrufen') return { status: 'blockiert', detail: `Einwilligung widerrufen: ${x.note ?? ''}`, sig: x.sig };
      return x.status === 'erteilt' ? { status: 'erfuellt', detail: 'Aufklärung und Einwilligung dokumentiert', sig: x.sig } : { status: 'offen', detail: 'Aufklärungsgespräch noch nicht dokumentiert' };
    }
    case 'befunde': {
      const un = unreviewed(c), req = openRequests(c), miss = missingFindings(c);
      if (un.length) return { status: 'pruefung', detail: `${un.length === 1 ? 'Neuer Befund' : `${un.length} neue Befunde`} nicht geprüft: ${un.map((f) => f.title).join(', ')}` };
      if (req.length) return { status: 'in_bearbeitung', detail: `${req.some((r) => !r.arranged) ? 'Diagnostik angefordert' : 'Ergebnis ausstehend'}: ${req.flatMap((r) => r.tests).map((t) => FINDING[t]).join(', ')}`, sig: req[0].arranged ?? req[0].requested };
      if (miss.length) return { status: 'offen', detail: `Fehlt: ${miss.map((m) => FINDING[m]).join(', ')}` };
      const last = [...c.findings].sort((a, b) => b.review!.at - a.review!.at)[0];
      return { status: 'erfuellt', detail: `${c.findings.length} Befunde vorliegend und geprüft`, sig: last?.review ?? undefined };
    }
    case 'station': case 'pflege': case 'anae_freigabe': {
      const kind = key === 'anae_freigabe' ? 'anaesthesie' : key;
      const l = lastClearance(c, kind);
      if (l?.superseded) return { status: 'pruefung', detail: `Erteilt ${fmtTime(l.sig.at)} · überholt durch ${l.superseded.reason} (${fmtTime(l.superseded.at)})`, sig: l.sig };
      if (l && !l.granted) return { status: 'blockiert', detail: `Freigabe nicht erteilt: ${l.note}`, sig: l.sig };
      if (l) return { status: 'erfuellt', detail: l.note || 'Freigabe erteilt', sig: l.sig };
      if (kind === 'anaesthesie') return { status: 'offen', detail: 'Freigabe noch nicht erteilt' };
      const p = runProgress(getRun(c, kind, config));
      if (p.issues) return { status: 'pruefung', detail: `${p.issues} Abweichung gemeldet, ${p.done} von ${p.total} Punkten bestätigt` };
      return p.done ? { status: 'in_bearbeitung', detail: `${p.done} von ${p.total} Punkten bestätigt` } : { status: 'offen', detail: 'Prüfung noch nicht begonnen' };
    }
    case 'ressourcen': {
      const conflict = c.resources.find((r) => r.status === 'konflikt');
      if (conflict) return { status: 'blockiert', detail: `Konflikt: ${conflict.label} – ${conflict.detail}` };
      const open = c.resources.filter((r) => r.status === 'offen');
      if (open.length) return { status: open.length === c.resources.length ? 'offen' : 'in_bearbeitung', detail: `Noch zu bestätigen: ${open.map((r) => r.label).join(', ')}` };
      return { status: 'erfuellt', detail: 'Personal, Saal, Geräte und Bett bestätigt', sig: c.resources.map((r) => r.sig!).sort((a, b) => b.at - a.at)[0] };
    }
  }
}

export const getReadiness = (c: SurgicalCase, config: Config): ReadinessItem[] => KEYS.map((key) => {
  const raw = rawStatus(c, key, config); const d = deviationFor(c, key);
  // A deviation covers a gap. It never hides an unreviewed finding, a refusal or a withdrawn consent.
  const covered = d && raw.status !== 'erfuellt' && raw.status !== 'blockiert' && !(key === 'befunde' && unreviewed(c).length);
  return { key, ...READINESS[key], ...raw, ...(covered ? { status: 'abweichung' as const, detail: `${raw.detail} · Begründung: ${d.reason}`, sig: d.sig } : {}) };
});
export const satisfied = (s: ItemStatus) => s === 'erfuellt' || s === 'abweichung' || s === 'nicht_zutreffend';
export const readinessSummary = (c: SurgicalCase, config: Config) => {
  const items = getReadiness(c, config);
  const done = items.filter((i) => i.status === 'erfuellt').length, dev = items.filter((i) => i.status === 'abweichung').length;
  const has = (s: ItemStatus) => items.some((i) => i.status === s);
  const label = has('blockiert') ? 'Blockiert' : has('pruefung') ? 'Prüfung erforderlich' : done + dev < items.length ? 'Unvollständig' : dev ? 'Bereit mit Abweichung' : 'Bereit';
  const status: ItemStatus = has('blockiert') ? 'blockiert' : has('pruefung') ? 'pruefung' : done + dev < items.length ? 'offen' : dev ? 'abweichung' : 'erfuellt';
  return { items, done, dev, total: items.length, ready: done + dev === items.length, label, status };
};

/** Discrepancies currently reported and not resolved. */
const reportedDiscrepancies = (c: SurgicalCase) =>
  (Object.keys(c.checklists) as ChecklistKey[]).flatMap((list) => {
    const run = c.checklists[list]!;
    if (list === 'pflege' && deviationFor(c, 'pflege')) return run.itemIds.filter((i) => itemDef(list, i).identity && entryOf(run, i).status === 'abweichung').map((item) => ({ list, item }));
    return run.itemIds.filter((i) => entryOf(run, i).status === 'abweichung').map((item) => ({ list, item }));
  });

/** After a phase has ended, ordinary items continue as follow-up tasks. Identity, procedure and site stay open. */
export const openDiscrepancies = (c: SurgicalCase) => reportedDiscrepancies(c).filter((d) => c.phase <= checklistPhase[d.list] || itemDef(d.list, d.item).identity);

/**
 * Known contradictions, as opposed to missing documentation.
 * They stop approval on every pathway, including the emergency pathway.
 */
export function hardStops(c: SurgicalCase): string[] {
  if (incisionDone(c)) return [];
  const out = activeRefusals(c).filter((r) => r.scope === 'eingriff').map((r) => `Behandlungsablehnung dokumentiert: ${r.subject}. Der Notfallpfad hebt sie nicht auf.`);
  if (c.consents.chirurgisch.status === 'widerrufen') out.push('Chirurgische Einwilligung wurde widerrufen.');
  if (c.consents.anaesthesiologisch.status === 'widerrufen') out.push('Anästhesiologische Einwilligung wurde widerrufen.');
  for (const { list, item } of openDiscrepancies(c)) if (itemDef(list, item).identity) out.push(`Gemeldete Abweichung ungeklärt: ${itemDef(list, item).label} (${CHECKLISTS[list].title}).`);
  return out;
}

const checklistMissing = (c: SurgicalCase, k: ChecklistKey, config: Config): Missing[] => {
  const run = getRun(c, k, config);
  return run.itemIds.filter((i) => !itemOk(run, i)).map((i) => ({
    key: `${k}.${i}`, role: checklistRole(k, config),
    label: `${CHECKLISTS[k].title}: ${itemDef(k, i).label}${entryOf(run, i).status === 'abweichung' ? ' (Abweichung gemeldet)' : ''}`,
  }));
};
/** Changes after phase 2 that make the anesthesia clearance outdated. */
const outdatedClearance = (c: SurgicalCase): Missing[] => {
  const out: Missing[] = unreviewed(c).map((f) => ({ key: `befund.${f.id}`, role: 'anaesthesie', label: `Neuer Befund nicht geprüft: ${f.title}` }));
  if (lastClearance(c, 'anaesthesie')?.superseded) out.push({ key: 'anae_freigabe', role: 'anaesthesie', label: 'Anästhesiologische Freigabe erneut prüfen' });
  return out;
};

export function gateMissing(c: SurgicalCase, gate: Gate, config: Config): Missing[] {
  const ev = (key: string, label: string, role: Role): Missing[] => (hasEvent(c, key) ? [] : [{ key, label, role }]);
  const prior = (g: Gate): Missing[] => (gateRecord(c, g) ? [] : [{ key: g, label: `${GATES[g].label}: noch nicht erfolgt`, role: GATES[g].role(config) }]);
  switch (gate) {
    case 'termin': return c.resources.filter((r) => r.status !== 'verfuegbar').map((r) => ({ key: `res.${r.key}`, role: 'op_koordination', label: `${r.label}: ${r.status === 'konflikt' ? 'Konflikt' : 'nicht bestätigt'}` }));
    case 'freigabe_op': return getReadiness(c, config).filter((i) => !satisfied(i.status)).map((i) => ({ key: i.key, role: i.role, label: `${i.label}: ${STATUS[i.status]}` }));
    case 'bereitschaft': return [
      ...(c.arrival ? [] : [{ key: 'arrival', role: 'op_pflege' as const, label: 'Übernahme im OP nicht bestätigt' }]),
      ...checklistMissing(c, 'signin1', config), ...checklistMissing(c, 'signin2', config), ...outdatedClearance(c)];
    case 'op_start': return [...ev('monitoring', 'Monitoring nicht dokumentiert', 'anaesthesie'), ...ev('einleitung', 'Narkoseeinleitung nicht dokumentiert', 'anaesthesie'), ...outdatedClearance(c)];
    case 'timeout': return [...prior('op_start'), ...checklistMissing(c, 'timeout', config), ...outdatedClearance(c)];
    case 'abschluss': return ev('schnitt', 'Schnitt nicht dokumentiert', 'chirurgie');
    case 'signout': return [...checklistMissing(c, 'abschluss', config), ...(c.performed ? [] : [{ key: 'performed', role: 'chirurgie' as const, label: 'Durchgeführter Eingriff und Anordnungen fehlen' }])];
    case 'verlegung': return [...prior('signout'), ...(c.emergence ? [] : [{ key: 'emergence', role: 'anaesthesie' as const, label: 'Ausleitung oder Beatmungsstatus nicht dokumentiert' }])];
  }
}

export interface Task { id: string; title: string; detail: string; role: Role; phase: Phase; kind: 'schritt' | 'klaerung' | 'nachdokumentation'; due?: number; section?: string }

export function deriveTasks(c: SurgicalCase, config: Config): Task[] {
  if (c.closed || c.scheduling === 'abgesagt') return [];
  const out: Task[] = []; const before = c.phase <= 3 ? c.start : undefined;
  const add = (id: string, title: string, detail: string, role: Role, phase: Phase = c.phase, kind: Task['kind'] = 'schritt', section?: string) => out.push({ id, title, detail, role, phase, kind, section, due: phase <= 3 ? before : undefined });

  for (const r of activeRefusals(c).filter((x) => x.scope === 'eingriff')) add(`ref.${r.id}`, 'Behandlungsablehnung klären', r.subject, 'chirurgie', 2, 'klaerung');
  for (const { list, item } of openDiscrepancies(c)) add(`dis.${list}.${item}`, `Abweichung klären: ${itemDef(list, item).label}`, c.checklists[list]!.entries[item].discrepancies.at(-1)!.note, checklistRole(list, config), checklistPhase[list], 'klaerung');

  if (c.phase === 1) {
    for (const r of c.resources) if (r.status !== 'verfuegbar') add(`res.${r.key}`, r.status === 'konflikt' ? `Ressourcenkonflikt lösen: ${r.label}` : `${r.label} bestätigen`, r.detail, 'op_koordination', 1, r.status === 'konflikt' ? 'klaerung' : 'schritt');
    if (!gateMissing(c, 'termin', config).length) add('g.termin', GATES.termin.label, 'Alle Ressourcen sind bestätigt', 'op_koordination');
  }
  if (!incisionDone(c)) {
    for (const f of unreviewed(c)) add(`rev.${f.id}`, `Befund prüfen: ${f.title}`, `Eingegangen ${fmtTime(f.receivedAt)}, nicht geprüft`, 'anaesthesie', 2, 'klaerung');
    for (const r of openRequests(c)) if (!r.arranged) add(`req.${r.id}`, 'Diagnostik veranlassen', `${r.tests.map((t) => FINDING[t]).join(', ')} · angefordert von ${r.requested.name}`, 'chirurgie', 2, 'klaerung');
  } else for (const f of unreviewed(c)) add(`rev.${f.id}`, `Befund zur Kenntnis nehmen: ${f.title}`, `Eingegangen ${fmtTime(f.receivedAt)}, nach Schnitt`, 'anaesthesie', c.phase, 'klaerung', 'befunde');

  if (c.phase === 2) {
    const items = getReadiness(c, config);
    for (const i of items) {
      if (satisfied(i.status)) continue;
      if (i.key === 'befunde') { if (i.status === 'offen') add('it.befunde', 'Fehlenden Befund klären', i.detail, 'anaesthesie', 2, 'klaerung'); continue; }
      const verb = i.status === 'pruefung' && ['station', 'anae_freigabe'].includes(i.key) ? `${i.label} erneut prüfen` : i.key === 'anae_freigabe' || i.key === 'station' ? `${i.label} erteilen` : i.key === 'pflege' ? 'Pflegerische Vorbereitung abschließen' : i.key === 'ressourcen' ? 'Ressourcen bestätigen' : `${i.label} dokumentieren`;
      add(`it.${i.key}`, verb, i.detail, i.role, 2, i.status === 'pruefung' || i.status === 'blockiert' ? 'klaerung' : 'schritt');
    }
    if (items.every((i) => satisfied(i.status))) add('g.freigabe_op', GATES.freigabe_op.label, 'Alle Voraussetzungen sind erfüllt oder begründet', 'stationspflege');
  }
  if (c.phase === 3 || c.phase === 4) if (lastClearance(c, 'anaesthesie')?.superseded && !incisionDone(c)) add('it.anae_freigabe', 'Anästhesiologische Freigabe erneut prüfen', 'Neuer Befund nach Freigabe', 'anaesthesie', 2, 'klaerung');
  if (c.phase === 3) {
    if (!c.arrival) add('arrival', 'Patient:in im OP übernehmen', 'Transport abgeschlossen, Übernahme bestätigen', 'op_pflege');
    for (const k of ['signin1', 'signin2'] as const) { const p = runProgress(getRun(c, k, config)); if (p.done + p.issues < p.total) add(k, `${CHECKLISTS[k].title} durchführen`, `${p.done} von ${p.total} Punkten bestätigt`, checklistRole(k, config)); }
    if (!gateMissing(c, 'bereitschaft', config).length) add('g.bereitschaft', GATES.bereitschaft.label, 'Beide Sign-in-Stufen sind vollständig', 'anaesthesie');
  }
  if (c.phase === 4) {
    if (!gateRecord(c, 'op_start')) {
      if (!hasEvent(c, 'monitoring')) add('ev.monitoring', 'Monitoring dokumentieren', 'Basismonitoring anlegen und dokumentieren', 'anaesthesie');
      if (!hasEvent(c, 'einleitung')) add('ev.einleitung', 'Narkoseeinleitung dokumentieren', c.anaesthesiaType, 'anaesthesie');
      if (!gateMissing(c, 'op_start', config).length) add('g.op_start', GATES.op_start.label, 'Monitoring und Einleitung sind dokumentiert', 'anaesthesie');
    }
    if (!incisionDone(c)) {
      if (!gateRecord(c, 'timeout')) { const p = runProgress(getRun(c, 'timeout', config)); add('timeout', p.done === p.total ? GATES.timeout.label : 'Team-Time-out durchführen', `${p.done} von ${p.total} Punkten bestätigt`, 'op_pflege'); }
      else add('ev.schnitt', 'Schnitt dokumentieren', 'Schnitt ist freigegeben', 'chirurgie');
    } else add('g.abschluss', GATES.abschluss.label, 'Sobald der Eingriff sich dem Ende nähert', 'chirurgie');
  }
  if (c.phase === 5) {
    const p = runProgress(getRun(c, 'abschluss', config));
    if (!gateRecord(c, 'signout')) {
      if (p.done + p.issues < p.total) add('abschluss', 'Abschlusskontrolle durchführen', `${p.done} von ${p.total} Punkten bestätigt`, 'op_pflege');
      if (!c.performed) add('performed', 'Eingriff und Anordnungen dokumentieren', 'Durchgeführter Eingriff, Anordnungen, Verlegungsziel', 'chirurgie');
      if (!gateMissing(c, 'signout', config).length) add('g.signout', GATES.signout.label, 'Alle Kontrollen und Anordnungen liegen vor', 'op_pflege');
    }
    if (!c.emergence) add('emergence', 'Ausleitung dokumentieren', 'Atemweg und Beatmungsstatus', 'anaesthesie');
    if (!gateMissing(c, 'verlegung', config).length) add('g.verlegung', GATES.verlegung.label, 'Sign-out bestätigt', 'anaesthesie');
  }
  if (c.phase === 6) {
    if (!c.handover) add('ho.prep', 'Übergabe vorbereiten', 'Entwurf aus vorhandener Dokumentation prüfen', 'anaesthesie');
    else if (!c.handover.accepted) add('ho.accept', 'Übergabe prüfen und bestätigen', `${Object.keys(c.handover.reviewed).length} von ${c.handover.sections.length} Abschnitten geprüft`, 'aufwachraum');
    if (c.reports.op.status !== 'finalisiert') add('rep.op', 'OP-Bericht finalisieren', c.reports.op.status === 'entwurf' ? 'Entwurf liegt vor' : 'Bericht ausstehend', 'chirurgie', 6, 'nachdokumentation');
    if (c.reports.anaesthesie.status !== 'finalisiert') add('rep.anaesthesie', 'Anästhesieprotokoll finalisieren', c.reports.anaesthesie.status === 'entwurf' ? 'Entwurf liegt vor' : 'Protokoll ausstehend', 'anaesthesie', 6, 'nachdokumentation');
    if (!closureMissing(c).length) add('close', 'Fall abschließen', 'Übergabe bestätigt, Dokumentation vollständig', 'chirurgie');
  }
  for (const f of openFollowUps(c)) add(`fu.${f.id}`, f.title, f.context, f.role, f.phase, 'nachdokumentation', 'nachdokumentation');
  return out;
}

export const closureMissing = (c: SurgicalCase): string[] => [
  ...(c.phase < 6 ? ['Behandlungspfad noch nicht abgeschlossen'] : []),
  ...(c.handover?.accepted ? [] : ['Übergabe durch das übernehmende Team nicht bestätigt']),
  ...(c.reports.op.status === 'finalisiert' ? [] : ['OP-Bericht nicht finalisiert (Chirurgie)']),
  ...(c.reports.anaesthesie.status === 'finalisiert' ? [] : ['Anästhesieprotokoll nicht finalisiert (Anästhesie)']),
  ...openFollowUps(c).map((f) => `Offen: ${f.title} (${ROLE[f.role]})`),
];

/** Overlay for the stepper: something in this phase needs clarification. */
export function needsClarification(c: SurgicalCase, n: Phase, config: Config): boolean {
  if (c.scheduling === 'abgesagt') return false;
  if (openFollowUps(c).some((f) => f.phase === n && f.origin !== 'abweichung')) return true;
  if (openDiscrepancies(c).some((d) => checklistPhase[d.list] === n)) return true;
  if (n === 1) return c.resources.some((r) => r.status === 'konflikt');
  if (n === 2 && c.phase >= 2) return !incisionDone(c) && (hardStops(c).length > 0 || unreviewed(c).length > 0 || (c.phase === 2 ? getReadiness(c, config).some((i) => i.status === 'pruefung' || i.status === 'blockiert') : !!lastClearance(c, 'anaesthesie')?.superseded));
  return false;
}

export const axes = (c: SurgicalCase, config: Config) => ({
  Terminierung: c.scheduling === 'abgesagt' ? 'Abgesagt' : c.resources.some((r) => r.status === 'konflikt') ? 'Ressourcenkonflikt' : c.emergency ? 'Notfallpfad' : c.scheduling === 'verschoben' ? 'Verschoben' : c.scheduling === 'eingeplant' ? 'Eingeplant' : 'Angemeldet',
  'Klinische Bereitschaft': c.phase > 2 ? (needsClarification(c, 2, config) ? 'Prüfung erforderlich' : 'Zum OP freigegeben') : readinessSummary(c, config).label,
  Verlegung: c.handover?.accepted ? 'Übernommen' : c.handover ? 'Übergabe vorbereitet' : c.phase === 6 ? 'Verlegungsbereit' : c.arrival ? 'Im OP' : c.phase === 3 ? 'Zum OP freigegeben' : c.phase > 3 ? 'Im OP' : 'Auf Station',
  Dokumentation: c.closed ? 'Fall abgeschlossen' : (() => { const s = [c.reports.op.status, c.reports.anaesthesie.status]; const n = s.filter((x) => x === 'finalisiert').length; return n === 2 ? (openFollowUps(c).length ? 'Nachdokumentation offen' : 'Vollständig') : n ? 'Teilweise finalisiert' : s.includes('entwurf') ? 'Entwurf' : 'Offen'; })(),
});
export const clearanceLabel = (k: ClearanceKind) => CLEARANCE[k];
export { runComplete };
