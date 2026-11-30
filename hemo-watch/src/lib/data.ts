import { PARAM, PARAMS } from '../data/params'
import { SCENARIO, valuesFor } from '../data/scenarios'
import type { AnalysisRecord, Param, Point, Range, ScenarioId, Status } from '../types'

export const DAY = 86_400_000

/** Générateur pseudo-aléatoire déterministe (même scénario = mêmes courbes). */
export function rng(seed: string) {
  let h = 2166136261
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  let s = (h >>> 0) % 2147483646 + 1
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

const startOfDay = (t: number) => { const d = new Date(t); d.setHours(8, 0, 0, 0); return d.getTime() }

const BLOOD_DAYS = [168, 140, 112, 84, 63, 49, 35, 21, 12, 5, 1]
const LAB_DAYS = [170, 95, 12]

function spread(p: Param) {
  const ref = p.ref
  const span = ref[0] != null && ref[1] != null ? ref[1] - ref[0] : Math.abs(valuesFor('stable')[p.id] ?? 1) * 0.6
  return p.source === 'optique' ? span * 0.05 : span * 0.06
}

/** Historique simulé : stable jusqu'au début de la dérive, puis glissement vers la valeur actuelle. */
export function history(paramId: string, scenario: ScenarioId, records: AnalysisRecord[] = [], now = Date.now()): Point[] {
  const p = PARAM[paramId]
  if (!p || p.notMeasured) return []
  const base = valuesFor('stable')[paramId]
  const target = valuesFor(scenario)[paramId]
  const onset = SCENARIO[scenario].values[paramId] != null ? SCENARIO[scenario].onset : 0
  const r = rng(paramId + scenario)
  const sd = spread(p)
  const days = p.source === 'optique' ? Array.from({ length: 181 }, (_, i) => 180 - i) : p.source === 'laboratoire' ? LAB_DAYS : BLOOD_DAYS
  const today = startOfDay(now)
  const pts = days.map((d, i) => {
    let v = base
    if (onset > 0 && d < onset) { const k = 1 - d / onset; v = base + (target - base) * (k * k * (3 - 2 * k)) }
    if (onset > 0 && d === 0) v = target
    const last = i === days.length - 1
    if (!last || onset === 0) v += (r() - 0.5) * 2 * sd * (onset > 0 && d < onset ? 0.4 : 1)
    if (last) v = target
    return { t: today - d * DAY, v: round(v, p.decimals + 1) }
  })
  for (const rec of records) for (const res of rec.results) if (res.paramId === paramId) pts.push({ t: rec.date, v: res.value })
  return pts.sort((a, b) => a.t - b.t)
}

export const round = (v: number, d: number) => Math.round(v * 10 ** d) / 10 ** d

export const rangeDays: Record<Range, number> = { '7j': 7, '30j': 30, '6m': 182 }
export const filterRange = (pts: Point[], r: Range, now = Date.now()) => pts.filter(p => p.t >= now - rangeDays[r] * DAY - DAY / 2)

export const latest = (paramId: string, scenario: ScenarioId, records: AnalysisRecord[]) => {
  const h = history(paramId, scenario, records)
  return h.length ? h[h.length - 1] : undefined
}

export function refFor(p: Param, scenario: ScenarioId): [number | null, number | null] {
  const tgt = SCENARIO[scenario].inrTarget
  if (p.id === 'inr' && tgt) return tgt
  if (p.id === 'tp' && tgt) return [null, null]
  return p.ref
}

export function statusOf(p: Param, v: number | undefined, scenario: ScenarioId): Status {
  if (v == null || p.notMeasured) return 'none'
  const [lo, hi] = refFor(p, scenario)
  const [clo, chi] = p.crit ?? [null, null]
  if ((clo != null && v < clo) || (chi != null && v > chi)) return 'alert'
  if ((lo != null && v < lo) || (hi != null && v > hi)) return 'warn'
  return 'ok'
}

export const fmt = (v: number | undefined, d = 1) => v == null || Number.isNaN(v) ? '—' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d })

export function fmtRef(p: Param, scenario: ScenarioId) {
  const [lo, hi] = refFor(p, scenario)
  const d = p.decimals
  const u = p.unit ? ' ' + p.unit : ''
  if (lo != null && hi != null) return `${fmt(lo, d)} – ${fmt(hi, d)}${u}`
  if (lo != null) return `≥ ${fmt(lo, d)}${u}`
  if (hi != null) return `< ${fmt(hi, d)}${u}`
  return 'Pas de valeur de référence'
}

export function trendOf(pts: Point[]) {
  if (pts.length < 2) return 0
  const a = pts[Math.max(0, pts.length - 4)].v, b = pts[pts.length - 1].v
  const rel = (b - a) / (Math.abs(a) || 1)
  return Math.abs(rel) < 0.03 ? 0 : rel > 0 ? 1 : -1
}

export const fmtDate = (t: number, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) => new Date(t).toLocaleDateString('fr-FR', opts)
export const fmtDateTime = (t: number) => new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Toutes les valeurs actuelles (dernière mesure) pour un scénario. */
export function currentValues(scenario: ScenarioId, records: AnalysisRecord[]) {
  const out: Record<string, number> = {}
  for (const p of PARAMS) { const l = latest(p.id, scenario, records); if (l) out[p.id] = l.v }
  return out
}

/** Résultat simulé d'une cartouche : valeur actuelle du scénario avec une petite variation analytique. */
export function simulateResult(paramId: string, scenario: ScenarioId) {
  const p = PARAM[paramId]
  const v = valuesFor(scenario)[paramId]
  const r = Math.random()
  return round(v * (1 + (r - 0.5) * 0.03), p.decimals)
}
