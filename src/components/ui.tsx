import { X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { STATUS_LABELS, type Status } from '../types'

export const STATUS_COLORS: Record<Status, string> = {
  achat: 'var(--s3)',
  stock: 'var(--s7)',
  en_vente: 'var(--s1)',
  reserve: 'var(--s4)',
  vendu: 'var(--s6)',
  retourne: 'var(--s8)',
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className="badge">
      <i style={{ background: STATUS_COLORS[status] }} />
      {STATUS_LABELS[status]}
    </span>
  )
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [onClose])
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header>
          <span className="grabber" aria-hidden="true" />
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Fermer">
            <X size={18} />
          </button>
        </header>
        <div className="body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  )
}

export function Field({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`field ${className ?? ''}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

export function Kpi({ label, value, hint, tone, icon }: { label: string; value: string; hint?: ReactNode; tone?: 'pos' | 'neg'; icon?: ReactNode }) {
  return (
    <div className="card kpi">
      <div className="label">
        {icon}
        {label}
      </div>
      <div className={`value ${tone ?? ''}`}>{value}</div>
      {hint && <div className="hint">{hint}</div>}
    </div>
  )
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, l]) => (
        <button key={v} className={v === value ? 'on' : ''} role="radio" aria-checked={v === value} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

export function Empty({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <div className="empty">
      {icon}
      <div>{children}</div>
    </div>
  )
}

interface TipPayload {
  name?: string
  value?: number
  color?: string
  dataKey?: string | number
}
export function ChartTip({ active, payload, label, fmt, labelFmt }: { active?: boolean; payload?: TipPayload[]; label?: string | number; fmt: (n: number) => string; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null
  return (
    <div className="tooltip">
      <div className="t">{labelFmt ? labelFmt(String(label)) : label}</div>
      {payload.map((p) => (
        <div className="r" key={String(p.dataKey)}>
          <span>
            <i style={{ background: p.color }} />
            {p.name}
          </span>
          <b>{fmt(Number(p.value))}</b>
        </div>
      ))}
    </div>
  )
}

export function useIsMobile() {
  const q = '(max-width: 760px)'
  const [m, setM] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const mq = matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}
