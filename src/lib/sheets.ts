import type { Product, Status } from '../types'
import { today } from './format'

/** Extrait l'identifiant et l'onglet (gid) d'un lien Google Sheets. */
export function parseSheetUrl(url: string): { id: string; gid: string } | null {
  const id = url.match(/\/spreadsheets\/d\/([a-zA-Z0-9_-]+)/)?.[1]
  if (!id) return null
  const gid = url.match(/[#&?]gid=(\d+)/)?.[1] ?? ''
  return { id, gid }
}

export const csvUrl = (id: string, gid: string) =>
  `https://docs.google.com/spreadsheets/d/${id}/gviz/tq?tqx=out:csv${gid ? `&gid=${gid}` : ''}&_=${Date.now()}`

export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** « 74€ », « 1 200,50 », « 250 moi et 200 lea » → nombre (plusieurs montants sont additionnés). */
export function parseMoney(raw: string): { value: number; ok: boolean } {
  const nums = (raw ?? '').replace(/\s(?=\d{3}\b)/g, '').match(/-?\d+(?:[.,]\d+)?/g)
  if (!nums) return { value: 0, ok: raw.trim() === '' }
  const value = nums.reduce((s, n) => s + Number(n.replace(',', '.')), 0)
  return { value, ok: nums.length === 1 && /^[-\d\s.,€]+$/.test(raw.trim()) }
}

/** Accepte 2026-05-01, 13.05.2026, 13-05-2026, 11/11/2026, 10/11-2026 (jour en premier). */
export function parseDate(raw: string): string {
  const s = (raw ?? '').trim()
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/)
  if (m) return iso(+m[1], +m[2], +m[3])
  m = s.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})$/)
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1])
  return ''
}
const iso = (y: number, mo: number, d: number) => {
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return ''
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

const BRANDS: [RegExp, string][] = [
  [/^lv\b|louis ?vuitton/, 'Louis Vuitton'], [/miu ?miu/, 'Miu Miu'], [/^ysl\b|saint laurent/, 'Saint Laurent'],
  [/fendi/, 'Fendi'], [/gucci/, 'Gucci'], [/prada/, 'Prada'], [/dior/, 'Dior'], [/chanel/, 'Chanel'],
  [/chloe/, 'Chloé'], [/burberry/, 'Burberry'], [/hermes/, 'Hermès'], [/celine/, 'Celine'], [/balenciaga/, 'Balenciaga'],
  [/givenchy/, 'Givenchy'], [/bottega/, 'Bottega Veneta'], [/loewe/, 'Loewe'], [/goyard/, 'Goyard'], [/longchamp/, 'Longchamp'],
]
const brandOf = (name: string) => BRANDS.find(([re]) => re.test(norm(name)))?.[1] ?? ''

/** Statut écrit dans la feuille, s'il est reconnu (sinon null). */
function explicitStatus(raw: string): Status | null {
  const s = norm(raw)
  if (!s) return null
  if (s.includes('vendu')) return 'vendu'
  if (s.includes('retour')) return 'retourne'
  if (s.includes('reserv')) return 'reserve'
  if (s.includes('en vente') || s.includes('en ligne')) return 'en_vente'
  if (/^(non|pas)\b/.test(s) || s.includes('commande') || s.includes('en cours') || s.includes('attente')) return null
  if (s.includes('recu') || s.includes('en stock')) return 'stock'
  return null
}

function statusFrom(raw: string, hasSalePrice: boolean, hasSaleDate: boolean): Status {
  return explicitStatus(raw) ?? (hasSalePrice || hasSaleDate ? 'vendu' : 'achat')
}

type Col = 'name' | 'photo' | 'buyDate' | 'buyPrice' | 'fees' | 'saleDate' | 'salePrice' | 'status' | 'platform'
const COLS: [Col, RegExp][] = [
  ['name', /reference|modele|article|nom/],
  ['photo', /photo|image/],
  ['buyDate', /date.*achat/],
  ['buyPrice', /prix.*achat/],
  ['fees', /frais/],
  ['saleDate', /date.*vente/],
  ['salePrice', /prix.*vente/],
  ['status', /statut|etat/],
  ['platform', /plateforme|vendu sur/],
]

export interface SyncResult {
  products: Product[]
  sold: number
  buying: number
  other: number
  warnings: string[]
}

export function rowsToProducts(rows: string[][], existing: Product[]): SyncResult {
  const header = (rows[0] ?? []).map(norm)
  const idx = {} as Record<Col, number>
  for (const [col, re] of COLS) idx[col] = header.findIndex((h, i) => re.test(h) && !Object.values(idx).includes(i))
  if (idx.name < 0) throw new Error('Colonne « Référence / Modèle » introuvable dans la feuille.')

  const byId = new Map(existing.map((p) => [p.id, p]))
  const seen = new Map<string, number>()
  const warnings: string[] = []
  const products: Product[] = []
  const get = (r: string[], c: Col) => (idx[c] >= 0 ? (r[idx[c]] ?? '').trim() : '')

  rows.slice(1).forEach((r, i) => {
    const line = i + 2
    const name = get(r, 'name')
    if (!name) return
    const buy = parseMoney(get(r, 'buyPrice'))
    const fees = parseMoney(get(r, 'fees'))
    const sale = parseMoney(get(r, 'salePrice'))
    const purchaseDate = parseDate(get(r, 'buyDate'))
    const saleDateRaw = parseDate(get(r, 'saleDate'))
    const sheetStatus = statusFrom(get(r, 'status'), sale.value > 0, !!saleDateRaw)

    const notes: string[] = [`Google Sheets, ligne ${line}`]
    if (!buy.ok) notes.push(`prix d'achat saisi « ${get(r, 'buyPrice')} » → ${buy.value} €`)
    if (!purchaseDate) { notes.push("date d'achat manquante"); warnings.push(`Ligne ${line} (${name}) : date d'achat manquante ou illisible`) }
    if (!buy.ok) warnings.push(`Ligne ${line} (${name}) : prix d'achat « ${get(r, 'buyPrice')} » compté ${buy.value} €`)
    // identifiant stable : nom + date + prix (+ n° d'occurrence si doublon exact)
    const base = `${norm(name)}|${purchaseDate}|${buy.value}`
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    const id = 'gs-' + hash(base + '#' + n)
    const prev = byId.get(id)
    // La feuille ne change le statut que si ses colonnes Statut / Prix de vente / Date de vente
    // ont changé depuis la dernière synchro ; sinon on garde ce qui a été modifié dans l'app.
    const sheetSig = [norm(get(r, 'status')), sale.value, saleDateRaw].join('|')
    const keepApp = prev !== undefined && (prev.sheetSig === undefined || prev.sheetSig === sheetSig)
    const status: Status = keepApp ? prev.status : sheetStatus
    const saleDate = keepApp ? prev.saleDate : status === 'vendu' ? saleDateRaw || purchaseDate : ''
    if (status === 'vendu' && !keepApp && !saleDateRaw) notes.push("pas de date de vente : date d'achat utilisée")
    if (keepApp && prev.status !== sheetStatus) notes.push("statut modifié dans l'app")


    products.push({
      // champs propres à l'app conservés (plateforme, frais de port…)
      id, sku: prev?.sku ?? `GS-${String(line).padStart(3, '0')}`, brand: brandOf(name), category: 'Sacs',
      size: prev?.size ?? '', condition: prev?.condition ?? 'Très bon état', listedPlatforms: prev?.listedPlatforms ?? [],
      listedDate: prev?.listedDate ?? '', salePlatform: get(r, 'platform') || prev?.salePlatform || '',
      shippingCost: prev?.shippingCost ?? 0, platformFees: prev?.platformFees ?? 0, purchaseSource: prev?.purchaseSource ?? '',
      createdAt: prev?.createdAt ?? today(),
      // champs dont la feuille fait foi
      name, photo: /^https?:\/\//.test(get(r, 'photo')) ? get(r, 'photo') : prev?.photo ?? '',
      purchasePrice: buy.value, purchaseFees: fees.value, purchaseDate, status,
      salePrice: keepApp ? prev.salePrice : status === 'vendu' ? sale.value : 0, saleDate,
      listPrice: sale.value || prev?.listPrice || 0,
      notes: notes.join(' · '), origin: 'sheet', sheetSig,
    })
  })

  return {
    products,
    sold: products.filter((p) => p.status === 'vendu').length,
    buying: products.filter((p) => p.status === 'achat').length,
    other: products.filter((p) => p.status !== 'vendu' && p.status !== 'achat').length,
    warnings,
  }
}

function hash(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}

/** Lit le tableau de la vue HTML publiée (texte exact tel qu'affiché dans la feuille). */
export function parseSheetHtml(html: string): string[][] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const rows: string[][] = []
  doc.querySelectorAll('table tr').forEach((tr) => {
    const cells = [...tr.querySelectorAll('th, td')].map((c) => (c.textContent ?? '').trim())
    // 1re colonne = numéro de ligne ; la ligne d'en-tête A, B, C… n'a pas de numéro
    if (!cells.length || !/^\d+$/.test(cells[0])) return
    rows.push(cells.slice(1))
  })
  return rows
}

async function getText(url: string) {
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store' })
  } catch {
    throw new Error('Impossible de joindre Google Sheets (connexion internet ?).')
  }
  const text = await res.text()
  if (!res.ok) throw new Error(SHARE_HINT)
  return text
}
const SHARE_HINT = 'Feuille inaccessible : dans Google Sheets, Partager → « Tous les utilisateurs disposant du lien » → Lecteur.'

export async function fetchSheet(url: string, existing: Product[]): Promise<SyncResult> {
  const ref = parseSheetUrl(url)
  if (!ref) throw new Error("Ce lien n'est pas un lien Google Sheets valide.")
  const base = `https://docs.google.com/spreadsheets/d/${ref.id}`
  let gid = ref.gid
  if (!gid) {
    const list = await getText(`${base}/htmlview`)
    if (/accounts\.google\.com|ServiceLogin/.test(list) && !/gid: "/.test(list)) throw new Error(SHARE_HINT)
    gid = list.match(/gid: "(\d+)"/)?.[1] ?? ''
  }
  // 1) vue HTML : conserve les cellules mixtes (« 250 moi et 200 lea », « 10/11-2026 »)
  if (gid) {
    try {
      const rows = parseSheetHtml(await getText(`${base}/htmlview/sheet?headers=true&gid=${gid}`))
      if (rows.length > 1) return rowsToProducts(rows, existing)
    } catch (e) {
      if (e instanceof Error && e.message === SHARE_HINT) throw e
    }
  }
  // 2) secours : export CSV (les cellules mixtes texte/nombre peuvent y être vides)
  const text = await getText(csvUrl(ref.id, gid))
  if (/^\s*</.test(text)) throw new Error(SHARE_HINT)
  return rowsToProducts(parseCsv(text), existing)
}
