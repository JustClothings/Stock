import { useEffect, useId, useRef, useState } from 'react'
import { fmt, fmtDate } from '../lib/data'
import type { Point } from '../types'

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [w, setW] = useState(320)
  useEffect(() => {
    const el = ref.current; if (!el) return
    const ro = new ResizeObserver(e => setW(Math.max(120, Math.round(e[0].contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w] as const
}

/** Anneau de score animé. */
export function Ring({ value, size = 168, stroke = 14, color = '#C9273B', children }: { value: number; size?: number; stroke?: number; color?: string; children?: React.ReactNode }) {
  const [v, setV] = useState(0)
  useEffect(() => { const t = setTimeout(() => setV(value), 60); return () => clearTimeout(t) }, [value])
  const r = (size - stroke) / 2, c = 2 * Math.PI * r
  const gid = useId()
  return <div className="relative shrink-0" style={{ width: size, height: size }}>
    <svg width={size} height={size} className="-rotate-90">
      <defs><linearGradient id={gid} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor={color} /><stop offset="1" stopColor={color} stopOpacity=".45" /></linearGradient></defs>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth={stroke} />
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${gid})`} strokeWidth={stroke} strokeLinecap="round"
        strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} style={{ transition: 'stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1)' }} />
    </svg>
    <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
  </div>
}

export function Sparkline({ points, color = '#F4F5F7', height = 36, refBand }: { points: Point[]; color?: string; height?: number; refBand?: [number | null, number | null] }) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const gid = useId()
  if (points.length < 2) return <div ref={ref} style={{ height }} />
  const vs = points.map(p => p.v)
  let lo = Math.min(...vs), hi = Math.max(...vs)
  if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.15
  lo -= pad; hi += pad
  const x = (i: number) => (i / (points.length - 1)) * (w - 4) + 2
  const y = (v: number) => height - 3 - ((v - lo) / (hi - lo)) * (height - 6)
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const band = refBand && (refBand[0] != null || refBand[1] != null)
    ? { y1: y(Math.min(hi, refBand[1] ?? hi)), y2: y(Math.max(lo, refBand[0] ?? lo)) } : null
  return <div ref={ref} style={{ height }}>
    <svg width={w} height={height} aria-hidden>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {band && band.y2 > band.y1 && <rect x={0} y={band.y1} width={w} height={band.y2 - band.y1} fill="rgba(52,199,123,.08)" />}
      <path d={`${d}L${x(points.length - 1)},${height}L${x(0)},${height}Z`} fill={`url(#${gid})`} />
      <path d={d} fill="none" stroke={color} strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(points.length - 1)} cy={y(points[points.length - 1].v)} r={2.8} fill={color} />
    </svg>
  </div>
}

/** Courbe interactive : bande de référence, valeur au toucher, repères de comparaison. */
export function LineChart({ points, refBand, unit, decimals, color = '#C9273B', height = 230, marks = [], showTime = false }: {
  points: Point[]; refBand?: [number | null, number | null]; unit: string; decimals: number; color?: string; height?: number; marks?: number[]; showTime?: boolean
}) {
  const [ref, w] = useWidth<HTMLDivElement>()
  const [hover, setHover] = useState<number | null>(null)
  const gid = useId()
  if (!points.length) return <div ref={ref} className="grid place-items-center rounded-2xl bg-white/3 text-sm text-mute" style={{ height }}>Aucune mesure sur cette période</div>
  const M = { l: 44, r: 14, t: 18, b: 28 }
  const W = w - M.l - M.r, H = height - M.t - M.b
  const vs = points.map(p => p.v)
  let lo = Math.min(...vs, refBand?.[0] ?? Infinity), hi = Math.max(...vs, refBand?.[1] ?? -Infinity)
  if (!isFinite(lo)) lo = Math.min(...vs)
  if (!isFinite(hi)) hi = Math.max(...vs)
  if (hi - lo < 1e-9) { lo -= 1; hi += 1 }
  const pad = (hi - lo) * 0.12; lo -= pad; hi += pad
  const t0 = points[0].t, t1 = points[points.length - 1].t
  const span = Math.max(1, t1 - t0)
  const x = (t: number) => M.l + (points.length === 1 ? W / 2 : ((t - t0) / span) * W)
  const y = (v: number) => M.t + H - ((v - lo) / (hi - lo)) * H
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('')
  const ticks = [lo + pad, (lo + hi) / 2, hi - pad]
  const xt = w < 420 ? [t0, t1] : [t0, t0 + span / 2, t1]
  const dense = points.length > 40
  const onMove = (cx: number) => {
    let best = 0, bd = Infinity
    points.forEach((p, i) => { const dd = Math.abs(x(p.t) - cx); if (dd < bd) { bd = dd; best = i } })
    setHover(best)
  }
  const hp = hover != null ? points[hover] : null
  const dateFmt = (t: number) => showTime ? new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : fmtDate(t)
  const tipX = hp ? Math.min(Math.max(x(hp.t), M.l + 60), w - 70) : 0
  return <div ref={ref} className="relative select-none touch-pan-y" style={{ height }}>
    <svg width={w} height={height}
      onPointerMove={e => onMove(e.nativeEvent.offsetX)} onPointerDown={e => onMove(e.nativeEvent.offsetX)} onPointerLeave={() => setHover(null)}
      role="img" aria-label={`Courbe sur ${points.length} mesures, dernière valeur ${fmt(points[points.length - 1].v, decimals)} ${unit}`}>
      <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".32" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      {refBand && (refBand[0] != null || refBand[1] != null) && (() => {
        const a = y(Math.min(hi, refBand[1] ?? hi)), b = y(Math.max(lo, refBand[0] ?? lo))
        return b > a && <g><rect x={M.l} y={a} width={W} height={b - a} fill="rgba(52,199,123,.08)" />
          {refBand[1] != null && <line x1={M.l} x2={M.l + W} y1={a} y2={a} stroke="rgba(52,199,123,.45)" strokeDasharray="4 4" />}
          {refBand[0] != null && <line x1={M.l} x2={M.l + W} y1={b} y2={b} stroke="rgba(52,199,123,.45)" strokeDasharray="4 4" />}</g>
      })()}
      {ticks.map((t, i) => <g key={i}><line x1={M.l} x2={M.l + W} y1={y(t)} y2={y(t)} stroke="rgba(255,255,255,.05)" />
        <text x={M.l - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="#8A94A6" className="tnum">{fmt(t, decimals > 1 ? 1 : decimals)}</text></g>)}
      {xt.map((t, i) => <text key={i} x={x(t)} y={height - 8} textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'} fontSize="11" fill="#8A94A6">{dateFmt(t)}</text>)}
      {points.length > 1 && <path d={`${d}L${x(t1)},${M.t + H}L${x(t0)},${M.t + H}Z`} fill={`url(#${gid})`} />}
      {points.length > 1 && <path d={d} fill="none" stroke={color} strokeWidth={2.2} strokeLinejoin="round" strokeLinecap="round" />}
      {!dense && points.map((p, i) => <circle key={i} cx={x(p.t)} cy={y(p.v)} r={3.5} fill="#080B12" stroke={color} strokeWidth={2} />)}
      {marks.map((t, i) => { const p = points.find(q => q.t === t); return p && <g key={i}><line x1={x(t)} x2={x(t)} y1={M.t} y2={M.t + H} stroke="#F4F5F7" strokeOpacity=".35" strokeDasharray="3 3" /><circle cx={x(t)} cy={y(p.v)} r={6} fill="#F4F5F7" /><text x={x(t)} y={M.t - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#F4F5F7">{i === 0 ? 'A' : 'B'}</text></g> })}
      {hp && <g><line x1={x(hp.t)} x2={x(hp.t)} y1={M.t} y2={M.t + H} stroke="#F4F5F7" strokeOpacity=".5" /><circle cx={x(hp.t)} cy={y(hp.v)} r={6} fill={color} stroke="#F4F5F7" strokeWidth={2} /></g>}
    </svg>
    {hp && <div className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-xl bg-snow px-3 py-1.5 text-center text-ink shadow-lg" style={{ left: tipX }}>
      <div className="tnum text-sm font-bold whitespace-nowrap">{fmt(hp.v, decimals)} {unit}</div>
      <div className="text-[11px] text-ink/60 whitespace-nowrap">{showTime ? dateFmt(hp.t) : fmtDate(hp.t, { day: 'numeric', month: 'long', year: 'numeric' })}</div>
    </div>}
  </div>
}

export function Bars({ values, color = '#C9273B', height = 44 }: { values: number[]; color?: string; height?: number }) {
  const max = Math.max(...values, 1)
  return <div className="flex items-end gap-1" style={{ height }} aria-hidden>
    {values.map((v, i) => <span key={i} className="flex-1 rounded-sm" style={{ height: `${Math.max(6, (v / max) * 100)}%`, background: color, opacity: i === values.length - 1 ? 1 : 0.45 }} />)}
  </div>
}
