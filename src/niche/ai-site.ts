// IA de Niche Hunter dans le site privé : passe par le compte Claude de l'utilisateur (capacité « sample »), sans clé API.
import { capability } from '../lib/site'
import type { Hypothesis } from './ai'
import type { VisionResult } from './photos'
import type { NicheResult, Observation } from './types'

type SampleFn = { json: (input: string, opts?: { images?: Blob[]; modelTier?: string }) => Promise<unknown> }

let ready = false
const sampleP = capability<SampleFn>('sample').then((s) => { ready = !!s; return s })
export const nicheAiReady = () => ready

const CODES: Record<string, string> = {
  not_granted: 'IA non autorisée (accepte la demande de Claude pour l’activer)',
  sampling_disabled: 'Claude n’est pas disponible pour ce compte',
  rate_limited: 'Limite d’utilisation de Claude atteinte, réessaie plus tard',
  refused: 'Demande refusée par Claude',
  invalid_json: 'Réponse IA illisible, réessaie',
  image_rejected: 'Photo refusée (format ou taille)',
  session_expired: 'Reconnecte-toi à Claude',
}
async function ask(prompt: string, opts?: { images?: Blob[]; modelTier?: string }): Promise<Record<string, unknown>> {
  const s = await sampleP
  if (!s) throw new Error('IA indisponible ici')
  try {
    const o = await s.json(prompt, opts)
    if (!o || typeof o !== 'object') throw Object.assign(new Error(), { code: 'invalid_json' })
    return o as Record<string, unknown>
  } catch (e) {
    const code = (e as { code?: string }).code ?? ''
    throw new Error(CODES[code] ?? `IA indisponible (${code || 'erreur'})`)
  }
}
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const list = (v: unknown, n = 6) => (Array.isArray(v) ? v.map(String).filter(Boolean).slice(0, n) : [])

export async function suggestSite(top: NicheResult[], uncovered: string[]): Promise<Hypothesis[]> {
  const lines = top.slice(0, 30).map((r) =>
    `- ${r.key.label} [${r.key.category || 'toutes'}] : ${r.fr.sold30} ventes confirmées/30 j (n90=${r.fr.sold90}), prix vendu médian ${r.fr.soldPrice?.median ?? '?'} €, délai médian ${r.fr.medianDaysToSell ?? '?'} j`)
  const o = await ask(`Tu es analyste du marché de la seconde main en Europe (France d'abord).
Voici UNIQUEMENT des statistiques réelles observées :
${lines.join('\n') || '(aucune donnée encore)'}
Catégories encore sans données : ${uncovered.slice(0, 40).join(', ') || 'aucune'}.
Propose 8 niches de revente adjacentes, peu évidentes, à faible prix d'achat (utilitaires, technique, accessoires, vintage, collection, petits équipements, marques de niche).
Règles : ce sont des hypothèses à vérifier, ne donne AUCUN chiffre de vente, prix ou marge ; évite marques très contrefaites et produits réglementés ; français.
Réponds uniquement en JSON : {"hypotheses":[{"label":string,"category":string,"queries":[string],"rationale":string,"why_overlooked":string}]}`, { modelTier: 'complex' })
  return (Array.isArray(o.hypotheses) ? o.hypotheses : []).map((h: Record<string, unknown>) => ({
    label: str(h.label), category: str(h.category), queries: list(h.queries, 4), rationale: str(h.rationale), why_overlooked: str(h.why_overlooked),
  })).filter((h) => h.label)
}

function dataUrlToBlob(u: string): Blob | null {
  const m = u.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/)
  if (!m) return null
  const bin = atob(m[2])
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new Blob([bytes], { type: m[1] })
}

/** Les photos distantes ne se chargent pas dans le site privé : seules les photos importées (data:) sont analysables. */
export async function visionSite(o: Observation): Promise<VisionResult> {
  const images = o.photos.map(dataUrlToBlob).filter((b): b is Blob => !!b).slice(0, 4)
  if (!images.length) throw new Error('photos distantes non lisibles dans le site privé')
  const r = await ask(`Évalue ces photos d'annonce de seconde main (« ${o.title} », état déclaré : ${o.condition || 'non indiqué'}). Ne note que ce qui est visible.
Réponds uniquement en JSON : {"productScore":0-100,"productVisible":0-100,"visibleDefects":[string],"missingDetails":[string]}`, { images, modelTier: 'quick' })
  const c = (v: unknown) => Math.round(Math.max(0, Math.min(100, Number(v) || 0)))
  return { productScore: c(r.productScore), productVisible: c(r.productVisible), visibleDefects: list(r.visibleDefects), missingDetails: list(r.missingDetails) }
}
