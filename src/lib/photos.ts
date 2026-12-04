/**
 * Photos des articles, stockées dans IndexedDB (bien plus de place que localStorage).
 * Un article référence sa photo par « idb:<clé> » ; les liens https:// restent acceptés.
 */
const DB = 'achat-revente-photos'
const STORE = 'photos'
const PREFIX = 'idb:'

let dbPromise: Promise<IDBDatabase> | null = null
function db() {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return dbPromise
}
function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const req = run(d.transaction(STORE, mode).objectStore(STORE))
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      }),
  )
}

export const isStoredPhoto = (photo: string) => photo.startsWith(PREFIX)
const keyOf = (photo: string) => photo.slice(PREFIX.length)

/** Photos ajoutées dans un formulaire pas encore enregistré : jamais nettoyées. */
const pending = new Set<string>()
export const releasePending = () => pending.clear()

const urls = new Map<string, string>()

export async function savePhoto(blob: Blob): Promise<string> {
  const key = `ph-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`
  await tx('readwrite', (s) => s.put(blob, key))
  pending.add(key)
  urls.set(key, URL.createObjectURL(blob))
  // demande à Safari de ne pas effacer ces données en cas de manque de place
  void navigator.storage?.persist?.()
  return PREFIX + key
}

/** URL affichable pour une photo (lien, data: ou photo stockée). */
export async function photoUrl(photo: string): Promise<string> {
  if (!isStoredPhoto(photo)) return photo
  const key = keyOf(photo)
  const hit = urls.get(key)
  if (hit) return hit
  const blob = await tx<Blob | undefined>('readonly', (s) => s.get(key))
  if (!blob) return ''
  const url = URL.createObjectURL(blob)
  urls.set(key, url)
  return url
}
export const cachedPhotoUrl = (photo: string) => (isStoredPhoto(photo) ? urls.get(keyOf(photo)) ?? '' : photo)

/** Supprime les photos qui ne sont plus utilisées par aucun article. */
export async function cleanupPhotos(used: string[]) {
  const keep = new Set(used.filter(isStoredPhoto).map(keyOf))
  const keys = await tx<IDBValidKey[]>('readonly', (s) => s.getAllKeys())
  for (const k of keys) {
    const key = String(k)
    if (keep.has(key) || pending.has(key)) continue
    await tx('readwrite', (s) => s.delete(key))
    const u = urls.get(key)
    if (u) URL.revokeObjectURL(u)
    urls.delete(key)
  }
}

/** Réduit la photo (bord max 1000 px, JPEG) : nette pour reconnaître le sac, légère à stocker. */
export async function compressImage(file: File, max = 1000, quality = 0.82): Promise<Blob> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
    const w = Math.round(img.naturalWidth * scale)
    const h = Math.round(img.naturalHeight * scale)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    canvas.getContext('2d')!.drawImage(img, 0, 0, w, h)
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality))
    return blob ?? file
  } finally {
    URL.revokeObjectURL(src)
  }
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result))
    r.onerror = () => reject(r.error)
    r.readAsDataURL(blob)
  })

/** Pour la sauvegarde JSON : toutes les photos utilisées, en base64. */
export async function exportPhotos(used: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {}
  for (const photo of new Set(used.filter(isStoredPhoto))) {
    const blob = await tx<Blob | undefined>('readonly', (s) => s.get(keyOf(photo)))
    if (blob) out[keyOf(photo)] = await toDataUrl(blob)
  }
  return out
}

export async function importPhotos(photos: Record<string, string> | undefined) {
  for (const [key, dataUrl] of Object.entries(photos ?? {})) {
    const blob = await (await fetch(dataUrl)).blob()
    await tx('readwrite', (s) => s.put(blob, key))
    const u = urls.get(key)
    if (u) URL.revokeObjectURL(u)
    urls.delete(key)
  }
}
