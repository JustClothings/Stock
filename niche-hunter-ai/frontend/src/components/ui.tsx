import { useEffect, type ReactNode } from 'react'
import { AlertTriangle, FlaskConical, X } from 'lucide-react'
import type { Klass } from '../lib/types'

export function Card({ title, sub, right, children, className = '' }: { title?: ReactNode; sub?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <header className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="text-base font-semibold">{title}</h2>}
            {sub && <p className="mt-0.5 text-sm text-muted">{sub}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </section>
  )
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'good' | 'bad' | 'warn' }) {
  const c = tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : tone === 'warn' ? 'text-warn' : ''
  return (
    <div className="rounded-2xl border border-line bg-panel p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-1 text-2xl font-semibold ${c}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  )
}

const KLASS: Record<Klass, string> = {
  prioritaire: 'bg-good/15 text-good border-good/40',
  interessante: 'bg-info/15 text-info border-info/40',
  a_surveiller: 'bg-warn/10 text-warn border-warn/30',
  peu_interessante: 'bg-panel-2 text-muted border-line',
}
export function KlassBadge({ klass, label }: { klass: Klass; label: string }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium ${KLASS[klass]}`}>{label}</span>
}

export const scoreColor = (n: number) => (n >= 85 ? 'text-good' : n >= 70 ? 'text-info' : n >= 50 ? 'text-warn' : 'text-muted')

export function Score({ score, confidence }: { score: number; confidence: number }) {
  return (
    <div className="flex w-[4.6rem] flex-none flex-col items-center rounded-xl bg-panel-2 px-1 py-1.5" title={`Score de rentabilité ${score}/100 · indice de confiance ${confidence} %`}>
      <span className={`num text-xl font-bold leading-none ${scoreColor(score)}`}>{Math.round(score)}</span>
      <span className="num mt-1 whitespace-nowrap text-[10px] text-muted">conf. {confidence} %</span>
    </div>
  )
}

export function DemoBadge({ share }: { share: number }) {
  if (!share) return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-warn/40 bg-warn/10 px-2 py-0.5 text-[11px] font-medium text-warn" title="Cette niche contient des données de démonstration inventées">
      <FlaskConical size={11} /> {share >= 1 ? 'DÉMO · fictif' : `${Math.round(share * 100)} % fictif`}
    </span>
  )
}

export function Bar({ value, max, tone = 'good' }: { value: number; max: number; tone?: 'good' | 'info' | 'warn' }) {
  const bg = tone === 'good' ? 'bg-good' : tone === 'info' ? 'bg-info' : 'bg-warn'
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-panel-2">
      <div className={`h-full rounded-full ${bg}`} style={{ width: `${Math.max(0, Math.min(100, (value / (max || 1)) * 100))}%` }} />
    </div>
  )
}

export function Empty({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted">{icon}{children}</div>
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null
  return <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-bad/40 bg-bad/10 p-3 text-sm text-bad"><AlertTriangle size={16} className="mt-0.5 flex-none" />{error}</div>
}

export function Btn({ children, onClick, kind = 'ghost', disabled, type = 'button', title }: { children: ReactNode; onClick?: () => void; kind?: 'primary' | 'ghost' | 'danger'; disabled?: boolean; type?: 'button' | 'submit'; title?: string }) {
  const k = kind === 'primary' ? 'bg-good text-ink hover:brightness-110 font-semibold border-good' : kind === 'danger' ? 'border-bad/50 text-bad hover:bg-bad/10' : 'border-line hover:bg-panel-2'
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex min-h-10 items-center gap-2 rounded-xl border px-3.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-40 ${k}`}>
      {children}
    </button>
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="inline-flex flex-wrap gap-1 rounded-xl border border-line bg-panel p-1" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={v === value} onClick={() => onChange(v)} className={`rounded-lg px-3 py-1.5 text-sm ${v === value ? 'bg-panel-2 text-text' : 'text-muted hover:text-text'}`}>{l}</button>
      ))}
    </div>
  )
}

export const inputCls = 'min-h-10 rounded-xl border border-line bg-ink px-3 text-[15px] outline-none focus:border-good'

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm [&>input]:w-full [&>select]:w-full [&>textarea]:w-full">
      <span className="text-muted">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  )
}

export function Modal({ title, onClose, children, wide }: { title: ReactNode; onClose: () => void; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl border border-line bg-panel sm:rounded-2xl ${wide ? 'sm:max-w-5xl' : 'sm:max-w-xl'}`}>
        <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button className="rounded-lg p-2 hover:bg-panel-2" onClick={onClose} aria-label="Fermer"><X size={18} /></button>
        </header>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

export function Table({ head, children }: { head: ReactNode[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="text-sm">
        <thead><tr className="border-b border-line text-left text-xs text-muted">{head.map((h, i) => <th key={i} className="whitespace-nowrap px-2 py-2 font-medium">{h}</th>)}</tr></thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-line/60 [&_td]:px-2 [&_td]:py-2.5">{children}</tbody>
      </table>
    </div>
  )
}
