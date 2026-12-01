// IA de NICHE HUNTER (Claude). Deux usages, jamais présentés comme des données de vente :
//  1. proposer des pistes de niches NON ÉVIDENTES à partir des statistiques réelles déjà observées → hypothèses à vérifier
//     (elles deviennent des recherches d'exploration auprès des fournisseurs ; seules les ventes confirmées les valideront) ;
//  2. juger l'état visuel d'un produit sur ses photos (score produit) et la visibilité des détails (présentation).
import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import * as z from 'zod/v4'
import { client, describeAiError, imageBlock } from '../fastbuy/ai'
import type { VisionResult } from './photos'
import type { NicheResult, Observation } from './types'

const HypoSchema = z.object({
  hypotheses: z.array(
    z.object({
      label: z.string().describe('Nom court de la niche, en français'),
      category: z.string().describe('Catégorie de seconde main la plus proche'),
      queries: z.array(z.string()).describe('2 à 4 recherches précises à lancer chez le fournisseur de données (mots du titre d’annonce)'),
      rationale: z.string().describe('Pourquoi cette piste découle des données fournies (1 phrase)'),
      why_overlooked: z.string().describe('Pourquoi un revendeur classique n’y penserait pas (1 phrase)'),
    }),
  ),
})
export type Hypothesis = z.infer<typeof HypoSchema>['hypotheses'][number]

const SYSTEM = `Tu es un analyste du marché de la seconde main en Europe (France en priorité, puis Allemagne, Italie, Espagne).
On te donne UNIQUEMENT des statistiques agrégées réelles (ventes confirmées, prix, délais, offre) issues de fournisseurs de données.
Ta mission : proposer des niches de revente adjacentes, peu évidentes, à faible prix d'achat, qu'un revendeur centré sur les grandes marques ne chercherait pas
(objets utilitaires, équipements techniques, accessoires, vintage, collection, petits équipements, marques de niche).
Règles strictes :
- Tu ne connais pas les ventes de ces nouvelles pistes : ne donne AUCUN chiffre de vente, de prix ou de marge.
- Chaque piste est une hypothèse à vérifier par des données ; propose des recherches précises pour aller chercher ces données.
- Évite les marques très contrefaites et les produits réglementés (cosmétiques entamés, produits pour bébés de sécurité, armes).
- Réponds en français.`

export async function suggestHypotheses(top: NicheResult[], uncovered: string[], model: string, signal?: AbortSignal): Promise<Hypothesis[]> {
  const lines = top.slice(0, 30).map((r) =>
    `- ${r.key.label} [${r.key.category || 'toutes'}] : ${r.fr.sold30} ventes confirmées/30 j (n90=${r.fr.sold90}), prix vendu médian ${r.fr.soldPrice?.median ?? '?'} €, ` +
    `délai médian ${r.fr.medianDaysToSell ?? '?'} j, annonces actives ${r.fr.activePrice ? r.fr.active : 'non mesuré'}, tendance ${r.fr.trend === null ? 'n/c' : Math.round(r.fr.trend * 100) + ' %'}`,
  )
  try {
    const res = await client().beta.messages.parse(
      {
        model,
        max_tokens: 8000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'medium', format: zodOutputFormat(HypoSchema) },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        messages: [{
          role: 'user',
          content: `Niches observées (données réelles, marché FR) :\n${lines.join('\n') || '(aucune donnée encore)'}\n\nCatégories encore sans données : ${uncovered.slice(0, 40).join(', ') || 'aucune'}\n\nPropose 8 pistes de niches adjacentes non évidentes.`,
        }],
      },
      { signal, timeout: 120_000 },
    )
    if (res.stop_reason === 'refusal') throw new Error('Demande refusée par le modèle')
    if (!res.parsed_output) throw new Error('Réponse IA illisible')
    return res.parsed_output.hypotheses
  } catch (e) {
    throw new Error(describeAiError(e))
  }
}

const VisionSchema = z.object({
  productScore: z.number().describe('État visuel du produit 0-100 (100 = comme neuf), au vu des photos uniquement'),
  productVisible: z.number().describe('Visibilité du produit et des détails importants 0-100 (cadrage, fond, étiquettes, défauts montrés)'),
  visibleDefects: z.array(z.string()).describe('Défauts visibles (taches, usure, accrocs…)'),
  missingDetails: z.array(z.string()).describe('Détails importants absents des photos (étiquette, semelle, intérieur, mesures…)'),
})

export async function visionCondition(o: Observation, model: string, signal?: AbortSignal): Promise<VisionResult> {
  const images = o.photos.slice(0, 4).map(imageBlock).filter((b): b is Anthropic.Beta.BetaImageBlockParam => !!b)
  if (!images.length) throw new Error('Aucune photo exploitable')
  try {
    const res = await client().beta.messages.parse(
      {
        model,
        max_tokens: 3000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: zodOutputFormat(VisionSchema) },
        system: 'Tu évalues des photos d’annonces de seconde main. Sois factuel : ne note que ce qui est visible. Réponds en français.',
        messages: [{ role: 'user', content: [...images, { type: 'text', text: `Annonce : ${o.title} · état déclaré : ${o.condition || 'non indiqué'}. Évalue l’état visuel du produit et la qualité de présentation.` }] }],
      },
      { signal, timeout: 60_000 },
    )
    const p = res.parsed_output
    if (!p) throw new Error('Réponse IA illisible')
    const c = (n: number) => Math.round(Math.max(0, Math.min(100, Number.isFinite(n) ? n : 0)))
    return { productScore: c(p.productScore), productVisible: c(p.productVisible), visibleDefects: p.visibleDefects.slice(0, 6), missingDetails: p.missingDetails.slice(0, 6) }
  } catch (e) {
    throw new Error(describeAiError(e))
  }
}
