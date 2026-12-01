// Sauvegarde privée de Niche Hunter dans le site Claude (espace personnel data/users/<toi>/, synchronisé entre appareils).
// Les observations sont rangées par import, en paquets de 250 : seuls les imports modifiés sont réécrits.
import { userDocs } from '../lib/cloud'
import type { NicheEngine, Persisted } from './engine'
import type { Observation } from './types'

const CHUNK = 250
type Index = { chunks: Record<string, number> }

const strip = (o: Observation): Observation => ({ ...o, photos: o.photos.filter((p) => p.startsWith('https://')).slice(0, 3) })

export async function loadNicheCloud(): Promise<{ meta: Persisted | null; obs: Observation[] | null; index: Index }> {
  const docs = await userDocs()
  const empty = { meta: null, obs: null, index: { chunks: {} } }
  if (!docs) return empty
  try {
    const [m, i] = await Promise.all([docs('niche').get(), docs('niche-index').get()])
    const index = (i.exists ? (i.data() as Index) : null) ?? { chunks: {} }
    const names = Object.entries(index.chunks).flatMap(([b, n]) => Array.from({ length: n }, (_, k) => `niche-obs-${b}-${k}`))
    const parts = await Promise.all(names.map((n) => docs(n).get().then((s) => (s.exists ? ((s.data()?.obs as Observation[]) ?? []) : []))))
    return { meta: m.exists ? ((m.data() as Persisted) ?? null) : null, obs: names.length ? parts.flat() : null, index }
  } catch {
    return empty
  }
}

export function attachNicheCloud(engine: NicheEngine, index: Index) {
  let chain = Promise.resolve()
  let metaTimer: ReturnType<typeof setTimeout> | undefined
  let obsTimer: ReturnType<typeof setTimeout> | undefined
  const dirty = new Set<string>()
  const run = (f: () => Promise<void>) => { chain = chain.then(f).catch(() => {}) }

  const saveMeta = () => {
    clearTimeout(metaTimer)
    metaTimer = setTimeout(() => run(async () => {
      const docs = await userDocs()
      await docs?.('niche').set(JSON.parse(JSON.stringify(engine.exportMeta())))
    }), 1500)
  }
  const saveObs = (ids: Set<string>) => {
    ids.forEach((b) => dirty.add(b))
    clearTimeout(obsTimer)
    obsTimer = setTimeout(() => run(async () => {
      const docs = await userDocs()
      if (!docs) return
      const batches = [...dirty]
      dirty.clear()
      for (const b of batches) {
        const list = engine.observationsOfBatch(b).map(strip)
        const n = Math.ceil(list.length / CHUNK)
        for (let k = 0; k < n; k++) await docs(`niche-obs-${b}-${k}`).set({ obs: JSON.parse(JSON.stringify(list.slice(k * CHUNK, (k + 1) * CHUNK))) })
        for (let k = n; k < (index.chunks[b] ?? 0); k++) await docs(`niche-obs-${b}-${k}`).delete()
        if (n) index.chunks[b] = n
        else delete index.chunks[b]
      }
      await docs('niche-index').set({ chunks: { ...index.chunks } })
    }), 2000)
  }
  return { saveMeta, saveObs }
}
