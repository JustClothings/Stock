import type { PerfSample } from './types'

export const percentile = (xs: number[], p: number) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))]
}

export interface PerfStats {
  count: number
  prelim: { p50: number | null; p95: number | null }
  ai: { p50: number | null; p95: number | null; count: number; errors: number }
  toNotify: { p50: number | null; p95: number | null; count: number }
  detectToNotify: { p50: number | null; p95: number | null; count: number }
  withinDeadlinePct: number | null
}

export function computeStats(samples: PerfSample[]): PerfStats {
  const pick = (f: (s: PerfSample) => number | undefined) => samples.map(f).filter((x): x is number => typeof x === 'number')
  const prelim = pick((s) => s.prelimMs)
  const ai = pick((s) => s.aiMs)
  const notif = pick((s) => s.toNotifyMs)
  const d2n = pick((s) => s.detectToNotifyMs)
  const judged = samples.filter((s) => s.withinDeadline !== undefined)
  return {
    count: samples.length,
    prelim: { p50: percentile(prelim, 50), p95: percentile(prelim, 95) },
    ai: { p50: percentile(ai, 50), p95: percentile(ai, 95), count: ai.length, errors: samples.filter((s) => s.aiError).length },
    toNotify: { p50: percentile(notif, 50), p95: percentile(notif, 95), count: notif.length },
    detectToNotify: { p50: percentile(d2n, 50), p95: percentile(d2n, 95), count: d2n.length },
    withinDeadlinePct: judged.length ? judged.filter((s) => s.withinDeadline).length / judged.length : null,
  }
}

export const fmtMs = (ms: number | null) => (ms === null ? '—' : ms < 1 ? `${ms.toFixed(2)} ms` : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 2 : 1)} s`)
