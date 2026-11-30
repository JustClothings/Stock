import { X } from 'lucide-react'
import { useEffect, type ReactNode } from 'react'
import { LEVEL } from '../lib/alerts'
import type { Status } from '../types'

export const cx = (...c: (string | false | undefined | null)[]) => c.filter(Boolean).join(' ')

export function Card({ children, className, onClick, as = 'div' }: { children: ReactNode; className?: string; onClick?: () => void; as?: 'div' | 'button' | 'section' }) {
  const C = onClick ? 'button' : as
  return <C onClick={onClick} className={cx('rounded-3xl bg-card border border-line/70 text-left', !/(^|\s)p-\d/.test(className ?? '') && 'p-5', onClick && 'transition hover:border-mute/40 hover:bg-card2 active:scale-[.99] w-full', className)}>{children}</C>
}

export function StatusDot({ s, className }: { s: Status; className?: string }) {
  return <span className={cx('inline-block size-2.5 rounded-full shrink-0', LEVEL[s].bg, className)} aria-hidden />
}

export function Badge({ s, children }: { s: Status; children?: ReactNode }) {
  return <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap', LEVEL[s].soft, LEVEL[s].color)}>
    <StatusDot s={s} className="size-1.5" />{children ?? LEVEL[s].label}
  </span>
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full bg-white/6 px-2.5 py-1 text-xs font-medium text-mute whitespace-nowrap', className)}>{children}</span>
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="mb-3 mt-8 flex items-end justify-between gap-3"><h2 className="font-display text-lg font-semibold tracking-tight">{children}</h2>{action}</div>
}

export function Segmented<T extends string>({ value, options, onChange, size = 'md' }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void; size?: 'sm' | 'md' }) {
  return <div className="inline-flex rounded-full bg-white/6 p-1" role="tablist">
    {options.map(o => <button key={o.id} role="tab" aria-selected={o.id === value} onClick={() => onChange(o.id)}
      className={cx('rounded-full font-semibold transition whitespace-nowrap', size === 'sm' ? 'px-3 py-1.5 text-xs' : 'px-4 py-2 text-sm min-h-9',
        o.id === value ? 'bg-snow text-ink' : 'text-mute hover:text-snow')}>{o.label}</button>)}
  </div>
}

export function Toggle({ checked, onChange, label, desc, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; desc?: string; disabled?: boolean }) {
  return <label className={cx('flex items-center justify-between gap-4 py-3', disabled && 'opacity-60')}>
    <span><span className="block text-sm font-medium">{label}</span>{desc && <span className="block text-xs text-mute mt-0.5">{desc}</span>}</span>
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} onClick={() => onChange(!checked)}
      className={cx('relative h-7 w-12 shrink-0 rounded-full transition', checked ? 'bg-ok' : 'bg-white/15')}>
      <span className={cx('absolute top-1 size-5 rounded-full bg-white transition-all', checked ? 'left-6' : 'left-1')} />
    </button>
  </label>
}

export function Btn({ children, onClick, variant = 'primary', className, disabled, type = 'button' }: { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'soft' | 'danger'; className?: string; disabled?: boolean; type?: 'button' | 'submit' }) {
  const v = { primary: 'bg-snow text-ink hover:bg-white', ghost: 'border border-line text-snow hover:bg-white/5', soft: 'bg-white/8 text-snow hover:bg-white/12', danger: 'bg-blood text-white hover:brightness-110' }[variant]
  return <button type={type} disabled={disabled} onClick={onClick} className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold transition active:scale-[.98] disabled:opacity-40 disabled:pointer-events-none', v, className)}>{children}</button>
}

export function Sheet({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    document.addEventListener('keydown', k)
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev }
  }, [open, onClose])
  if (!open) return null
  return <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
    <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />
    <div className={cx('fade-up relative max-h-[92svh] w-full overflow-y-auto rounded-t-[28px] border border-line bg-ink sm:rounded-[28px]', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-line/60 bg-ink/95 px-5 py-4 backdrop-blur">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <button onClick={onClose} aria-label="Fermer" className="grid size-10 place-items-center rounded-full bg-white/8 hover:bg-white/12"><X size={18} /></button>
      </div>
      <div className="p-5">{children}</div>
    </div>
  </div>
}

export function Fictive({ className }: { className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-full border border-warn/40 px-2 py-0.5 text-[11px] font-semibold text-warn whitespace-nowrap', className)}>Données fictives</span>
}

export const DISCLAIMER = 'HEMO WATCH est un concept de surveillance biologique. Les données affichées sont simulées et ne remplacent pas un diagnostic ou un examen médical.'

export function Disclaimer({ className }: { className?: string }) {
  return <p className={cx('rounded-2xl border border-line/70 bg-card/60 p-4 text-xs leading-relaxed text-mute', className)}>{DISCLAIMER}</p>
}
