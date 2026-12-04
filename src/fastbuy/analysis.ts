// Analyse préliminaire locale : < 1 ms, sans réseau. Sert à trier, prioriser et notifier sans attendre l'IA.
import type { Platform } from '../types'
import { platformFee } from '../lib/calc'
import { bestProfile, norm } from './criteria'
import { HIGH_RISK_BRANDS } from './defaults'
import type { ReferenceCache } from './references'
import { PRIORITY_ORDER, type AiAnalysis, type CostBreakdown, type FastBuySettings, type Listing, type Opportunity, type Prelim, type Priority, type SearchProfile, type Verdict } from './types'

const r2 = (n: number) => Math.round(n * 100) / 100
const clamp = (n: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, n))
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** recherche « mot entier » sur le texte normalisé (évite « fake » dans « fakelove », etc.) */
const wordRe = (k: string) => new RegExp(`(^|[^a-z0-9])${esc(norm(k))}($|[^a-z0-9])`)
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

export function costOf(l: Listing, s: FastBuySettings): CostBreakdown {
  const buyerProtection = l.price > 0 ? r2((l.price * s.buyerProtectionPct) / 100 + s.buyerProtectionFixed) : 0
  const shipping = l.shipping ?? s.defaultShipping
  return { price: l.price, buyerProtection, shipping, total: r2(l.price + buyerProtection + shipping) }
}

export function resaleNet(resale: number, s: FastBuySettings, platforms: Platform[]) {
  return r2(resale - platformFee(resale, platforms.find((p) => p.name === s.resalePlatform)))
}

/** Signaux de contrefaçon détectables sans IA. */
export function authHeuristics(l: Listing, s: FastBuySettings, refPrice: number | null) {
  const risks: string[] = []
  const positives: string[] = []
  let score = 85
  const text = ` ${norm(`${l.title} ${l.description}`)} `
  const hits = s.counterfeitKeywords.filter((k) => norm(k) && wordRe(k).test(text))
  if (hits.length) {
    score -= 45
    risks.push(`Mots suspects dans l'annonce : ${hits.slice(0, 4).map((h) => `« ${h.trim()} »`).join(', ')}`)
  }
  if (refPrice && l.price > 0) {
    const ratio = l.price / refPrice
    if (ratio < 0.25) {
      score -= 30
      risks.push(`Prix à ${Math.round(ratio * 100)} % de la valeur de référence : anormalement bas`)
    } else if (ratio < 0.4) {
      score -= 12
      risks.push(`Prix à ${Math.round(ratio * 100)} % de la référence : à vérifier`)
    }
  }
  if (!l.photos.length) {
    score -= 15
    risks.push('Aucune photo disponible')
  } else if (l.photos.length < 3) {
    score -= 6
    risks.push('Peu de photos (moins de 3)')
  }
  if (l.sellerReviews === 0) {
    score -= 10
    risks.push('Vendeur sans aucune évaluation')
  }
  if (l.sellerRating !== undefined && l.sellerRating > 0 && l.sellerRating < 4) {
    score -= 10
    risks.push(`Note vendeur faible (${l.sellerRating.toFixed(1)}/5)`)
  }
  if (/facture|certificat|ticket de caisse|preuve d.achat|carte d.authenticite|entrupy/.test(text)) {
    score += 6
    positives.push("Preuve d'achat / certificat mentionné")
  }
  if ((l.sellerReviews ?? 0) >= 50 && (l.sellerRating ?? 0) >= 4.7) {
    score += 4
    positives.push('Vendeur expérimenté et bien noté')
  }
  const brandText = norm(`${l.brand} ${l.title}`)
  const highRiskBrand = HIGH_RISK_BRANDS.some((b) => brandText.includes(b))
  if (highRiskBrand) {
    score -= 5
    risks.push('Marque très contrefaite : analyse approfondie recommandée')
  }
  // sans photo, impossible de juger l'authenticité : le score reste plafonné
  if (!l.photos.length) score = Math.min(score, 60)
  return { score: clamp(Math.round(score)), risks, positives, highRiskBrand, hits }
}

/** Verdict + priorité à partir des chiffres (utilisé pour le préliminaire et pour le résultat final). */
export function decide(args: { matched: boolean; profile: SearchProfile | null; authScore: number; profit: number | null; margin: number | null; attentionNow?: boolean }): { verdict: Verdict; priority: Priority; score: number; failed: string[] } {
  const { matched, profile, authScore, profit, margin } = args
  if (!matched || !profile) return { verdict: 'hors_criteres', priority: 'basse', score: 0, failed: [] }
  if (authScore < 50) return { verdict: 'risque', priority: 'normale', score: Math.round(authScore / 2), failed: [] }
  if (profit === null || margin === null) {
    return { verdict: 'a_verifier', priority: 'normale', score: Math.round(authScore * 0.5), failed: [] }
  }
  const okProfit = profit >= profile.minProfit
  const okMargin = margin * 100 >= profile.minMarginPct
  if (!okProfit || !okMargin) {
    return { verdict: 'hors_criteres', priority: 'basse', score: 0, failed: [!okProfit ? 'bénéfice min' : 'marge min'] }
  }
  const pScore = Math.min(1, profit / Math.max(1, profile.minProfit * 3)) * 50
  const mScore = Math.min(1, margin / Math.max(0.01, (profile.minMarginPct / 100) * 3)) * 20
  const score = Math.round(pScore + mScore + authScore * 0.3)
  let priority: Priority = score >= 80 ? 'urgente' : score >= 65 ? 'haute' : score >= 45 ? 'normale' : 'basse'
  const verdict: Verdict = authScore >= 70 ? 'opportunite' : 'a_verifier'
  if (verdict === 'a_verifier' && priority === 'urgente') priority = 'haute'
  if (args.attentionNow && verdict === 'opportunite') priority = PRIORITY_ORDER[Math.max(0, PRIORITY_ORDER.indexOf(priority) - 1)]
  return { verdict, priority, score, failed: [] }
}

export function prelimAnalysis(l: Listing, s: FastBuySettings, refs: ReferenceCache, platforms: Platform[]): Prelim {
  const t0 = now()
  const match = bestProfile(l, s.profiles)
  const cost = costOf(l, s)
  const ref = refs.lookup(l)
  const auth = authHeuristics(l, s, ref?.price ?? null)
  const resale = ref?.price ?? null
  const net = resale !== null ? resaleNet(resale, s, platforms) : null
  const profit = net !== null ? r2(net - cost.total) : null
  const margin = profit !== null && cost.total > 0 ? profit / cost.total : null
  const d = decide({ matched: match.ok, profile: match.profile, authScore: auth.score, profit, margin })
  return {
    matchedProfileId: match.ok ? match.profile!.id : null,
    matchedProfileName: match.profile?.name ?? '',
    failed: [...match.failed, ...d.failed],
    cost,
    refPrice: resale,
    refSource: ref?.source ?? 'Aucune référence (ajoute-en dans Critères ou lance l’IA)',
    resaleEstimate: resale,
    resaleNet: net,
    profit,
    margin,
    authScore: auth.score,
    risks: auth.risks,
    positives: auth.positives,
    score: d.score,
    priority: d.priority,
    verdict: d.verdict,
    highRiskBrand: auth.highRiskBrand,
    durationMs: Math.round((now() - t0) * 1000) / 1000,
  }
}

/** Fusionne l'analyse préliminaire et l'analyse IA (l'approfondie prime sur la rapide). */
export function finalize(o: Pick<Opportunity, 'prelim' | 'ai' | 'deepAi' | 'listing'>, s: FastBuySettings, platforms: Platform[]): Opportunity['final'] {
  const p = o.prelim
  const ai: AiAnalysis | undefined = o.deepAi ?? o.ai
  const profile = s.profiles.find((x) => x.id === p.matchedProfileId) ?? null
  if (!ai) {
    return { authScore: p.authScore, resaleEstimate: p.resaleEstimate, profit: p.profit, margin: p.margin, priority: p.priority, verdict: p.verdict, risks: p.risks }
  }
  let auth = Math.round(0.7 * ai.authenticityScore + 0.3 * p.authScore)
  if (p.authScore < 45) auth = Math.min(auth, p.authScore) // mots suspects explicites : on ne remonte pas le score
  const risks = [...new Set([...ai.risks, ...p.risks])]
  if (ai.priceCoherence === 'trop_bas_suspect') auth = Math.min(auth, 60)
  const conf = clamp(ai.confidence, 0, 1)
  const resale = ai.resaleEstimate > 0
    ? p.refPrice !== null ? r2(conf * ai.resaleEstimate + (1 - conf) * p.refPrice) : ai.resaleEstimate
    : p.refPrice
  const net = resale !== null ? resaleNet(resale, s, platforms) : null
  const profit = net !== null ? r2(net - p.cost.total) : null
  const margin = profit !== null && p.cost.total > 0 ? profit / p.cost.total : null
  const d = decide({ matched: !!p.matchedProfileId, profile, authScore: auth, profit, margin, attentionNow: ai.attentionNow })
  return { authScore: auth, resaleEstimate: resale, profit, margin, priority: d.priority, verdict: d.verdict, risks }
}
