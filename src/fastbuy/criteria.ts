import type { Listing, SearchProfile } from './types'

/** minuscules, sans accents, espaces normalisés */
export const norm = (s: string) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

export const splitList = (s: string) => s.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean)

const haystack = (l: Listing) => norm(`${l.brand} ${l.model} ${l.title} ${l.description}`)
const includesAny = (text: string, terms: string[]) => terms.some((t) => text.includes(norm(t)))
/** « Sacs » doit aussi trouver « sac » (pluriel simple) */
const includesAnyLoose = (text: string, terms: string[]) => terms.some((t) => { const n = norm(t); return text.includes(n) || (n.length > 3 && /[sx]$/.test(n) && text.includes(n.slice(0, -1))) })
const normSize = (s: string) => norm(s).replace(/^taille\s*/, '').replace(/\s/g, '')

export interface MatchResult {
  ok: boolean
  failed: string[]
}

/** Vérifie une annonce contre un profil de recherche. Une liste vide = pas de filtre. */
export function matchProfile(l: Listing, p: SearchProfile): MatchResult {
  const failed: string[] = []
  const text = haystack(l)
  const brandText = norm(`${l.brand} ${l.title}`)
  if (p.brands.length && !includesAny(brandText, p.brands)) failed.push('marque')
  if (p.models.length && !includesAny(text, p.models)) failed.push('modèle')
  if (p.sizes.length && !p.sizes.some((s) => normSize(s) === normSize(l.size))) failed.push('taille')
  if (p.categories.length && !includesAnyLoose(norm(`${l.category} ${l.title}`), p.categories)) failed.push('catégorie')
  if (p.conditions.length && !p.conditions.some((c) => norm(c) === norm(l.condition))) failed.push('état')
  if (p.maxPrice > 0 && l.price > p.maxPrice) failed.push('prix max')
  if (p.keywords.length && !includesAny(text, p.keywords)) failed.push('mots-clés')
  if (p.excludeKeywords.length && includesAny(text, p.excludeKeywords)) failed.push('mot exclu')
  return { ok: failed.length === 0, failed }
}

/** Premier profil actif qui correspond, sinon le profil le plus proche (moins de critères en échec). */
export function bestProfile(l: Listing, profiles: SearchProfile[]): { profile: SearchProfile | null; ok: boolean; failed: string[] } {
  let best: { profile: SearchProfile | null; ok: boolean; failed: string[] } = { profile: null, ok: false, failed: ['aucune recherche active'] }
  for (const p of profiles) {
    if (!p.enabled) continue
    const r = matchProfile(l, p)
    if (r.ok) return { profile: p, ok: true, failed: [] }
    if (!best.profile || r.failed.length < best.failed.length) best = { profile: p, ok: false, failed: r.failed }
  }
  return best
}
