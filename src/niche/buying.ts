// Côté ACHAT : prix d'achat maximum, où acheter, comment acheter moins cher, signaux d'avance.
// Tout est calculé sur les observations importées ; sans données suffisantes, la valeur est « non mesurable ».
import { norm } from '../fastbuy/criteria'
import { ACTIVE_FRESH_DAYS, DAY, median, priceStats, r2 } from './stats'
import type { BuyChannel, LeadSignals, MarketStats, NicheSettings, Observation, Tactic } from './types'
import { MARKET_LABELS } from './types'

/**
 * Prix d'achat maximum B (prix affiché) tel que, revendu au prix prudent R :
 *   bénéfice net ≥ bénéfice minimum ET bénéfice net ≥ marge minimum × coût d'achat.
 * Coût d'achat = B × (1 + protection %) + protection fixe + port d'achat.
 */
export function maxBuyPrice(resalePrudent: number | null, resaleFees: number, s: NicheSettings): number | null {
  if (resalePrudent === null) return null
  const room = resalePrudent - resaleFees - s.prepCost - s.sellerShipping
  const k = 1 + s.buyerProtectionPct / 100
  const byMargin = (room / (1 + s.minMarginPct / 100) - s.buyerProtectionFixed - s.buyShipping) / k
  const byNet = (room - s.minNet - s.buyerProtectionFixed - s.buyShipping) / k
  const b = Math.min(byMargin, byNet)
  return b > 0 ? Math.floor(b * 2) / 2 : 0 // arrondi au 0,50 € inférieur
}

const fresh = (o: Observation, now: number) => o.status === 'actif' && now - Date.parse(o.statusAt) <= ACTIVE_FRESH_DAYS * DAY

export function buyChannels(obs: Observation[], resalePrudent: number | null, now: number): BuyChannel[] {
  const out: BuyChannel[] = []
  const group = (key: (o: Observation) => string | undefined, kind: BuyChannel['kind'], label: (k: string) => string) => {
    const m = new Map<string, Observation[]>()
    for (const o of obs) { const k = key(o); if (!k) continue; const l = m.get(k); if (l) l.push(o); else m.set(k, [o]) }
    if (m.size < 2 && kind === 'plateforme') return
    for (const [k, list] of m) {
      const act = priceStats(list.filter((o) => fresh(o, now)).map((o) => o.price))
      const sold = priceStats(list.filter((o) => o.status === 'vendu_confirme' && now - Date.parse(o.statusAt) <= 90 * DAY).map((o) => o.price))
      if (!act && !sold) continue
      const buy = act && act.n >= 3 ? act.q1 : sold && sold.n >= 3 ? sold.q1 : null
      out.push({ label: label(k), kind, activeQ1: act?.q1 ?? null, activeN: act?.n ?? 0, soldQ1: sold?.q1 ?? null, soldN: sold?.n ?? 0, gap: buy !== null && resalePrudent !== null ? r2(resalePrudent - buy) : null })
    }
  }
  group((o) => o.market, 'marche', (k) => MARKET_LABELS[k] ?? k)
  group((o) => o.platform, 'plateforme', (k) => k)
  return out.sort((a, b) => (b.gap ?? -1e9) - (a.gap ?? -1e9))
}

const saving = (sub: number[], ref: number | null) => {
  const m = median(sub)
  return m !== null && ref ? Math.round(((ref - m) / ref) * 100) : null
}

export function buyTactics(obs: Observation[], fr: MarketStats, channels: BuyChannel[], maxBuy: number | null, now: number): Tactic[] {
  const out: Tactic[] = []
  const frActive = obs.filter((o) => o.market === 'FR' && fresh(o, now))
  const refMed = fr.activePrice?.median ?? null

  if (maxBuy !== null && maxBuy > 0) {
    const under = frActive.filter((o) => o.price <= maxBuy).length
    const near = frActive.filter((o) => o.price > maxBuy && o.price <= maxBuy * 1.3).length
    out.push({ id: 'offre', title: `Acheter à ${maxBuy} € maximum`, detail: `${under} annonce(s) active(s) déjà sous ce prix ; ${near} entre ${maxBuy} € et +30 % : candidates à une offre au prix max.`, savingPct: null, n: under + near })
  }
  const old = frActive.filter((o) => o.listedAt && now - Date.parse(o.listedAt) > 30 * DAY)
  if (old.length >= 3) out.push({ id: 'anciennes', title: 'Annonces en ligne depuis plus de 30 jours', detail: `${old.length} annonce(s) : vendeurs à relancer avec une offre (prix médian observé ${median(old.map((o) => o.price))} €).`, savingPct: saving(old.map((o) => o.price), refMed), n: old.length })
  const noBrand = frActive.filter((o) => !o.brand.trim())
  if (noBrand.length >= 3 && noBrand.length < frActive.length) out.push({ id: 'sans_marque', title: 'Annonces sans marque renseignée', detail: `${noBrand.length} annonce(s) moins visibles dans les recherches par marque.`, savingPct: saving(noBrand.map((o) => o.price), refMed), n: noBrand.length })
  const fewPh = frActive.filter((o) => o.photos.length > 0 && o.photos.length <= 2)
  if (fewPh.length >= 3) out.push({ id: 'peu_photos', title: 'Annonces avec 1 ou 2 photos', detail: `${fewPh.length} annonce(s) mal présentées : moins de concurrence d’acheteurs.`, savingPct: saving(fewPh.map((o) => o.price), refMed), n: fewPh.length })
  const lots = frActive.filter((o) => /\blots?\b/.test(norm(o.title)))
  if (lots.length >= 2) out.push({ id: 'lots', title: 'Lots', detail: `${lots.length} lot(s) à racheter puis revendre à l’unité (vérifie le nombre de pièces).`, savingPct: null, n: lots.length })

  // saison : mois où le prix vendu médian est le plus bas (au moins 9 mois de données couverts)
  const soldAll = obs.filter((o) => o.market === 'FR' && o.status === 'vendu_confirme')
  const months = new Map<number, number[]>()
  for (const o of soldAll) { const m = new Date(o.statusAt).getMonth(); const l = months.get(m); if (l) l.push(o.price); else months.set(m, [o.price]) }
  const usable = [...months.entries()].filter(([, l]) => l.length >= 3)
  if (usable.length >= 9) {
    const meds = usable.map(([m, l]) => [m, median(l)!] as const).sort((a, b) => a[1] - b[1])
    const name = (m: number) => new Date(2026, m, 1).toLocaleDateString('fr-FR', { month: 'long' })
    out.push({ id: 'saison', title: `Acheter en ${name(meds[0][0])}, revendre en ${name(meds[meds.length - 1][0])}`, detail: `Prix vendu médian : ${meds[0][1]} € au plus bas, ${meds[meds.length - 1][1]} € au plus haut (${soldAll.length} ventes).`, savingPct: Math.round(((meds[meds.length - 1][1] - meds[0][1]) / meds[meds.length - 1][1]) * 100), n: soldAll.length })
  }
  const bestMarket = channels.find((c) => c.kind === 'marche' && c.label !== MARKET_LABELS.FR && c.gap !== null && c.activeN >= 3)
  const frCh = channels.find((c) => c.label === MARKET_LABELS.FR)
  if (bestMarket && frCh?.activeQ1 && bestMarket.activeQ1 !== null && bestMarket.activeQ1 < frCh.activeQ1 * 0.85)
    out.push({ id: 'marche', title: `Acheter en ${bestMarket.label}`, detail: `Q1 des annonces ${bestMarket.activeQ1} € contre ${frCh.activeQ1} € en France (hors port international).`, savingPct: Math.round(((frCh.activeQ1 - bestMarket.activeQ1) / frCh.activeQ1) * 100), n: bestMarket.activeN })
  const plats = channels.filter((c) => c.kind === 'plateforme' && c.activeQ1 !== null && c.activeN >= 3).sort((a, b) => a.activeQ1! - b.activeQ1!)
  if (plats.length >= 2) out.push({ id: 'plateforme', title: `Acheter sur ${plats[0].label}`, detail: `Q1 des annonces ${plats[0].activeQ1} € contre ${plats[plats.length - 1].activeQ1} € sur ${plats[plats.length - 1].label}.`, savingPct: Math.round(((plats[plats.length - 1].activeQ1! - plats[0].activeQ1!) / plats[plats.length - 1].activeQ1!) * 100), n: plats[0].activeN })
  return out
}

export function leadSignals(obs: Observation[], fr: MarketStats, others: MarketStats[], now: number): LeadSignals {
  const notes: string[] = []
  const frObs = obs.filter((o) => o.market === 'FR')
  const covFrom = fr.coverage.from ? Date.parse(fr.coverage.from) : Infinity
  let acceleration: number | null = null
  if (covFrom <= now - 30 * DAY && fr.sold30 >= 4) {
    const base = ((fr.sold30 - fr.sold7) / 23) * 7
    acceleration = r2(fr.sold7 / Math.max(base, 0.5))
  }
  const sold = frObs.filter((o) => o.status === 'vendu_confirme')
  const recent = sold.filter((o) => now - Date.parse(o.statusAt) <= 30 * DAY).map((o) => o.price)
  const before = sold.filter((o) => { const a = now - Date.parse(o.statusAt); return a > 30 * DAY && a <= 90 * DAY }).map((o) => o.price)
  const priceMomentum = recent.length >= 4 && before.length >= 4 ? Math.round(((median(recent)! - median(before)!) / median(before)!) * 100) : null
  const listed = (a: number, b: number) => frObs.filter((o) => o.listedAt && now - Date.parse(o.listedAt) > a * DAY && now - Date.parse(o.listedAt) <= b * DAY).length
  const n1 = listed(0, 30), n0 = listed(30, 60)
  const supplyGrowth = n0 >= 4 && covFrom <= now - 60 * DAY ? Math.round(((n1 - n0) / n0) * 100) : null
  const rising = others.filter((m) => m.trend !== null && m.trend >= 0.5 && m.sold30 >= 4).sort((a, b) => (b.trend ?? 0) - (a.trend ?? 0))[0]
  const foreignLead = rising && (fr.trend === null || fr.trend < 0.2) ? `${MARKET_LABELS[rising.market] ?? rising.market} +${Math.round((rising.trend ?? 0) * 100)} % sur 30 j, France ${fr.trend === null ? 'non mesurée' : `${Math.round(fr.trend * 100)} %`}` : null

  let score = 0
  let parts = 0
  if (acceleration !== null) { parts++; score += Math.max(0, Math.min(100, (acceleration - 0.8) * 100)); if (acceleration >= 1.5) notes.push(`Ventes de la semaine ×${acceleration} vs rythme habituel`) }
  if (fr.trend !== null) { parts++; score += Math.max(0, Math.min(100, fr.trend * 100)) }
  if (priceMomentum !== null) { parts++; score += Math.max(0, Math.min(100, priceMomentum * 4)); if (priceMomentum >= 10) notes.push(`Prix vendu médian +${priceMomentum} %`) }
  // la demande monte plus vite que l'offre nouvelle : fenêtre d'avance
  if (supplyGrowth !== null && fr.trend !== null) { parts++; const gap = fr.trend * 100 - supplyGrowth; score += Math.max(0, Math.min(100, 50 + gap)); if (gap >= 30) notes.push(`Demande +${Math.round(fr.trend * 100)} % mais nouvelles annonces ${supplyGrowth >= 0 ? '+' : ''}${supplyGrowth} %`) }
  if (foreignLead) { parts++; score += 80; notes.push(`En hausse à l’étranger avant la France : ${foreignLead}`) }
  return { acceleration, priceMomentum, supplyGrowth, foreignLead, score: parts ? Math.round(score / parts) : 0, notes }
}

