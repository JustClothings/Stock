// Sauvegarde privée (mode site) : tes données sont rangées dans ton espace personnel de l'artifact
// (data/users/<ton id>/…), invisible pour toute autre personne, propriétaire compris, et synchronisé
// entre tes appareils. Chaque article est un document : seuls les éléments modifiés sont réécrits.
import type { AppData, Expense, Product, Settings } from '../types'
import { capability, isSite } from './site'

type Snap = { exists: boolean; id: string; data(): Record<string, unknown> | undefined }
type DocRef = { get(): Promise<Snap>; set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void>; collection(p: string): CollRef }
type CollRef = { doc(id: string): DocRef; get(): Promise<{ docs: Snap[] }> }
type DB = { doc(p: string): DocRef }
type User = { id(): Promise<string | null> }

export type CloudState = 'off' | 'chargement' | 'synchronisé' | 'enregistrement' | 'erreur'
let state: { status: CloudState; detail: string } = { status: isSite ? 'chargement' : 'off', detail: '' }
const listeners = new Set<() => void>()
const setState = (status: CloudState, detail = '') => {
  state = { status, detail }
  listeners.forEach((f) => f())
}
export const cloudState = () => state
export const subscribeCloud = (f: () => void) => {
  listeners.add(f)
  return () => listeners.delete(f)
}

let userDocP: Promise<((name: string) => DocRef) | null> | null = null
/** Fabrique de documents personnels, ou null (hors site, déconnecté…). */
export function userDocs() {
  userDocP ??= (async () => {
    const [db, user] = await Promise.all([capability<DB>('db'), capability<User>('user')])
    const id = db && user ? await user.id().catch(() => null) : null
    if (!db || !id) {
      setState('erreur', 'Sauvegarde en ligne indisponible : les données restent dans ce navigateur.')
      return null
    }
    return (name: string) => db.doc(`data/users/${id}/${name}`)
  })()
  return userDocP
}

const errText = (e: unknown) => {
  const c = (e as { code?: string })?.code
  return c === 'quota_exceeded' ? 'espace de sauvegarde plein' : c === 'invalid_argument' ? 'élément trop volumineux (photo ?)' : c ?? 'erreur'
}

// ───────── données de l'app (stock, ventes, dépenses, réglages) ─────────
let baseline = { settings: '', products: new Map<string, string>(), expenses: new Map<string, string>() }

export async function loadApp(): Promise<AppData | null> {
  const docs = await userDocs()
  if (!docs) return null
  const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 10_000))
  try {
    const root = docs('app')
    const res = await Promise.race([
      Promise.all([root.get(), root.collection('products').get(), root.collection('expenses').get()]),
      timeout,
    ])
    if (res === 'timeout') {
      setState('erreur', 'Sauvegarde en ligne injoignable pour l’instant : données locales affichées.')
      return null
    }
    const [r, p, e] = res
    if (!r.exists) {
      setState('synchronisé')
      return null
    }
    const products = p.docs.map((d) => d.data() as unknown as Product)
    const expenses = e.docs.map((d) => d.data() as unknown as Expense)
    const settings = (r.data()!.settings ?? {}) as Settings
    baseline = {
      settings: JSON.stringify(settings),
      products: new Map(products.map((x) => [x.id, JSON.stringify(x)])),
      expenses: new Map(expenses.map((x) => [x.id, JSON.stringify(x)])),
    }
    setState('synchronisé')
    return { version: 1, products, expenses, settings }
  } catch (err) {
    setState('erreur', `Lecture impossible (${errText(err)})`)
    return null
  }
}

let chain = Promise.resolve()
let timer: ReturnType<typeof setTimeout> | undefined
/** Enregistre (après une courte pause) uniquement ce qui a changé. Une écriture à la fois. */
export function saveApp(data: AppData) {
  clearTimeout(timer)
  timer = setTimeout(() => {
    chain = chain.then(() => flush(data))
  }, 1200)
}

async function flush(data: AppData) {
  const docs = await userDocs()
  if (!docs) return
  const root = docs('app')
  const settingsJson = JSON.stringify(data.settings)
  const ops: (() => Promise<void>)[] = []
  if (settingsJson !== baseline.settings) ops.push(() => root.set({ settings: data.settings as unknown as Record<string, unknown>, updatedAt: new Date().toISOString() }))
  const diff = (name: 'products' | 'expenses', items: { id: string }[]) => {
    const prev = baseline[name]
    const next = new Map(items.map((x) => [x.id, JSON.stringify(x)]))
    for (const [id, json] of next) if (prev.get(id) !== json) ops.push(() => root.collection(name).doc(id).set(JSON.parse(json)))
    for (const id of prev.keys()) if (!next.has(id)) ops.push(() => root.collection(name).doc(id).delete())
    return next
  }
  const products = diff('products', data.products)
  const expenses = diff('expenses', data.expenses)
  if (!ops.length) return
  setState('enregistrement')
  let failed = ''
  for (const op of ops) {
    try {
      await op()
    } catch (e) {
      failed = errText(e)
    }
  }
  baseline = { settings: settingsJson, products, expenses }
  setState(failed ? 'erreur' : 'synchronisé', failed ? `Certains éléments n’ont pas été sauvegardés (${failed})` : '')
}

// ───────── état Fast Buy ─────────
let fbLast = ''
export async function loadDoc(name: string): Promise<Record<string, unknown> | null> {
  const docs = await userDocs()
  if (!docs) return null
  try {
    const s = await docs(name).get()
    const d = s.exists ? s.data() ?? null : null
    if (d) fbLast = JSON.stringify(d)
    return d
  } catch {
    return null
  }
}
let fbChain = Promise.resolve()
export function saveDoc(name: string, body: Record<string, unknown>) {
  const json = JSON.stringify(body)
  if (json === fbLast) return
  fbLast = json
  fbChain = fbChain.then(async () => {
    const docs = await userDocs()
    try {
      await docs?.(name).set(body)
    } catch (e) {
      setState('erreur', `Fast Buy non sauvegardé (${errText(e)})`)
    }
  })
}
