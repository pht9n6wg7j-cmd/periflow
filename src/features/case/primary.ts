import type { Command, Payloads } from '@/domain/engine';
import { GATES } from '@/domain/labels';
import { clearanceValid, gateRecord, incisionDone, lastClearance, openRequests, unreviewed } from '@/domain/rules';
import type { ClearanceKind, Gate, Person, SurgicalCase } from '@/domain/types';
import type { Dlg } from './dialog-store';

type Cmd = { [K in Command]: { k: K; p: Payloads[K] } }[Command];
/** The one dominant action for a role. `cmd` is always checked, `dialog` opens a confirmation first. */
export interface Primary { label: string; cmd: Cmd; dialog?: Dlg; gate?: Gate }

export function primaryFor(c: SurgicalCase, me: Person): Primary | null {
  const g = (gate: Gate): Primary => ({ label: GATES[gate].label, cmd: { k: 'gate', p: { gate } }, gate });
  const clear = (kind: ClearanceKind): Primary => ({ label: lastClearance(c, kind) ? 'Freigabe erneut prüfen' : kind === 'pflege' ? 'Pflegefreigabe bestätigen' : kind === 'station' ? 'Stationsfreigabe bestätigen' : 'Freigabe bestätigen', cmd: { k: 'clearance', p: { kind, granted: true } }, dialog: { t: 'clearance', kind } });
  if (c.closed || c.scheduling === 'abgesagt') return null;
  const r = me.role;
  if (r === 'chirurgie' && c.phase < 5) { const q = openRequests(c).find((x) => !x.arranged); if (q) return { label: 'Diagnostik veranlassen', cmd: { k: 'arrangeDiagnostics', p: { requestId: q.id } } }; }
  if (r === 'anaesthesie' && c.phase >= 2) {
    const f = unreviewed(c)[0]; if (f) return { label: 'Befund prüfen', cmd: { k: 'reviewFinding', p: { findingId: f.id, assessment: '–' } }, dialog: { t: 'review', findingId: f.id } };
    if (c.phase > 2 && !incisionDone(c) && lastClearance(c, 'anaesthesie')?.superseded) return clear('anaesthesie');
  }
  switch (c.phase) {
    case 1: return r === 'op_koordination' ? g('termin') : null;
    case 2:
      if (r === 'chirurgie' && c.consents.chirurgisch.status !== 'erteilt') return { label: 'Einwilligung dokumentieren', cmd: { k: 'giveConsent', p: { kind: 'chirurgisch' } } };
      if (r === 'anaesthesie' && c.consents.anaesthesiologisch.status !== 'erteilt') return { label: 'Einwilligung dokumentieren', cmd: { k: 'giveConsent', p: { kind: 'anaesthesiologisch' } } };
      if (r === 'anaesthesie' && !clearanceValid(c, 'anaesthesie')) return clear('anaesthesie');
      if (r === 'stationsarzt' && !clearanceValid(c, 'station')) return clear('station');
      if (r === 'stationspflege') return !clearanceValid(c, 'pflege') && !c.deviations.some((d) => d.key === 'pflege') && !c.emergency ? clear('pflege') : g('freigabe_op');
      return null;
    case 3:
      if (r === 'op_pflege' && !c.arrival) return { label: 'Patient:in im OP übernehmen', cmd: { k: 'acceptArrival', p: {} } };
      return r === 'anaesthesie' ? g('bereitschaft') : null;
    case 4:
      if (r === 'anaesthesie' && !gateRecord(c, 'op_start')) return g('op_start');
      if (r === 'op_pflege' && !gateRecord(c, 'timeout') && !incisionDone(c)) return g('timeout');
      if (r === 'chirurgie') return incisionDone(c) ? g('abschluss') : gateRecord(c, 'timeout') ? { label: 'Schnitt dokumentieren', cmd: { k: 'addEvent', p: { key: 'schnitt', category: 'zeitpunkt', title: 'Schnitt', eventTime: NaN } } } : null;
      return null;
    case 5:
      if (r === 'op_pflege' && !gateRecord(c, 'signout')) return g('signout');
      if (r === 'chirurgie' && !c.performed) return { label: 'Eingriff und Anordnungen dokumentieren', cmd: { k: 'documentProcedure', p: { procedure: c.procedure, orders: c.demo.orders, destination: 'aufwachraum' } }, dialog: { t: 'procedure' } };
      if (r === 'anaesthesie') return c.emergence ? g('verlegung') : { label: 'Ausleitung dokumentieren', cmd: { k: 'emergence', p: { status: 'extubiert' } }, dialog: { t: 'emergence' } };
      return null;
    case 6: {
      if (r === 'anaesthesie' && !c.handover) return { label: 'Übergabe vorbereiten', cmd: { k: 'prepareHandover', p: { destination: c.emergence?.status === 'beatmet' ? 'its_imc' : c.performed?.destination ?? 'aufwachraum', reason: '–' } }, dialog: { t: 'handover' } };
      if (r === 'aufwachraum' && !c.handover?.accepted) return { label: 'Übergabe bestätigen', cmd: { k: 'acceptHandover', p: {} } };
      const kind = r === 'chirurgie' ? 'op' : r === 'anaesthesie' ? 'anaesthesie' : null;
      if (kind && c.reports[kind].status === 'ausstehend') return { label: kind === 'op' ? 'OP-Bericht vorbereiten' : 'Anästhesieprotokoll vorbereiten', cmd: { k: 'draftReport', p: { kind } } };
      if (kind && c.reports[kind].status === 'entwurf') return { label: kind === 'op' ? 'OP-Bericht finalisieren' : 'Anästhesieprotokoll finalisieren', cmd: { k: 'finalizeReport', p: { kind } } };
      if (r === 'chirurgie') return { label: 'Fall abschließen', cmd: { k: 'closeCase', p: {} }, dialog: { t: 'close' } };
      return null;
    }
  }
}
