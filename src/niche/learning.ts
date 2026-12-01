// Apprentissage continu (mensuel) :
//  · on fige des prédictions (score, ventes/30 j, prix médian) pour chaque niche ;
//  · 30 jours plus tard, on les compare aux ventes CONFIRMÉES réellement observées sur la période suivante ;
//  · on mesure la précision (erreur absolue, erreur de prix, taux de réussite, corrélation de rang) ;
//  · on propose de nouveaux poids — appliqués seulement après validation humaine.
import { uid } from '../lib/format'
import { PART_LABELS } from './scoring'
import { DAY, median, r2 } from './stats'
import type { Evaluation, NicheResult, Observation, Prediction, ScoreParts, Weights } from './types'

export function snapshotPredictions(results: NicheResult[], at: string): Prediction[] {
  return results
    .filter((r) => r.fr.sold90 > 0)
    .map((r) => ({
      key: r.key,
      at,
      score: r.score,
      sold30: r.fr.sold30,
      medianPrice: r.fr.soldPrice?.median ?? null,
      net: r.profit.net,
      parts: r.parts,
      supplyMonths: r.supplyMonths,
      flags: r.flags,
    }))
}

/** Rangs avec ex æquo moyennés. */
function ranks(xs: number[]): number[] {
  const idx = xs.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0])
  const r = new Array<number>(xs.length)
  for (let i = 0; i < idx.length; ) {
    let j = i
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++
    for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1
    i = j + 1
  }
  return r
}

export function spearman(a: number[], b: number[]): number | null {
  if (a.length < 5 || a.length !== b.length) return null
  const ra = ranks(a)
  const rb = ranks(b)
  const ma = ra.reduce((s, x) => s + x, 0) / ra.length
  const mb = rb.reduce((s, x) => s + x, 0) / rb.length
  let num = 0, da = 0, db = 0
  for (let i = 0; i < ra.length; i++) {
    num += (ra[i] - ma) * (rb[i] - mb)
    da += (ra[i] - ma) ** 2
    db += (rb[i] - mb) ** 2
  }
  return da && db ? r2(num / Math.sqrt(da * db)) : null
}

export interface Outcome {
  pred: Prediction
  sold: number
  medianPrice: number | null
}

/**
 * Évalue un lot de prédictions. `obsFor` renvoie les observations FR de la niche.
 * Une prédiction n'est évaluable que si les données couvrent les 30 jours qui la suivent (`dataUntil`).
 */
export function evaluatePredictions(preds: Prediction[], obsFor: (p: Prediction) => Observation[], dataUntil: number, current: Map<string, NicheResult>, now: number): Evaluation | null {
  if (!preds.length) return null
  const at = Date.parse(preds[0].at)
  if (dataUntil < at + 30 * DAY - 2 * DAY || now < at + 30 * DAY) return null
  const outcomes: Outcome[] = preds.map((p) => {
    const win = obsFor(p).filter((o) => o.market === 'FR' && o.status === 'vendu_confirme' && Date.parse(o.statusAt) > at && Date.parse(o.statusAt) <= at + 30 * DAY)
    return { pred: p, sold: win.length, medianPrice: median(win.map((o) => o.price)) }
  })
  const n = outcomes.length
  const maeSales = r2(outcomes.reduce((s, o) => s + Math.abs(o.sold - o.pred.sold30), 0) / n)
  const priced = outcomes.filter((o) => o.pred.medianPrice && o.medianPrice)
  const mapePrice = priced.length ? r2((priced.reduce((s, o) => s + Math.abs(o.medianPrice! - o.pred.medianPrice!) / o.pred.medianPrice!, 0) / priced.length) * 100) : null
  const strong = outcomes.filter((o) => o.pred.score >= 60)
  const success = (o: Outcome) => o.sold >= Math.max(1, 0.5 * o.pred.sold30) && (!o.pred.medianPrice || !o.medianPrice || o.medianPrice >= 0.85 * o.pred.medianPrice)
  const hitRate = strong.length ? r2(strong.filter(success).length / strong.length) : null
  const observed = outcomes.map((o) => o.sold)
  const rankCorr = spearman(outcomes.map((o) => o.pred.score), observed)
  const componentCorr: Evaluation['componentCorr'] = {}
  for (const k of Object.keys(PART_LABELS) as (keyof ScoreParts)[]) componentCorr[k] = spearman(outcomes.map((o) => o.pred.parts[k]), observed)

  const saturated: string[] = []
  const rising: string[] = []
  for (const p of preds) {
    const cur = current.get(p.key.id)
    if (!cur) continue
    if (cur.supplyMonths !== null && cur.supplyMonths >= 3 && (p.supplyMonths === null || cur.supplyMonths >= 1.5 * p.supplyMonths) && !p.flags.includes('saturee')) saturated.push(p.key.label)
    if (cur.flags.includes('emergente') && !p.flags.includes('emergente')) rising.push(p.key.label)
  }
  return {
    id: uid(),
    at: new Date(now).toISOString(),
    predictedAt: preds[0].at,
    n,
    maeSales,
    mapePrice,
    hitRate,
    rankCorr,
    componentCorr,
    suggestedWeights: null,
    saturated,
    rising,
    notes: '',
  }
}

/**
 * Ajuste les poids selon la corrélation de chaque composante avec les ventes observées.
 * Prudence : ajustement borné (×0,5 à ×1,5) et seulement avec assez de niches évaluées.
 */
export function suggestWeights(current: Weights, corr: Evaluation['componentCorr'], n: number): Weights | null {
  if (n < 10) return null
  const keys = Object.keys(current) as (keyof Weights)[]
  const raw = Object.fromEntries(keys.map((k) => [k, current[k] * (1 + Math.max(-0.5, Math.min(0.5, corr[k] ?? 0)))])) as unknown as Weights
  const total = keys.reduce((s, k) => s + raw[k], 0) || 1
  return Object.fromEntries(keys.map((k) => [k, Math.round((raw[k] / total) * 100)])) as unknown as Weights
}
