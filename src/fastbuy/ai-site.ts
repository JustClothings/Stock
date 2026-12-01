// Analyse IA en mode site : passe par ton propre compte Claude (capacité « sample »), sans clé API.
import { capability } from '../lib/site'
import type { AiOptions } from './ai'
import type { AiAnalysis, Listing, PriceCoherence, Prelim } from './types'

type SampleFn = {
  json: (input: string, opts?: { images?: Blob[]; modelTier?: string; signal?: AbortSignal; cache?: boolean }) => Promise<unknown>
  limits: () => Promise<{ images?: { maxCount: number; mediaTypes: string[] } }>
}

let ready = false
const sampleP = capability<SampleFn>('sample').then((s) => {
  ready = !!s
  return s
})
export const siteAiReady = () => ready

function dataUrlToBlob(u: string): Blob | null {
  const m = u.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/)
  if (!m) return null
  const bin = atob(m[2])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: m[1] })
}

const COHERENCE: PriceCoherence[] = ['coherent', 'bonne_affaire', 'trop_bas_suspect', 'trop_haut', 'inconnu']
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const num = (v: unknown, lo: number, hi: number) => {
  const n = typeof v === 'number' ? v : Number(v)
  return Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo))
}
const list = (v: unknown) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, 10) : [])

const CODES: Record<string, string> = {
  not_granted: 'Analyse IA non autorisée (accepte la demande de Claude pour l’activer)',
  sampling_disabled: 'Claude n’est pas disponible pour ce compte',
  rate_limited: 'Limite d’utilisation de Claude atteinte, réessaie plus tard',
  refused: 'Analyse refusée par Claude',
  invalid_json: 'Réponse IA illisible, réessaie',
  image_rejected: 'Photo refusée (format ou taille)',
  session_expired: 'Reconnecte-toi à Claude',
}

export async function analyzeSite(l: Listing, p: Prelim, opts: AiOptions): Promise<AiAnalysis> {
  const sample = await sampleP
  if (!sample) throw new Error('Analyse IA indisponible ici')
  const t0 = performance.now()
  const deep = opts.depth === 'approfondie'
  const lim = await sample.limits().catch(() => ({}) as Awaited<ReturnType<SampleFn['limits']>>)
  const max = Math.min(lim.images?.maxCount ?? 0, deep ? 8 : 3)
  const images = max ? l.photos.map(dataUrlToBlob).filter((b): b is Blob => !!b).slice(0, max) : []

  const prompt = `Tu es expert de l'achat-revente de mode de seconde main en France (Vinted, Vestiaire Collective, Leboncoin) et de l'authentification d'articles de marque.
Analyse cette annonce : identifie le produit, la marque et le modèle, examine les photos, évalue le risque de contrefaçon, la cohérence du prix et un prix de revente réaliste en France sous 30 jours.
Sois prudent : un score d'authenticité élevé exige des indices visibles (étiquettes, coutures, logos, matières, numéros de série). Sans photo exploitable, reste entre 50 et 65. Un prix très inférieur au marché pour une marque très contrefaite est un signal de risque.
${deep ? 'Analyse APPROFONDIE : passe en revue chaque photo, liste précisément les points d’authentification à contrôler et les questions à poser au vendeur.' : 'Analyse RAPIDE : listes courtes (3 éléments max).'}

Annonce : ${l.title || '(sans titre)'}
Marque : ${l.brand || '?'} · Modèle : ${l.model || '?'} · Catégorie : ${l.category || '?'} · Taille : ${l.size || '?'} · État : ${l.condition || '?'}
Prix demandé : ${l.price} € (coût total avec protection acheteur et port ≈ ${p.cost.total} €)
${l.seller ? `Vendeur : ${l.seller}${l.sellerRating !== undefined ? `, note ${l.sellerRating}/5` : ''}${l.sellerReviews !== undefined ? `, ${l.sellerReviews} évaluations` : ''}` : ''}
${l.description ? `Description : ${l.description.slice(0, 1500)}` : ''}
Pré-analyse automatique : revente de référence ${p.refPrice ?? 'inconnue'} € (${p.refSource}), score heuristique ${p.authScore}/100${p.risks.length ? `, signaux : ${p.risks.join(' ; ')}` : ''}.
${images.length ? `${images.length} photo(s) jointe(s).` : 'Aucune photo exploitable.'}

Réponds uniquement avec un objet JSON, en français :
{"productName": string, "brand": string, "model": string, "category": string, "authenticityScore": 0-100, "risks": [string], "positives": [string], "priceCoherence": "coherent"|"bonne_affaire"|"trop_bas_suspect"|"trop_haut"|"inconnu", "resaleLow": number, "resaleHigh": number, "resaleEstimate": number, "confidence": 0-1, "attentionNow": boolean, "summary": string, "checks": [string], "sellerQuestions": [string]}`

  let o: Record<string, unknown>
  try {
    o = (await sample.json(prompt, { images: images.length ? images : undefined, modelTier: deep ? 'complex' : 'quick', signal: opts.signal })) as Record<string, unknown>
  } catch (e) {
    const code = (e as { code?: string }).code ?? ''
    throw new Error(CODES[code] ?? `Analyse IA impossible (${code || 'erreur'})`)
  }
  if (!o || typeof o !== 'object') throw new Error('Réponse IA illisible, réessaie')
  const coherence = COHERENCE.includes(o.priceCoherence as PriceCoherence) ? (o.priceCoherence as PriceCoherence) : 'inconnu'
  return {
    depth: opts.depth,
    productName: str(o.productName) || l.title,
    brand: str(o.brand) || l.brand,
    model: str(o.model),
    category: str(o.category),
    authenticityScore: Math.round(num(o.authenticityScore, 0, 100)),
    risks: list(o.risks),
    positives: list(o.positives),
    priceCoherence: coherence,
    resaleLow: num(o.resaleLow, 0, 1e6),
    resaleHigh: num(o.resaleHigh, 0, 1e6),
    resaleEstimate: num(o.resaleEstimate, 0, 1e6),
    confidence: num(o.confidence, 0, 1),
    attentionNow: o.attentionNow === true,
    summary: str(o.summary),
    checks: list(o.checks),
    sellerQuestions: list(o.sellerQuestions),
    model_id: `Claude (${deep ? 'approfondie' : 'rapide'})`,
    durationMs: Math.round(performance.now() - t0),
    at: new Date().toISOString(),
  }
}
