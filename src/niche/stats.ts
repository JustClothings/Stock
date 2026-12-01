// Statistiques calculées uniquement à partir des observations importées.
// Une vente = statut `vendu_confirme`. Les annonces disparues / supprimées sont comptées À PART et ne gonflent jamais la demande.
import type { Coverage, MarketStats, Observation, PriceStats } from './types'

export const DAY = 86_400_000
export const r2 = (n: number) => Math.round(n * 100) / 100

/** Quantile par interpolation linéaire (méthode R-7, celle d'Excel/NumPy). */
export function quantile(sorted: number[], q: number): number {
  if (!sorted.length) return NaN
  const pos = (sorted.length - 1) * q
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (pos - lo)
}

export function priceStats(prices: number[]): PriceStats | null {
  const s = prices.filter((p) => Number.isFinite(p) && p > 0).sort((a, b) => a - b)
  if (!s.length) return null
  return { n: s.length, min: s[0], q1: r2(quantile(s, 0.25)), median: r2(quantile(s, 0.5)), q3: r2(quantile(s, 0.75)), max: s[s.length - 1] }
}

export const median = (xs: number[]) => {
  if (!xs.length) return null
  const s = [...xs].sort((a, b) => a - b)
  return quantile(s, 0.5)
}

const ts = (iso?: string) => (iso ? Date.parse(iso) : NaN)

export function coverageOf(obs: Observation[]): Coverage {
  let lo = Infinity
  let hi = -Infinity
  for (const o of obs) {
    for (const t of [ts(o.statusAt), ts(o.listedAt)]) {
      if (!Number.isFinite(t)) continue
      if (t < lo) lo = t
      if (t > hi) hi = t
    }
  }
  if (!Number.isFinite(lo)) return { from: null, to: null, days: 0 }
  return { from: new Date(lo).toISOString(), to: new Date(hi).toISOString(), days: Math.max(1, Math.round((hi - lo) / DAY)) }
}

/** Une annonce active n'est comptée « disponible » que si elle a été vue récemment. */
export const ACTIVE_FRESH_DAYS = 14

export function marketStats(obs: Observation[], market: string, now: number): MarketStats {
  const inWin = (o: Observation, from: number, to = 0) => {
    const t = ts(o.statusAt)
    return t <= now - to * DAY && t > now - from * DAY
  }
  const sold = obs.filter((o) => o.status === 'vendu_confirme')
  const sold90 = sold.filter((o) => inWin(o, 90))
  const active = obs.filter((o) => o.status === 'actif' && inWin(o, ACTIVE_FRESH_DAYS))
  const cov = coverageOf(obs)
  const days = sold90
    .map((o) => (Number.isFinite(ts(o.listedAt)) ? (ts(o.statusAt) - ts(o.listedAt!)) / DAY : NaN))
    .filter((d) => Number.isFinite(d) && d >= 0)
  // tendance : uniquement si les données couvrent les 60 derniers jours
  const covFrom = cov.from ? Date.parse(cov.from) : Infinity
  const covTo = cov.to ? Date.parse(cov.to) : -Infinity
  const canTrend = covFrom <= now - 60 * DAY && covTo >= now - 10 * DAY
  const a = sold.filter((o) => inWin(o, 30)).length
  const b = sold.filter((o) => inWin(o, 60, 30)).length
  const favs = obs.map((o) => o.favourites).filter((x): x is number => typeof x === 'number')
  return {
    market,
    sold7: sold.filter((o) => inWin(o, 7)).length,
    sold30: a,
    sold90: sold90.length,
    soldTotal: sold.length,
    disappeared30: obs.filter((o) => o.status === 'disparu' && inWin(o, 30)).length,
    deleted30: obs.filter((o) => o.status === 'supprime' && inWin(o, 30)).length,
    active: active.length,
    soldPrice: priceStats(sold90.map((o) => o.price)),
    activePrice: priceStats(active.map((o) => o.price)),
    medianDaysToSell: days.length ? r2(median(days)!) : null,
    daysToSellN: days.length,
    trend: canTrend && a + b >= 4 ? r2((a - b) / Math.max(b, 1)) : null,
    coverage: cov,
    favouritesMedian: favs.length ? median(favs) : null,
    lastUpdate: cov.to,
  }
}

/**
 * Fusion de deux observations d'une même annonce :
 * une vente confirmée n'est jamais rétrogradée ; sinon la plus récente gagne.
 */
export function mergeObs(prev: Observation | undefined, next: Observation): Observation {
  if (!prev) return next
  const keep = prev.status === 'vendu_confirme' && next.status !== 'vendu_confirme' ? prev : ts(next.statusAt) >= ts(prev.statusAt) ? next : prev
  const other = keep === prev ? next : prev
  const listed = [prev.listedAt, next.listedAt].filter(Boolean).sort()[0]
  return {
    ...other,
    ...keep,
    listedAt: listed,
    photos: keep.photos.length ? keep.photos : other.photos,
    title: keep.title || other.title,
    brand: keep.brand || other.brand,
    category: keep.category || other.category,
    subcategory: keep.subcategory || other.subcategory,
    purchasePrice: keep.purchasePrice ?? other.purchasePrice,
  }
}

/**
 * Deux instantanés successifs d'une même recherche (même source, même périmètre) :
 * une annonce active dans l'ancien et absente du nouveau devient « disparue » — jamais « vendue ».
 */
export function detectDisappearances(previousActive: Observation[], newSnapshot: Observation[], snapshotAt: string, batchId: string): Observation[] {
  const seen = new Set(newSnapshot.map((o) => o.id))
  return previousActive
    .filter((o) => o.status === 'actif' && !seen.has(o.id) && ts(o.statusAt) < ts(snapshotAt))
    .map((o) => ({ ...o, status: 'disparu' as const, statusAt: snapshotAt, batchId }))
}
