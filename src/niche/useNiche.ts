import { useEffect, useSyncExternalStore } from 'react'
import type { Platform, Product } from '../types'
import { isSite } from '../lib/site'
import { NicheEngine } from './engine'
import { nicheAiReady, suggestSite, visionSite } from './ai-site'
import { attachNicheCloud, loadNicheCloud } from './cloud-site'

// site privé Claude : IA via le compte Claude, pas de réseau externe, sauvegarde dans l'espace personnel
const hooks: { meta?: () => void; obs?: (ids: Set<string>) => void } = {}

/** Instance unique : l'exploration continue quand on change de page. */
export const niche = new NicheEngine(
  isSite
    ? { idb: false, suggest: suggestSite, vision: visionSite, aiReady: nicheAiReady, canFetch: false, onMeta: () => hooks.meta?.(), onObs: (ids) => hooks.obs?.(ids) }
    : {},
)

if (isSite) {
  void loadNicheCloud().then(({ meta, obs, index }) => {
    // la sauvegarde en ligne fait foi ; on n'écrit qu'après l'avoir lue
    if (meta || obs) niche.importAll(meta, obs)
    const c = attachNicheCloud(niche, index)
    hooks.meta = c.saveMeta
    hooks.obs = c.saveObs
    // première utilisation : on envoie ce qui existe déjà dans ce navigateur
    if (!meta) c.saveMeta()
    if (!obs) { const b = niche.getSnapshot().batches.map((x) => x.id); if (b.length) c.saveObs(new Set(b)) }
  })
}

export function useNiche(products: Product[], platforms: Platform[]) {
  useEffect(() => niche.setContext(products, platforms), [products, platforms])
  return useSyncExternalStore(niche.subscribe, niche.getSnapshot)
}
