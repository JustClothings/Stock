// Accès privé : code d'accès vérifié localement (PBKDF2-SHA-256, sel aléatoire). Le code n'est jamais stocké en clair.
// Limite : l'app est un site statique ; ce verrou protège l'accès à l'interface et aux données de CET appareil,
// pas l'adresse du site elle-même (voir README → Accès privé).
const KEY = 'app-lock:v1'
const SESSION = 'app-lock:unlocked'
const ITER = 210_000

export interface LockConfig {
  salt: string
  hash: string
  iterations: number
  /** verrouillage automatique après N minutes d'inactivité ou d'app en arrière-plan (0 = jamais) */
  autoLockMin: number
  /** tentatives échouées consécutives et blocage temporaire */
  failures: number
  blockedUntil: number
}

const b64 = (buf: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(buf instanceof Uint8Array ? buf : new Uint8Array(buf))))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function derive(code: string, salt: Uint8Array, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code.normalize('NFKC')), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations }, key, 256)
  return b64(bits)
}

/** comparaison à temps constant */
const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0

export type LockStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
const ls = (): LockStorage | null => (typeof localStorage !== 'undefined' ? localStorage : null)
const ss = (): LockStorage | null => (typeof sessionStorage !== 'undefined' ? sessionStorage : null)

export function getLock(store = ls()): LockConfig | null {
  try {
    const raw = store?.getItem(KEY)
    return raw ? (JSON.parse(raw) as LockConfig) : null
  } catch {
    return null
  }
}

export const MIN_CODE = 6

export async function setLock(code: string, autoLockMin: number, store = ls()): Promise<void> {
  if (code.length < MIN_CODE) throw new Error(`Le code doit faire au moins ${MIN_CODE} caractères`)
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const cfg: LockConfig = { salt: b64(salt), hash: await derive(code, salt, ITER), iterations: ITER, autoLockMin, failures: 0, blockedUntil: 0 }
  store?.setItem(KEY, JSON.stringify(cfg))
}

export function updateAutoLock(min: number, store = ls()) {
  const c = getLock(store)
  if (c) store?.setItem(KEY, JSON.stringify({ ...c, autoLockMin: min }))
}

export function removeLock(store = ls(), session = ss()) {
  store?.removeItem(KEY)
  session?.removeItem(SESSION)
}

export type VerifyResult = { ok: true } | { ok: false; waitMs: number; message: string }

/** Vérifie le code ; après 5 échecs, attente croissante (30 s, 1 min, 2 min… max 15 min). */
export async function verify(code: string, now = Date.now(), store = ls()): Promise<VerifyResult> {
  const c = getLock(store)
  if (!c) return { ok: true }
  if (c.blockedUntil > now) return { ok: false, waitMs: c.blockedUntil - now, message: 'Trop de tentatives' }
  const h = await derive(code, unb64(c.salt), c.iterations)
  if (same(h, c.hash)) {
    store?.setItem(KEY, JSON.stringify({ ...c, failures: 0, blockedUntil: 0 }))
    return { ok: true }
  }
  const failures = c.failures + 1
  const waitMs = failures >= 5 ? Math.min(15 * 60_000, 30_000 * 2 ** (failures - 5)) : 0
  store?.setItem(KEY, JSON.stringify({ ...c, failures, blockedUntil: waitMs ? now + waitMs : 0 }))
  return { ok: false, waitMs, message: 'Code incorrect' }
}

// déverrouillage valable pour l'onglet en cours (sessionStorage) jusqu'au verrouillage automatique
export const markUnlocked = (session = ss()) => session?.setItem(SESSION, String(Date.now()))
export const isUnlocked = (session = ss()) => !!session?.getItem(SESSION)
export const lockNow = (session = ss()) => session?.removeItem(SESSION)
