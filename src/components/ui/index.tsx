import * as DialogPrimitive from '@radix-ui/react-dialog';
import { clsx, type ClassValue } from 'clsx';
import { AlertTriangle, Ban, CheckCircle2, Circle, CircleSlash, FlaskConical, Loader, OctagonAlert, X, type LucideIcon } from 'lucide-react';
import { forwardRef, useId, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { twMerge } from 'tailwind-merge';
import { fmtStamp, ROLE, STATUS } from '@/domain/labels';
import type { ItemStatus, Sig } from '@/domain/types';
import { useStore } from '@/store/store';

export const cn = (...c: ClassValue[]) => twMerge(clsx(c));

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'demo';
const VARIANT: Record<Variant, string> = {
  primary: 'bg-petrol text-white hover:bg-petrol-dark disabled:bg-neutral-bg disabled:text-muted disabled:border-line border border-transparent',
  secondary: 'bg-card text-ink border border-control/60 hover:bg-app hover:border-control disabled:text-muted disabled:bg-app',
  ghost: 'text-petrol hover:bg-teal-light border border-transparent disabled:text-muted disabled:hover:bg-transparent',
  danger: 'bg-card text-crit-ink border border-crit/50 hover:bg-crit-bg disabled:text-muted disabled:border-line',
  demo: 'bg-card text-ink border border-dashed border-muted hover:bg-app disabled:text-muted',
};
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg'; icon?: LucideIcon }>(
  ({ variant = 'secondary', size = 'md', icon: Icon, className, children, ...p }, ref) => (
    <button ref={ref} type="button" {...p} className={cn('inline-flex shrink-0 items-center justify-center gap-1.5 rounded-ctl font-medium transition-colors', size === 'sm' ? 'h-7 px-2.5 text-[12.5px]' : size === 'lg' ? 'min-h-11 px-4 py-2 text-[14px] font-semibold' : 'h-9 px-3.5 text-[13px]', VARIANT[variant], className)}>
      {Icon && <Icon className={size === 'sm' ? 'size-3.5' : 'size-4'} aria-hidden />}{children}
    </button>
  ));
Button.displayName = 'Button';

export type Tone = 'ok' | 'warn' | 'crit' | 'neutral' | 'teal';
const TONE: Record<Tone, string> = { ok: 'bg-ok-bg text-ok-ink', warn: 'bg-warn-bg text-warn-ink', crit: 'bg-crit-bg text-crit-ink', neutral: 'bg-neutral-bg text-ink', teal: 'bg-teal-light text-petrol-dark' };
export const Pill = ({ tone = 'neutral', icon: Icon, children, className }: { tone?: Tone; icon?: LucideIcon; children: ReactNode; className?: string }) => (
  <span className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[12px] font-medium', TONE[tone], className)}>{Icon && <Icon className="size-3.5" aria-hidden />}{children}</span>
);
export const STATUS_TONE: Record<ItemStatus, Tone> = { offen: 'neutral', in_bearbeitung: 'teal', erfuellt: 'ok', pruefung: 'warn', blockiert: 'crit', nicht_zutreffend: 'neutral', abweichung: 'warn' };
export const STATUS_ICON: Record<ItemStatus, LucideIcon> = { offen: Circle, in_bearbeitung: Loader, erfuellt: CheckCircle2, pruefung: AlertTriangle, blockiert: Ban, nicht_zutreffend: CircleSlash, abweichung: OctagonAlert };
export const StatusPill = ({ status, label }: { status: ItemStatus; label?: string }) => <Pill tone={STATUS_TONE[status]} icon={STATUS_ICON[status]}>{label ?? STATUS[status]}</Pill>;
export const DemoTag = () => <span title="Durch die Demosteuerung simuliert, nicht manuell ausgeführt" className="demo-stripe inline-flex items-center gap-1 rounded border border-dashed border-muted px-1 text-[11px] font-medium text-ink"><FlaskConical className="size-3" aria-hidden />Demo</span>;

export const Card = ({ title, sub, action, children, className, pad = true, id }: { title?: ReactNode; sub?: ReactNode; action?: ReactNode; children?: ReactNode; className?: string; pad?: boolean; id?: string }) => (
  <section id={id} className={cn('rounded-card border border-line bg-card shadow-card', className)}>
    {title && <header className="flex min-h-13 items-center justify-between gap-3 px-4 py-2.5"><div className="min-w-0"><h2 className="text-[16px] font-semibold leading-tight">{title}</h2>{sub && <p className="mt-0.5 text-[12.5px] text-muted">{sub}</p>}</div>{action}</header>}
    <div className={cn(pad && 'px-4 pb-4', pad && !title && 'pt-4')}>{children}</div>
  </section>
);
export const Empty = ({ children }: { children: ReactNode }) => <p className="rounded-ctl bg-app px-3 py-4 text-center text-[13px] text-muted">{children}</p>;

export const Notice = ({ tone, title, children, action, className }: { tone: 'warn' | 'crit' | 'ok' | 'teal' | 'neutral'; title?: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) => {
  const Icon = tone === 'crit' ? OctagonAlert : tone === 'warn' ? AlertTriangle : tone === 'ok' ? CheckCircle2 : null;
  return <div className={cn('flex items-start gap-2.5 rounded-ctl px-3 py-2.5 text-[13px]', TONE[tone], className)}>{Icon && <Icon className="mt-px size-4 shrink-0" aria-hidden />}<div className="min-w-0 flex-1">{title && <p className="font-semibold">{title}</p>}{children && <div className={cn(title && 'mt-0.5', 'text-ink')}>{children}</div>}</div>{action}</div>;
};
/** Explains why an action is unavailable. */
export const Reasons = ({ reasons, max = 6, className }: { reasons: string[]; max?: number; className?: string }) => {
  if (!reasons.length) return null;
  return <div className={cn('text-[12.5px]', className)} role="note"><p className="font-medium text-ink">Derzeit nicht möglich:</p><ul className="mt-1 space-y-0.5 text-muted">{reasons.slice(0, max).map((r) => <li key={r} className="flex gap-1.5"><span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-warn" />{r}</li>)}{reasons.length > max && <li className="pl-2.5">und {reasons.length - max} weitere</li>}</ul></div>;
};

export function SigLine({ sig, prefix, role = true, className }: { sig: Sig; prefix?: string; role?: boolean; className?: string }) {
  const now = useStore((s) => s.now);
  return <span className={cn('tnum text-[12px] text-muted', className)}>{prefix && `${prefix} `}{fmtStamp(sig.at, now)} · {sig.name}{role && `, ${ROLE[sig.role]}`}{sig.origin === 'simulated' && <> <DemoTag /></>}</span>;
}

const CTRL = 'w-full rounded-ctl border border-control bg-card px-3 text-[13.5px] text-ink placeholder:text-muted disabled:bg-app disabled:text-muted';
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, r) => <input ref={r} {...p} className={cn(CTRL, 'h-9', className)} />); Input.displayName = 'Input';
export const Textarea = ({ className, ...p }: TextareaHTMLAttributes<HTMLTextAreaElement>) => <textarea rows={2} {...p} className={cn(CTRL, 'py-2 leading-snug', className)} />;
export const Select = ({ className, ...p }: SelectHTMLAttributes<HTMLSelectElement>) => <select {...p} className={cn(CTRL, 'h-9 pr-8', className)} />;
export const Field = ({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) => { const id = useId(); return <div><label htmlFor={id} className="mb-1 block text-[13px] font-medium">{label}</label>{children(id)}{hint && <p className="mt-1 text-[12px] text-muted">{hint}</p>}</div>; };
export const Check = ({ checked, onChange, children, disabled }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode; disabled?: boolean }) => (
  <label className={cn('flex items-start gap-2.5 rounded-ctl py-1 text-[13.5px]', disabled ? 'text-muted' : 'cursor-pointer')}><input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0 accent-petrol" /><span>{children}</span></label>
);
export function Choice<T extends string>({ legend, value, onChange, options }: { legend: string; value: T | null; onChange: (v: T) => void; options: { value: T; label: string; hint?: string }[] }) {
  const name = useId();
  return <fieldset><legend className="mb-1 text-[13px] font-medium">{legend}</legend><div className="grid gap-1.5">{options.map((o) => <label key={o.value} className={cn('flex cursor-pointer items-start gap-2.5 rounded-ctl border px-3 py-2 text-[13.5px]', value === o.value ? 'border-petrol bg-teal-light' : 'border-line hover:bg-app')}><input type="radio" name={name} checked={value === o.value} onChange={() => onChange(o.value)} className="mt-0.5 size-4 accent-petrol" /><span><span className="font-medium">{o.label}</span>{o.hint && <span className="block text-[12.5px] text-muted">{o.hint}</span>}</span></label>)}</div></fieldset>;
}

export function Modal({ title, sub, onClose, children, footer, wide }: { title: string; sub?: ReactNode; onClose: () => void; children: ReactNode; footer: ReactNode; wide?: boolean }) {
  return (
    <DialogPrimitive.Root open onOpenChange={(o) => !o && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-ink/40" />
        <div className="pointer-events-none fixed inset-0 z-50 grid place-items-center p-4">
          <DialogPrimitive.Content aria-describedby={undefined} className={cn('pop pointer-events-auto flex max-h-[92vh] w-full flex-col rounded-card bg-card shadow-pop', wide ? 'max-w-[760px]' : 'max-w-[540px]')}>
            <header className="flex items-start justify-between gap-4 border-b border-line px-5 py-3.5"><div><DialogPrimitive.Title className="text-[17px] font-semibold">{title}</DialogPrimitive.Title>{sub && <div className="mt-0.5 text-[13px] text-muted">{sub}</div>}</div><DialogPrimitive.Close className="rounded-ctl p-1.5 text-muted hover:bg-app" aria-label="Dialog schließen"><X className="size-4" /></DialogPrimitive.Close></header>
            <div className="space-y-4 overflow-y-auto px-5 py-4">{children}</div>
            <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>
          </DialogPrimitive.Content>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

export function Ring({ value, total, size = 46 }: { value: number; total: number; size?: number }) {
  const r = size / 2 - 4, len = 2 * Math.PI * r;
  return <svg width={size} height={size} role="img" aria-label={`${value} von ${total} erfüllt`}><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#dce3e8" strokeWidth="6" /><circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#16835f" strokeWidth="6" strokeDasharray={`${(len * value) / total} ${len}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} /></svg>;
}
