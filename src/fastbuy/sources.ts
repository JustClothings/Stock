// Sources d'annonces AUTORISÉES uniquement :
//  1. partage depuis l'app Vinted (bouton « Partager » → cette app) ou lien collé,
//  2. saisie manuelle (avec photos / captures d'écran),
//  3. flux JSON fourni par une source autorisée (ton propre serveur, un partenaire, un export…).
// Vinted ne propose pas d'API publique de recherche et ses conditions interdisent la collecte automatisée :
// ce module n'interroge jamais Vinted, ne simule pas de navigateur et ne contourne aucune protection.
import type { Listing } from './types'

const VINTED_ITEM = /https?:\/\/(?:www\.)?vinted\.[a-z.]{2,6}\/items\/(\d+)(?:-([a-z0-9-]*))?[^\s]*/i

export const isVintedHost = (host: string) => /(^|\.)vinted\.[a-z.]{2,6}$/i.test(host)

export function parseVintedUrl(text: string): { itemId: string; url: string; slugTitle: string } | null {
  const m = (text || '').match(VINTED_ITEM)
  if (!m) return null
  const host = new URL(m[0]).host
  const slugTitle = (m[2] ?? '').replace(/-/g, ' ').trim()
  return { itemId: m[1], url: `https://${host}/items/${m[1]}${m[2] ? '-' + m[2] : ''}`, slugTitle: slugTitle ? slugTitle[0].toUpperCase() + slugTitle.slice(1) : '' }
}

/** Texte partagé par l'app Vinted (titre + lien) → annonce partielle. */
export function listingFromShare(input: { title?: string; text?: string; url?: string }): Partial<Listing> | null {
  const all = [input.url, input.text, input.title].filter(Boolean).join(' ')
  const v = parseVintedUrl(all)
  if (!v) return null
  const leftover = [input.title, input.text].filter(Boolean).join(' ').replace(VINTED_ITEM, '').replace(/\s+/g, ' ').trim()
  const price = leftover.match(/(\d+(?:[.,]\d{1,2})?)\s*€/)
  return {
    key: `vinted:${v.itemId}`,
    itemId: v.itemId,
    url: v.url,
    title: leftover.replace(/(\d+(?:[.,]\d{1,2})?)\s*€/, '').replace(/^(regarde|découvre|j'ai trouvé)[^:]*:\s*/i, '').trim() || v.slugTitle,
    price: price ? Number(price[1].replace(',', '.')) : 0,
    source: 'partage',
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const numOf = (v: unknown): number => {
  if (typeof v === 'number') return v
  if (typeof v === 'string') return Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0
  if (v && typeof v === 'object' && 'amount' in v) return numOf((v as { amount: unknown }).amount)
  return 0
}
const photoUrl = (v: unknown) => (typeof v === 'string' ? v : v && typeof v === 'object' ? str((v as Record<string, unknown>).url ?? (v as Record<string, unknown>).full_size_url) : '')

/**
 * Normalise une annonce venant d'un flux JSON. Champs reconnus (souples) :
 * id | item_id, url, title, description, brand | brand_title, model, size | size_title, category, condition | status,
 * price (nombre, « 12,50 » ou { amount }), shipping, photos ([url] ou [{ url }]) | photo, seller { login, rating, reviews },
 * created_at | posted_at, available | is_sold | sold.
 */
export function normalizeFeedItem(raw: unknown, sourceName: string): Listing | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const url = str(r.url)
  const fromUrl = parseVintedUrl(url)
  const itemId = str(r.item_id ?? r.id) || fromUrl?.itemId || ''
  if (!itemId || !url) return null
  const seller = (r.seller ?? r.user) as Record<string, unknown> | undefined
  const photos = (Array.isArray(r.photos) ? r.photos.map(photoUrl) : [photoUrl(r.photo)]).filter((u) => /^https:\/\//.test(u))
  const sold = r.is_sold === true || r.sold === true || r.available === false || /vendu|sold|indisponible/i.test(str(r.availability))
  return {
    key: fromUrl ? `vinted:${fromUrl.itemId}` : `${sourceName}:${itemId}`,
    itemId,
    url,
    title: str(r.title).slice(0, 200),
    description: str(r.description).slice(0, 2000),
    brand: str(r.brand ?? r.brand_title),
    model: str(r.model),
    size: str(r.size ?? r.size_title),
    category: str(r.category ?? r.catalog),
    condition: str(r.condition ?? r.status),
    price: numOf(r.price ?? r.price_numeric),
    shipping: r.shipping !== undefined ? numOf(r.shipping) : undefined,
    photos: photos.slice(0, 10),
    seller: seller ? str(seller.login ?? seller.name) : undefined,
    sellerRating: seller && seller.rating !== undefined ? numOf(seller.rating) : undefined,
    sellerReviews: seller && seller.reviews !== undefined ? numOf(seller.reviews) : undefined,
    postedAt: str(r.created_at ?? r.posted_at) || undefined,
    source: `flux:${sourceName}`,
    available: !sold,
  }
}

export function parseFeed(body: unknown, sourceName: string): Listing[] {
  const items = Array.isArray(body) ? body : body && typeof body === 'object' ? ((body as Record<string, unknown>).items ?? (body as Record<string, unknown>).listings) : null
  if (!Array.isArray(items)) throw new Error('Format inattendu : il faut un tableau JSON ou { "items": [...] }')
  return items.map((x) => normalizeFeedItem(x, sourceName)).filter((x): x is Listing => !!x)
}

/** Refuse les URL qui pointeraient vers Vinted lui-même : ce n'est pas une source autorisée. */
export function validateFeedUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    return 'URL invalide'
  }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') return 'Le flux doit être servi en HTTPS'
  if (isVintedHost(u.hostname))
    return "Vinted n'est pas une source de flux autorisée : il ne propose pas d'API publique de recherche et interdit la collecte automatisée. Utilise le partage depuis l'app Vinted ou un flux autorisé."
  return null
}

export const MIN_FEED_INTERVAL_SEC = 15

/** Interroge un flux une fois. Respecte ETag (304) et Retry-After (429/503). */
export async function pollFeed(url: string, name: string, etag: string | undefined, signal: AbortSignal): Promise<{ listings: Listing[]; etag?: string; notModified?: boolean; retryAfterSec?: number; status: number }> {
  const res = await fetch(url, { headers: etag ? { 'If-None-Match': etag, Accept: 'application/json' } : { Accept: 'application/json' }, cache: 'no-store', signal })
  if (res.status === 304) return { listings: [], notModified: true, etag, status: 304 }
  if (res.status === 429 || res.status === 503) {
    const ra = Number(res.headers.get('Retry-After'))
    return { listings: [], retryAfterSec: Number.isFinite(ra) && ra > 0 ? ra : undefined, status: res.status }
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return { listings: parseFeed(await res.json(), name), etag: res.headers.get('ETag') ?? undefined, status: res.status }
}
