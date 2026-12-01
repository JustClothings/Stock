// Rentabilité et indice /100. L'indice classe des niches ; il ne prédit pas qu'un article se vendra.
// La « confiance » mesure la solidité statistique (taille d'échantillon, période couverte) et s'affiche à part.
import type { Platform } from '../types'
import { norm } from '../fastbuy/criteria'
import { platformFee } from '../lib/calc'
import { matchesNiche, isMainstream, obsTerms } from './discovery'
import { marketStats, r2 } from './stats'
import { buyChannels, buyTactics, leadSignals, maxBuyPrice } from './buying'
import type { MarketStats, NicheFlag, NicheKey, NicheResult, NicheSettings, Observation, PhotoScore, Profitability, ScoreParts, Weights } from './types'

export const DEFAULT_WEIGHTS: Weights = { demand: 25, speed: 15, margin: 25, competition: 15, reliability: 12, quality: 8 }
export const PART_LABELS: Record<keyof ScoreParts, string> = {
  demand: 'Demande observée',
  speed: 'Vitesse de vente',
  margin: 'Marge potentielle',
  competition: 'Concurrence',
  reliability: 'Fiabilité des données',
  quality: 'Qualité / état',
}

const clamp = (x: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, x))
const lin = (x: number, a: number, b: number) => clamp(((x - a) / (b - a)) * 100)

export function profitability(fr: MarketStats, s: NicheSettings, platforms: Platform[]): Profitability {
  const resale = fr.soldPrice && fr.soldPrice.n >= 3 ? fr.soldPrice.q1 : null
  let buy: number | null = null
  let buySource = 'Non mesuré'
  if (fr.activePrice && fr.activePrice.n >= 5) {
    buy = fr.activePrice.q1
    buySource = `1er quartile des ${fr.activePrice.n} annonces actives observées`
  } else if (fr.soldPrice && fr.soldPrice.n >= 5) {
    buy = fr.soldPrice.min + (fr.soldPrice.q1 - fr.soldPrice.min) * 0.4
    buySource = `Bas de la fourchette des ${fr.soldPrice.n} ventes confirmées (pas assez d’annonces actives)`
  }
  const protection = buy !== null ? (buy * s.buyerProtectionPct) / 100 + s.buyerProtectionFixed : 0
  const buyCost = buy !== null ? buy + protection + s.buyShipping : null
  const fees = resale !== null ? platformFee(resale, platforms.find((p) => p.name === s.resalePlatform)) : 0
  const net = resale !== null && buyCost !== null ? r2(resale - buyCost - fees - s.prepCost - s.sellerShipping) : null
  return {
    resalePrudent: resale,
    buyPrice: buy !== null ? r2(buy) : null,
    buySource,
    fees: r2(fees + protection),
    prep: s.prepCost,
    shipping: r2(s.buyShipping + s.sellerShipping),
    net,
    marginPct: net !== null && buyCost ? r2((net / buyCost) * 100) : null,
  }
}

export function confidenceOf(fr: MarketStats): number {
  const n = fr.sold90
  const cov = fr.coverage.days
  return r2(Math.min(1, Math.sqrt(n / 30)) * Math.min(1, cov / 60))
}

export function scoreParts(fr: MarketStats, p: Profitability, photoProduct: number | null): ScoreParts {
  const supply = fr.sold30 > 0 ? fr.active / fr.sold30 : null
  return {
    demand: Math.round(clamp((100 * Math.log1p(fr.sold30)) / Math.log1p(40))),
    speed: fr.medianDaysToSell === null ? 40 : Math.round(lin(-Math.log(Math.max(1, fr.medianDaysToSell)), -Math.log(60), -Math.log(2))),
    margin: p.net === null || p.marginPct === null ? 0 : p.net <= 0 ? 0 : Math.round(0.6 * lin(p.marginPct, 0, 150) + 0.4 * lin(p.net, 0, 30)),
    // pas d'annonces actives mesurées = concurrence inconnue → neutre bas
    competition: supply === null ? (fr.sold30 > 0 ? 40 : 0) : fr.activePrice === null ? 40 : Math.round(lin(-Math.log(Math.max(0.1, supply)), -Math.log(6), -Math.log(0.5))),
    reliability: Math.round(100 * (0.6 * Math.sqrt(Math.min(1, fr.sold90 / 50)) + 0.4 * Math.min(1, fr.coverage.days / 90))),
    quality: photoProduct === null ? 50 : Math.round(photoProduct),
  }
}

export function weighted(parts: ScoreParts, w: Weights): number {
  const keys = Object.keys(w) as (keyof ScoreParts)[]
  const total = keys.reduce((s, k) => s + Math.max(0, w[k]), 0) || 1
  return Math.round(keys.reduce((s, k) => s + parts[k] * Math.max(0, w[k]), 0) / total)
}

export interface Index {
  obs: Observation[]
  terms: Map<string, Set<string>>
  byCat: Map<string, Observation[]>
}

export function buildIndex(obs: Observation[], ignore: string[]): Index {
  const extra = new Set(ignore.map(norm))
  const byCat = new Map<string, Observation[]>()
  const push = (k: string, o: Observation) => { const l = byCat.get(k); if (l) l.push(o); else byCat.set(k, [o]) }
  for (const o of obs) {
    const a = norm(o.category)
    const b = norm(o.subcategory)
    push(a, o)
    if (b && b !== a) push(b, o)
  }
  return { obs, terms: new Map(obs.map((o) => [o.id, obsTerms(o, extra)])), byCat }
}

export function nicheObservations(ix: Index, k: NicheKey): Observation[] {
  const pool = k.category ? ix.byCat.get(norm(k.category)) ?? [] : ix.obs
  return pool.filter((o) => matchesNiche(o, k, ix.terms.get(o.id) ?? new Set()))
}

export function evaluateNiche(k: NicheKey, obs: Observation[], s: NicheSettings, platforms: Platform[], photos: Map<string, PhotoScore>, now: number): NicheResult {
  const byMarket = new Map<string, Observation[]>()
  for (const o of obs) { const l = byMarket.get(o.market); if (l) l.push(o); else byMarket.set(o.market, [o]) }
  const fr = marketStats(byMarket.get('FR') ?? [], 'FR', now)
  const markets = [...byMarket.entries()].filter(([m]) => m !== 'FR').map(([m, list]) => marketStats(list, m, now)).sort((a, b) => b.sold90 - a.sold90)
  const profit = profitability(fr, s, platforms)
  const ph = obs.map((o) => photos.get(o.id)).filter((x): x is PhotoScore => !!x)
  const prod = ph.map((p) => p.product).filter((x): x is number => x !== null)
  const pres = ph.map((p) => p.presentation).filter((x): x is number => x !== null)
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)
  const photo = { product: avg(prod), presentation: avg(pres), n: ph.length }
  const parts = scoreParts(fr, profit, photo.product)
  const score = weighted(parts, s.weights)
  const confidence = confidenceOf(fr)
  const supplyMonths = fr.sold30 > 0 && fr.activePrice ? r2(fr.active / fr.sold30) : null
  const firstSeen = obs.reduce<string | null>((m, o) => { const t = o.listedAt || o.statusAt; return !m || t < m ? t : m }, null)

  const resaleFee = profit.resalePrudent !== null ? platformFee(profit.resalePrudent, platforms.find((p) => p.name === s.resalePlatform)) : 0
  const maxBuy = maxBuyPrice(profit.resalePrudent, resaleFee, s)
  const channels = buyChannels(obs, profit.resalePrudent, now)
  const tactics = buyTactics(obs, fr, channels, maxBuy, now)
  const lead = leadSignals(obs, fr, markets, now)

  const flags: NicheFlag[] = []
  const reasons: string[] = []
  const warnings: string[] = []
  const lowSample = fr.sold90 < s.minSample
  if (lowSample) { flags.push('echantillon_faible'); warnings.push(`Seulement ${fr.sold90} vente(s) confirmée(s) en France sur 90 j (minimum ${s.minSample}) : chiffres indicatifs.`) }
  if (fr.disappeared30 > 0) warnings.push(`${fr.disappeared30} annonce(s) disparue(s) sur 30 j non comptée(s) comme ventes (vente non prouvée).`)
  if (fr.activePrice === null) warnings.push('Nombre d’annonces actives non mesuré : concurrence estimée par défaut.')
  if (fr.medianDaysToSell === null) warnings.push('Délai de vente non mesurable (date de mise en ligne absente).')
  if (fr.trend === null) warnings.push('Tendance non calculable (moins de 60 jours de données récentes).')

  const saturated = supplyMonths !== null && (supplyMonths >= 6 || (fr.trend !== null && fr.trend <= -0.3 && supplyMonths >= 3))
  if (saturated) { flags.push('saturee'); reasons.push(`Offre ≈ ${supplyMonths} mois de ventes`) }
  if (!lowSample) {
    if (fr.sold30 >= 15) { flags.push('forte_demande'); reasons.push(`${fr.sold30} ventes confirmées sur 30 j`) }
    if (supplyMonths !== null && supplyMonths <= 1 && fr.sold30 >= 3) { flags.push('faible_concurrence'); reasons.push(`${fr.active} annonces actives pour ${fr.sold30} ventes/mois`) }
    if (fr.activePrice && fr.soldPrice && fr.activePrice.n >= 5 && fr.activePrice.q1 <= 0.6 * fr.soldPrice.median) { flags.push('sous_evaluee'); reasons.push(`25 % des annonces à ≤ ${fr.activePrice.q1} € pour un prix vendu médian de ${fr.soldPrice.median} €`) }
    const emergingAge = firstSeen ? (now - Date.parse(firstSeen)) / 86_400_000 <= 120 : false
    if (fr.trend !== null && fr.trend >= 0.5 && fr.sold30 >= 4 && !saturated && (emergingAge || (supplyMonths !== null && supplyMonths <= 1.5))) { flags.push('emergente'); reasons.push(`Ventes +${Math.round(fr.trend * 100)} % vs mois précédent`) }
    const pepite = score >= 65 && profit.net !== null && profit.net >= s.minNet && (profit.marginPct ?? 0) >= s.minMarginPct
      && profit.buyPrice !== null && profit.buyPrice <= s.maxBuyPrice && fr.sold30 >= 4 && !saturated && confidence >= 0.35
    if (pepite) { flags.push('pepite'); reasons.unshift(`Achat ≈ ${profit.buyPrice} €, bénéfice net prudent ≈ ${profit.net} €`) }
    const avoid = saturated || (profit.net !== null && profit.net <= 0) || (fr.medianDaysToSell !== null && fr.medianDaysToSell > 45)
    if (avoid) { flags.push('a_eviter'); if (profit.net !== null && profit.net <= 0) reasons.push(`Bénéfice net prudent négatif (${profit.net} €)`); if ((fr.medianDaysToSell ?? 0) > 45) reasons.push(`Délai médian de vente ${fr.medianDaysToSell} j`) }
  }
  if (!saturated && lead.score >= 60 && (fr.sold30 >= 4 || lead.foreignLead)) { flags.unshift('avance'); reasons.unshift(...lead.notes.slice(0, 2)) }
  if (k.brand && !isMainstream(k.brand)) reasons.push('Marque peu connue')

  return { key: k, fr, markets, profit, parts, score, confidence, supplyMonths, photo, maxBuy, channels, tactics, lead, flags, reasons, warnings, firstSeen, computedAt: new Date(now).toISOString() }
}

export function evaluateAll(keys: NicheKey[], ix: Index, s: NicheSettings, platforms: Platform[], photos: Map<string, PhotoScore>, now: number): NicheResult[] {
  const seen = new Set<string>()
  const out: NicheResult[] = []
  for (const k of keys) {
    if (seen.has(k.id)) continue
    seen.add(k.id)
    out.push(evaluateNiche(k, nicheObservations(ix, k), s, platforms, photos, now))
  }
  return out
}
