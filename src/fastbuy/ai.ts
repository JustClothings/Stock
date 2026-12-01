// Analyse IA via l'API Claude (vision + sortie structurée).
// La clé API reste dans ce navigateur (localStorage, hors sauvegardes) et n'est envoyée qu'à api.anthropic.com.
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import * as z from 'zod/v4'
import type { AiAnalysis, Listing, Prelim } from './types'

import { getApiKey } from './apikey'

let cached: { key: string; client: Anthropic } | null = null
export function client() {
  const key = getApiKey()
  if (!key) throw new Error('Clé API Claude manquante (Fast Buy → Réglages)')
  if (cached?.key !== key) {
    // Usage personnel : la clé appartient à l'utilisateur et ne sort pas de son appareil.
    cached = { key, client: new Anthropic({ apiKey: key, dangerouslyAllowBrowser: true, maxRetries: 1 }) }
  }
  return cached.client
}

const Schema = z.object({
  productName: z.string().describe('Nom précis du produit identifié'),
  brand: z.string(),
  model: z.string().describe('Modèle / référence, vide si inconnu'),
  category: z.string(),
  authenticityScore: z.number().describe("0 = contrefaçon quasi certaine, 100 = authenticité très probable, au vu des seuls éléments fournis"),
  risks: z.array(z.string()).describe('Risques identifiés, concrets et courts'),
  positives: z.array(z.string()).describe("Éléments rassurants observés"),
  priceCoherence: z.enum(['coherent', 'bonne_affaire', 'trop_bas_suspect', 'trop_haut', 'inconnu']),
  resaleLow: z.number().describe('Prix de revente bas réaliste en € sur le marché de la seconde main en France'),
  resaleHigh: z.number(),
  resaleEstimate: z.number().describe('Prix de revente le plus probable en €'),
  confidence: z.number().describe('Confiance globale 0 à 1'),
  attentionNow: z.boolean().describe("true si l'annonce mérite une attention immédiate (bonne affaire probable, risque acceptable)"),
  summary: z.string().describe('Résumé en 1 à 2 phrases, en français'),
  checks: z.array(z.string()).describe("Points précis à vérifier sur les photos ou à demander avant d'acheter"),
  sellerQuestions: z.array(z.string()).describe('Questions à poser au vendeur'),
})

const SYSTEM = `Tu es un expert de l'achat-revente de mode de seconde main en France (Vinted, Vestiaire Collective, Leboncoin) et de l'authentification d'articles de marque.
On te donne une annonce (texte, prix, éventuellement photos) et une pré-analyse automatique.
Ta mission : identifier le produit, reconnaître marque et modèle, examiner les photos, évaluer le risque de contrefaçon, juger la cohérence du prix et estimer un prix de revente réaliste.
Règles :
- Sois factuel et prudent : un score d'authenticité élevé exige des indices visibles (étiquettes, coutures, logos, matières, numéros de série cohérents). Sans photo exploitable, reste autour de 50-65.
- Un prix très inférieur au marché pour une marque très contrefaite est un signal de risque.
- Les estimations de revente sont en euros, nettes de toute spéculation, pour une revente en France sous 30 jours.
- Ne demande jamais d'informations de paiement et ne donne aucune instruction d'achat automatique : l'utilisateur décide et paie lui-même sur Vinted.
- Réponds en français.`

const isData = (u: string) => u.startsWith('data:image/')
export function imageBlock(u: string): Anthropic.Beta.BetaImageBlockParam | null {
  if (isData(u)) {
    const m = u.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/)
    return m ? { type: 'image', source: { type: 'base64', media_type: m[1] as 'image/jpeg', data: m[2] } } : null
  }
  return /^https:\/\//.test(u) ? { type: 'image', source: { type: 'url', url: u } } : null
}

function describe(l: Listing, p: Prelim, imageCount: number) {
  return [
    `Annonce : ${l.title || '(sans titre)'}`,
    l.brand && `Marque indiquée : ${l.brand}`,
    l.model && `Modèle indiqué : ${l.model}`,
    l.category && `Catégorie : ${l.category}`,
    l.size && `Taille : ${l.size}`,
    l.condition && `État : ${l.condition}`,
    `Prix demandé : ${l.price} € (coût total estimé avec protection acheteur et port : ${p.cost.total} €)`,
    l.seller && `Vendeur : ${l.seller}${l.sellerRating !== undefined ? ` · note ${l.sellerRating}/5` : ''}${l.sellerReviews !== undefined ? ` · ${l.sellerReviews} évaluations` : ''}`,
    l.description && `Description :\n${l.description.slice(0, 1500)}`,
    `Pré-analyse : référence de revente ${p.refPrice ?? 'inconnue'} € (${p.refSource}) · score d'authenticité heuristique ${p.authScore}/100`,
    p.risks.length ? `Signaux déjà détectés : ${p.risks.join(' ; ')}` : '',
    imageCount ? `${imageCount} photo(s) jointe(s).` : 'Aucune photo exploitable fournie.',
  ].filter(Boolean).join('\n')
}

export type AiOptions = { depth: 'rapide' | 'approfondie'; model: string; signal?: AbortSignal }

/** Erreurs converties en messages lisibles (en français). */
export async function analyzeWithAi(l: Listing, p: Prelim, opts: AiOptions): Promise<AiAnalysis> {
  try {
    return await run(l, p, opts)
  } catch (e) {
    throw new Error(describeAiError(e))
  }
}

async function run(l: Listing, p: Prelim, opts: AiOptions): Promise<AiAnalysis> {
  const t0 = performance.now()
  const deep = opts.depth === 'approfondie'
  const images = l.photos.slice(0, deep ? 8 : 3).map(imageBlock).filter((b): b is Anthropic.Beta.BetaImageBlockParam => !!b)
  const instruction = deep
    ? 'Analyse approfondie : passe en revue chaque photo, liste précisément les points d’authentification à contrôler et les questions à poser au vendeur.'
    : 'Analyse rapide : va à l’essentiel, listes courtes (3 éléments max).'

  const res = await client().beta.messages.parse(
    {
      model: opts.model,
      max_tokens: deep ? 16000 : 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: deep ? 'high' : 'low', format: zodOutputFormat(Schema) },
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: [...images, { type: 'text', text: `${describe(l, p, images.length)}\n\n${instruction}` }] }],
    },
    { signal: opts.signal, timeout: deep ? 180_000 : 60_000 },
  )
  if (res.stop_reason === 'refusal') throw new Error('Analyse refusée par le modèle')
  if (res.stop_reason === 'max_tokens') throw new Error('Réponse IA tronquée')
  const o = res.parsed_output
  if (!o) throw new Error('Réponse IA illisible')
  const c = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Number.isFinite(n) ? n : lo))
  return {
    ...o,
    depth: opts.depth,
    authenticityScore: Math.round(c(o.authenticityScore, 0, 100)),
    confidence: c(o.confidence, 0, 1),
    resaleLow: c(o.resaleLow, 0, 1e6),
    resaleHigh: c(o.resaleHigh, 0, 1e6),
    resaleEstimate: c(o.resaleEstimate, 0, 1e6),
    model_id: res.model,
    durationMs: Math.round(performance.now() - t0),
    at: new Date().toISOString(),
  }
}

export function describeAiError(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Clé API Claude invalide'
  if (e instanceof Anthropic.RateLimitError) return 'Limite de requêtes Claude atteinte, réessaie dans un instant'
  if (e instanceof Anthropic.BadRequestError) return `Requête refusée : ${e.message}`
  if (e instanceof Anthropic.APIConnectionTimeoutError) return 'Délai dépassé pour l’analyse IA'
  if (e instanceof Anthropic.APIConnectionError) return 'Connexion à Claude impossible'
  if (e instanceof Anthropic.APIError) return `Erreur API Claude ${e.status ?? ''}`.trim()
  return e instanceof Error ? e.message : String(e)
}
