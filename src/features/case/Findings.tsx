import { CheckCircle2, Download } from 'lucide-react';
import { Button, Card, cn, Empty, Pill, SigLine } from '@/components/ui';
import { FINDING, fmtStamp } from '@/domain/labels';
import { missingFindings, openRequests } from '@/domain/rules';
import type { Finding, SurgicalCase } from '@/domain/types';
import { useCheck, useStore } from '@/store/store';
import { useDialog } from './dialog-store';

export const FindingValues = ({ f, compact }: { f: Finding; compact?: boolean }) => f.values.length ? (
  <table className={cn('tnum w-full text-left', compact ? 'text-[12.5px]' : 'text-[13px]')}><thead><tr className="text-[12px] text-muted"><th className="py-1 font-medium">Parameter</th><th className="font-medium">Aktuell</th><th className="font-medium">Vorher</th><th className="font-medium">Referenz</th></tr></thead>
    <tbody>{f.values.map((v) => <tr key={v.label} className="border-t border-line"><td className="py-1.5">{v.label}</td><td className={cn('font-semibold', v.abnormal && 'text-crit-ink')}>{v.value} {v.unit}{v.abnormal && <span className="ml-1.5 font-normal">(außerhalb Referenz)</span>}</td><td className="text-muted">{v.previous ? `${v.previous} ${v.unit ?? ''}` : '–'}</td><td className="text-muted">{v.reference ?? '–'}</td></tr>)}</tbody></table>
) : <p className="text-[13px]">{f.text}</p>;

export function Findings({ c, full }: { c: SurgicalCase; full?: boolean }) {
  const now = useStore((s) => s.now), open = useDialog((s) => s.open), can = useCheck();
  const list = [...c.findings].sort((a, b) => Number(!!a.review) - Number(!!b.review) || b.receivedAt - a.receivedAt);
  const reqReasons = can(c, 'requestDiagnostics', { tests: ['blutbild'], reason: 'x' });
  return (
    <Card title="Diagnostische Befunde" sub="Importierte Befunde gelten erst nach ärztlicher Prüfung als bewertet." action={<Button size="sm" disabled={!!reqReasons.length} title={reqReasons[0]} onClick={() => open({ t: 'request', preset: missingFindings(c) })}>Diagnostik anfordern</Button>}>
      {openRequests(c).map((r) => <div key={r.id} className="mb-2 rounded-ctl bg-teal-light px-3 py-2 text-[13px]"><p className="font-medium">{r.arranged ? 'Veranlasst, Ergebnis ausstehend' : 'Angefordert, noch nicht veranlasst'}: {r.tests.map((t) => FINDING[t]).join(', ')}</p><p>{r.reason}</p><SigLine sig={r.arranged ?? r.requested} /></div>)}
      {missingFindings(c).length > 0 && !openRequests(c).length && <p className="mb-2 rounded-ctl bg-warn-bg px-3 py-2 text-[13px]"><span className="font-medium text-warn-ink">Erforderlicher Befund fehlt:</span> {missingFindings(c).map((m) => FINDING[m]).join(', ')}</p>}
      <ul className="divide-y divide-line">{list.map((f) => {
        const why = f.review ? [] : can(c, 'reviewFinding', { findingId: f.id, assessment: 'x' });
        return <li key={f.id} className="py-2.5 first:pt-0"><div className="flex items-start justify-between gap-3"><div className="min-w-0 flex-1"><p className="flex flex-wrap items-center gap-2 font-medium">{f.title}{f.review ? <Pill tone="ok" icon={CheckCircle2}>Geprüft</Pill> : <Pill tone="warn" icon={Download}>Importiert, nicht geprüft</Pill>}</p><p className="tnum text-[12px] text-muted">{f.source} · Eingang {fmtStamp(f.receivedAt, now)}{f.requestId && ' · auf Anforderung'}</p>
          {!full && f.review ? <p className="mt-0.5 text-[13px]">{f.values.map((v) => `${v.label} ${v.value}${v.unit ? ` ${v.unit}` : ''}`).join(' · ') || f.text}</p> : <div className="mt-1.5"><FindingValues f={f} /></div>}
          {f.review && <p className="mt-0.5 text-[12.5px] text-muted">{f.review.assessment} · <SigLine sig={f.review} /></p>}</div>
          {!f.review && <Button size="sm" disabled={!!why.length} title={why[0]} onClick={() => open({ t: 'review', findingId: f.id })}>Befund prüfen</Button>}</div></li>;
      })}</ul>
      {!list.length && <Empty>Noch keine Befunde vorhanden.</Empty>}
    </Card>
  );
}
