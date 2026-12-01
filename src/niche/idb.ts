// Petit accès IndexedDB : les observations peuvent dépasser la limite de localStorage (~5 Mo).
const DB = 'niche-hunter'
const STORES = ['observations', 'photos'] as const
export type StoreName = (typeof STORES)[number]

let dbp: Promise<IDBDatabase> | null = null
function open(): Promise<IDBDatabase> {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1)
      r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s) }
      r.onsuccess = () => res(r.result)
      r.onerror = () => rej(r.error)
    })
  }
  return dbp
}

const done = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error) })

export const idbAvailable = () => typeof indexedDB !== 'undefined'

export async function idbAll<T>(store: StoreName): Promise<T[]> {
  const db = await open()
  return new Promise((res, rej) => {
    const r = db.transaction(store).objectStore(store).getAll()
    r.onsuccess = () => res(r.result as T[])
    r.onerror = () => rej(r.error)
  })
}

export async function idbPut<T>(store: StoreName, items: [string, T][]) {
  if (!items.length) return
  const db = await open()
  const t = db.transaction(store, 'readwrite')
  const s = t.objectStore(store)
  for (const [k, v] of items) s.put(v, k)
  await done(t)
}

export async function idbDelete(store: StoreName, keys: string[]) {
  if (!keys.length) return
  const db = await open()
  const t = db.transaction(store, 'readwrite')
  const s = t.objectStore(store)
  for (const k of keys) s.delete(k)
  await done(t)
}

export async function idbClear(store: StoreName) {
  const db = await open()
  const t = db.transaction(store, 'readwrite')
  t.objectStore(store).clear()
  await done(t)
}
