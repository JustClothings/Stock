// Connecteurs de données. Sources autorisées uniquement :
//  · fournisseurs de données (Comps, PLOTT Data…) utilisés selon LEURS conditions — l'utilisateur les accepte source par source ;
//  · fichiers exportés (CSV / JSON) ;
//  · ton propre historique de ventes (ventes réellement encaissées = confirmées).
// Le module n'interroge jamais Vinted directement et refuse toute URL Vinted.
import type { Product } from '../types'
import { norm } from '../fastbuy/criteria'
import { isVintedHost } from '../fastbuy/sources'
import { uid } from '../lib/format'
import type { DataSource, ImportBatch, MappableField, Observation, ObsStatus } from './types'
import { MARKETS } from './types'

// ───────── utilitaires ─────────
export function getPath(obj: unknown, path: string): unknown {
  if (!path) return obj
  let cur: unknown = obj
  for (const part of path.split('.')) {
    if (cur === null || cur === undefined) return undefined
    cur = Array.isArray(cur) && /^\d+$/.test(part) ? cur[Number(part)] : (cur as Record<string, unknown>)[part]
  }
  return cur
}

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
export function toNumber(v: unknown): number {
  if (typeof v === 'number') return v
  if (v && typeof v === 'object' && 'amount' in v) return toNumber((v as { amount: unknown }).amount)
  const s = str(v).replace(/\s|€/g, '')
  if (!s) return NaN
  // « 1.234,50 » ou « 1,234.50 » ou « 12,5 »
  const t = s.includes(',') && s.includes('.') ? (s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')) : s.replace(',', '.')
  return Number(t.replace(/[^\d.-]/g, ''))
}

/** Date ISO ; accepte ISO, AAAA-MM-JJ, JJ/MM/AAAA, timestamp (s ou ms). */
export function toIso(v: unknown): string | undefined {
  if (v === null || v === undefined || v === '') return undefined
  if (typeof v === 'number' || /^\d{9,13}$/.test(str(v))) {
    const n = Number(v)
    const d = new Date(n < 1e12 ? n * 1000 : n)
    return Number.isFinite(d.getTime()) ? d.toISOString() : undefined
  }
  const s = str(v)
  const fr = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T](\d{1,2}):(\d{2}))?/)
  const d = fr ? new Date(Date.UTC(+fr[3], +fr[2] - 1, +fr[1], +(fr[4] ?? 12), +(fr[5] ?? 0))) : new Date(s)
  return Number.isFinite(d.getTime()) ? d.toISOString() : undefined
}

/** Parseur CSV (séparateur , ; ou tabulation détecté, guillemets, retours à la ligne dans les champs). */
export function parseCsv(text: string): Record<string, string>[] {
  const src = text.replace(/^﻿/, '')
  const first = src.split(/\r?\n/)[0] ?? ''
  const sep = [';', '\t', ','].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0]
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let q = false
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false
      else cell += c
    } else if (c === '"') q = true
    else if (c === sep) { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  const [head, ...body] = rows.filter((r) => r.some((x) => x.trim()))
  if (!head) return []
  const keys = head.map((h) => h.trim())
  return body.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])))
}

// ───────── détection automatique des colonnes ─────────
const SYNONYMS: Record<MappableField, string[]> = {
  itemId: ['item_id', 'source_record_id', 'id', 'listing_id', 'itemid', 'identifiant', 'id annonce'],
  url: ['url', 'link', 'lien', 'item_url', 'listing_url'],
  title: ['title', 'product_name', 'titre', 'name', 'nom', 'item_title'],
  brand: ['brand', 'marque', 'brand_title', 'brand_name'],
  category: ['category', 'categorie', 'catégorie', 'catalog', 'catalog_title', 'category_name'],
  subcategory: ['subcategory', 'sous_categorie', 'sous-catégorie', 'sub_category', 'catalog_path'],
  condition: ['condition', 'etat', 'état', 'item_condition', 'status_title'],
  size: ['size', 'taille', 'size_title'],
  price: ['price', 'asking_price', 'prix', 'sold_price', 'prix_vente', 'price_eur', 'amount', 'total_item_price'],
  currency: ['currency', 'devise', 'currency_code'],
  status: ['status', 'statut', 'state', 'sale_status', 'availability', 'etat_annonce'],
  listedAt: ['listed_at', 'created_at', 'posted_at', 'date_publication', 'date_mise_en_ligne', 'upload_date', 'first_seen'],
  soldAt: ['sold_at', 'date_vente', 'sale_date', 'sold_date', 'date_sold'],
  lastSeenAt: ['last_seen', 'observed_date', 'date_observation', 'last_seen_at', 'scraped_at', 'captured_at', 'collected_at', 'date_collecte', 'updated_at'],
  market: ['market', 'country', 'pays', 'country_code', 'domain', 'site'],
  photos: ['photos', 'photo', 'image', 'images', 'image_url', 'photo_url', 'photo_urls'],
  photoCount: ['photo_count', 'photos_count', 'nb_photos', 'image_count'],
  platform: ['platform', 'plateforme', 'marketplace'],
  model: ['model', 'modele', 'modèle', 'reference'],
  verified: ['verified', 'verifie', 'vérifié', 'confirmed', 'vente_verifiee'],
  favourites: ['favourites', 'favorites', 'favourite_count', 'favorite_count', 'likes', 'favoris'],
}

export function autoMapping(headers: string[]): Partial<Record<MappableField, string>> {
  const out: Partial<Record<MappableField, string>> = {}
  const nh = headers.map((h) => [h, norm(h).replace(/\s+/g, '_')] as const)
  for (const [field, syns] of Object.entries(SYNONYMS) as [MappableField, string[]][]) {
    const hit = syns.map((s) => norm(s).replace(/\s+/g, '_')).map((s) => nh.find(([, n]) => n === s)).find(Boolean)
    if (hit) out[field] = hit[0]
  }
  return out
}

/** statuts courants des fournisseurs ; « sold » n'est une vente confirmée que si la source l'a vérifiée */
export const DEFAULT_STATUS_MAP: Record<string, ObsStatus> = {
  sold: 'vendu_confirme', vendu: 'vendu_confirme', 'sold_confirmed': 'vendu_confirme', verkauft: 'vendu_confirme', venduto: 'vendu_confirme', vendido: 'vendu_confirme',
  active: 'actif', actif: 'actif', available: 'actif', disponible: 'actif', 'for_sale': 'actif', listed: 'actif', live: 'actif',
  removed: 'disparu', disappeared: 'disparu', disparu: 'disparu', gone: 'disparu', unavailable: 'disparu', 'not_found': 'disparu', ended: 'disparu',
  deleted: 'supprime', supprime: 'supprime', supprimé: 'supprime', hidden: 'supprime', closed: 'supprime',
}

const marketFrom = (v: string, url: string, def: string): string => {
  const up = v.toUpperCase().trim()
  if ((MARKETS as readonly string[]).includes(up)) return up
  const tld = (v || url).match(/vinted\.([a-z.]+)/i)?.[1]?.toLowerCase()
  const byTld: Record<string, string> = { fr: 'FR', de: 'DE', it: 'IT', es: 'ES', nl: 'NL', be: 'BE', pl: 'PL', pt: 'PT', at: 'AT', lu: 'LU', cz: 'CZ', lt: 'LT', sk: 'SK', hu: 'HU', ro: 'RO', se: 'SE', fi: 'FI', dk: 'DK', ie: 'IE', gr: 'GR', hr: 'HR', 'co.uk': 'UK' }
  if (tld && byTld[tld]) return byTld[tld]
  const names: Record<string, string> = { france: 'FR', allemagne: 'DE', germany: 'DE', italie: 'IT', italy: 'IT', espagne: 'ES', spain: 'ES', 'royaume-uni': 'UK', 'united kingdom': 'UK', uk: 'UK', gb: 'UK' }
  return names[norm(v)] ?? def
}

export type MapResult = { ok: true; obs: Observation } | { ok: false; reason: string }

/** Transforme une ligne brute du fournisseur en observation. Aucune valeur manquante n'est inventée. */
export function mapRecord(raw: unknown, src: DataSource, batchId: string, importedAt: string): MapResult {
  const m = src.mapping
  const get = (f: MappableField) => (m[f] ? getPath(raw, m[f]!) : undefined)
  const url = str(get('url'))
  const itemId = str(get('itemId')) || url.match(/\/items\/(\d+)/)?.[1] || ''
  if (!itemId) return { ok: false, reason: 'identifiant manquant' }
  const price = toNumber(get('price'))
  if (!(price > 0)) return { ok: false, reason: 'prix manquant' }
  const cur = str(get('currency')).toUpperCase()
  if (cur && cur !== 'EUR' && cur !== '€') return { ok: false, reason: `devise ${cur} non convertie` }

  const rawStatus = norm(str(get('status'))).replace(/\s+/g, '_')
  const soldAt = toIso(get('soldAt'))
  let status: ObsStatus | 'ignorer' | undefined = rawStatus ? src.statusMap[rawStatus] ?? DEFAULT_STATUS_MAP[rawStatus] : undefined
  if (!status && soldAt) status = 'vendu_confirme'
  if (!status) status = rawStatus ? undefined : src.defaultStatus
  if (!status) return { ok: false, reason: `statut inconnu « ${rawStatus} »` }
  if (status === 'ignorer') return { ok: false, reason: 'statut absent' }
  // garde-fou : une « vente » d'une source non vérifiée n'est qu'une disparition
  // preuve ligne par ligne (colonne « verified ») : elle prime sur le réglage de la source
  const ver = norm(str(get('verified')))
  if (status === 'vendu_confirme' && ver) { if (!['true', '1', 'yes', 'oui', 'vrai'].includes(ver)) status = 'disparu' }
  else if (status === 'vendu_confirme' && !src.soldConfirmed) status = 'disparu'

  const listedAt = toIso(get('listedAt'))
  const statusAt = (status === 'vendu_confirme' || status === 'disparu' ? soldAt : undefined) ?? toIso(get('lastSeenAt')) ?? (status === 'actif' ? importedAt : undefined)
  if (!statusAt) return { ok: false, reason: 'date de vente / d’observation manquante' }
  const ph = get('photos')
  const photos = (Array.isArray(ph) ? ph.map((p) => (typeof p === 'string' ? p : str(getPath(p, 'url') ?? getPath(p, 'full_size_url')))) : str(ph).split(/[\s,|]+/))
    .filter((u) => /^https:\/\//.test(u))
    .slice(0, 20)
  const market = marketFrom(str(get('market')), url, src.defaultMarket)
  const fav = toNumber(get('favourites'))
  return {
    ok: true,
    obs: {
      id: `${src.kind === 'mes_ventes' ? 'mes_ventes' : src.id}:${market}:${itemId}`,
      provider: src.name,
      batchId,
      market,
      itemId,
      url,
      title: (() => { const t = str(get('title')), mo = str(get('model')); return (mo && !norm(t).includes(norm(mo)) ? `${t} ${mo}` : t).slice(0, 200) })(),
      brand: str(get('brand')),
      category: str(get('category')),
      subcategory: str(get('subcategory')),
      condition: str(get('condition')),
      size: str(get('size')),
      price: Math.round(price * 100) / 100,
      status,
      listedAt,
      statusAt,
      photos,
      favourites: Number.isFinite(fav) ? fav : undefined,
      platform: str(get('platform')) || undefined,
    },
  }
}

export interface ImportOutcome {
  batch: ImportBatch
  observations: Observation[]
  rejectReasons: Record<string, number>
}

/** `snapshotAt` : date de capture du jeu de données (sert de date d'observation des annonces actives). */
export function importRecords(records: unknown[], src: DataSource, query?: string, snapshotAt?: string): ImportOutcome {
  const at = snapshotAt ?? new Date().toISOString()
  const batchId = uid()
  const observations: Observation[] = []
  const rejectReasons: Record<string, number> = {}
  for (const r of records) {
    const res = mapRecord(r, src, batchId, at)
    if (res.ok) observations.push(res.obs)
    else rejectReasons[res.reason] = (rejectReasons[res.reason] ?? 0) + 1
  }
  const counts: Record<ObsStatus, number> = { vendu_confirme: 0, disparu: 0, supprime: 0, actif: 0 }
  for (const o of observations) counts[o.status]++
  const dates = observations.flatMap((o) => [o.statusAt, o.listedAt]).filter((d): d is string => !!d).sort()
  return {
    batch: { id: batchId, sourceId: src.id, sourceName: src.name, at, from: dates[0] ?? null, to: dates[dates.length - 1] ?? null, counts, rejected: records.length - observations.length, query },
    observations,
    rejectReasons,
  }
}

/** Fichier CSV ou JSON exporté par un fournisseur. */
export function parseFile(name: string, text: string, itemsPath = ''): unknown[] {
  if (/\.json$/i.test(name) || /^\s*[[{]/.test(text)) {
    const body = JSON.parse(text)
    const items = itemsPath ? getPath(body, itemsPath) : Array.isArray(body) ? body : (body.items ?? body.data ?? body.results)
    if (!Array.isArray(items)) throw new Error('Tableau de résultats introuvable dans le JSON (renseigne le « chemin des résultats »)')
    return items
  }
  if (/\.xlsx?$/i.test(name)) throw new Error('Format Excel : exporte le fichier en CSV (Fichier → Enregistrer sous → CSV) puis importe-le.')
  return parseCsv(text)
}

// ───────── API HTTP ─────────
export const KEY_PREFIX = 'niche:key:'
export const getSourceKey = (id: string) => (typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_PREFIX + id) ?? '' : '')
export const setSourceKey = (id: string, k: string) => (k.trim() ? localStorage.setItem(KEY_PREFIX + id, k.trim()) : localStorage.removeItem(KEY_PREFIX + id))

export function buildUrl(tpl: string, vars: { query: string; market: string; category?: string; days?: number }): string {
  return tpl
    .replace(/\{query\}/g, encodeURIComponent(vars.query))
    .replace(/\{market\}/g, encodeURIComponent(vars.market))
    .replace(/\{market_lower\}/g, encodeURIComponent(vars.market.toLowerCase()))
    .replace(/\{category\}/g, encodeURIComponent(vars.category ?? ''))
    .replace(/\{days\}/g, String(vars.days ?? 90))
}

export function validateApiUrl(url: string): string | null {
  let u: URL
  try {
    u = new URL(url.replace(/\{[a-z_]+\}/g, 'x'))
  } catch {
    return 'URL invalide'
  }
  if (u.protocol !== 'https:' && u.hostname !== 'localhost') return 'L’API doit être en HTTPS'
  if (isVintedHost(u.hostname)) return 'Vinted n’est pas une source autorisée : utilise un fournisseur de données (Comps, PLOTT Data…) ou un export.'
  return null
}

export async function fetchSource(src: DataSource, vars: { query: string; market: string; category?: string }, key: string, signal?: AbortSignal, fetcher: typeof fetch = fetch): Promise<unknown[]> {
  if (!src.termsAccepted) throw new Error(`Conditions d’utilisation de « ${src.name} » non acceptées`)
  const url = buildUrl(src.urlTemplate, { ...vars, days: 90 })
  const err = validateApiUrl(url)
  if (err) throw new Error(err)
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (src.authHeader && key) headers[src.authHeader] = `${src.authPrefix}${key}`
  const res = await fetcher(url, { headers, signal, cache: 'no-store' })
  if (res.status === 401 || res.status === 403) throw new Error('Clé API refusée par le fournisseur')
  if (res.status === 429) throw new Error('Limite de requêtes du fournisseur atteinte : réessaie plus tard')
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const body = await res.json()
  const items = src.itemsPath ? getPath(body, src.itemsPath) : Array.isArray(body) ? body : ((body as Record<string, unknown>).items ?? (body as Record<string, unknown>).data ?? (body as Record<string, unknown>).results)
  if (!Array.isArray(items)) throw new Error('Réponse inattendue : tableau de résultats introuvable (vérifie le « chemin des résultats »)')
  return items
}

// ───────── tes propres ventes ─────────
/** Tes ventes encaissées sont des ventes confirmées (marché FR), avec ton vrai prix d'achat. */
export function observationsFromProducts(products: Product[], batchId: string): Observation[] {
  return products
    .filter((p) => p.status === 'vendu' && p.salePrice > 0 && p.saleDate)
    .map((p) => ({
      id: `mes_ventes:FR:${p.id}`,
      provider: 'Mes ventes',
      batchId,
      market: 'FR',
      itemId: p.id,
      url: '',
      title: p.name,
      brand: p.brand,
      category: p.category,
      subcategory: '',
      condition: p.condition,
      size: p.size,
      price: p.salePrice,
      status: 'vendu_confirme' as const,
      listedAt: p.listedDate ? toIso(p.listedDate) : toIso(p.purchaseDate),
      statusAt: toIso(p.saleDate)!,
      photos: p.photo.startsWith('https://') ? [p.photo] : [],
      purchasePrice: p.purchasePrice + p.purchaseFees,
    }))
}

// ───────── modèles de sources ─────────
const base = (over: Partial<DataSource>): DataSource => ({
  id: uid(),
  name: 'Source',
  kind: 'json_api',
  enabled: true,
  urlTemplate: '',
  authHeader: 'Authorization',
  authPrefix: 'Bearer ',
  itemsPath: '',
  mapping: {},
  statusMap: {},
  defaultStatus: 'ignorer',
  soldConfirmed: false,
  defaultMarket: 'FR',
  minDelayMs: 2000,
  maxRequestsPerRun: 40,
  termsAccepted: false,
  notes: '',
  ...over,
})

export const SOURCE_PRESETS: Record<ProviderPreset, () => DataSource> = {
  comps: () =>
    base({
      name: 'Comps (historique de ventes)',
      kind: 'comps',
      notes:
        'Comps publie un historique de prix vendus Vinted (FR, DE, IT, ES, NL, PL, UK) consultable et accessible en JSON. ' +
        'Renseigne l’URL d’API et la clé fournies avec ton accès, puis vérifie dans leur documentation comment une vente est établie : ' +
        'coche « ventes confirmées » UNIQUEMENT si elle est observée (et non déduite d’une disparition).',
      mapping: { itemId: 'id', url: 'url', title: 'title', brand: 'brand', category: 'category', price: 'price', currency: 'currency', status: 'status', listedAt: 'listed_at', soldAt: 'sold_at', market: 'market', photos: 'photos' },
    }),
  plott: () =>
    base({
      name: 'PLOTT Data (jeux de données)',
      kind: 'plott',
      defaultStatus: 'actif',
      notes:
        'PLOTT Data fournit des jeux de données d’annonces Vinted (CSV / Excel, FR-DE-UK…). Sans colonne de statut, les lignes sont des annonces actives ' +
        '(offre / concurrence). Importe deux instantanés successifs avec « nouvel instantané du même périmètre » pour repérer les annonces disparues ' +
        '(jamais comptées comme ventes). Si un export contient un suivi de ventes, sa colonne statut est reconnue.',
    }),
  json_api: () => base({ name: 'API JSON (autre fournisseur autorisé)' }),
  fichier: () => base({ name: 'Fichier (CSV / JSON)', kind: 'fichier', defaultStatus: 'ignorer' }),
}
export type ProviderPreset = 'comps' | 'plott' | 'json_api' | 'fichier'
