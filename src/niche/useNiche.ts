import { useEffect, useSyncExternalStore } from 'react'
import type { Platform, Product } from '../types'
import { engine as fastBuy } from '../fastbuy/useFastBuy'
import { newProfile } from '../fastbuy/defaults'
import { uid } from '../lib/format'
import { isSite } from '../lib/site'
import { NicheEngine } from './engine'
import { nicheAiReady, suggestSite, visionSite } from './ai-site'
import { attachNicheCloud, loadNicheCloud } from './cloud-site'
import type { NicheResult, NicheSettings } from './types'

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

/**
 * Passerelle vers Fast Buy : la niche devient une recherche surveillée, et son prix de revente prudent
 * (issu de ventes confirmées) devient un prix de référence pour l'analyse des annonces.
 */
export function sendToFastBuy(r: NicheResult, s: NicheSettings): string {
  const fb = fastBuy.getSnapshot().settings
  const name = `Niche · ${r.key.label}`
  const profile = {
    ...newProfile(uid()),
    name,
    brands: r.key.brand ? [r.key.brand] : [],
    keywords: r.key.terms,
    maxPrice: r.profit.buyPrice ? Math.ceil(r.profit.buyPrice * 1.2) : s.maxBuyPrice,
    minProfit: s.minNet,
    minMarginPct: s.minMarginPct,
  }
  const refs = fb.references.filter((x) => x.id !== `niche:${r.key.id}`)
  if (r.profit.resalePrudent !== null) {
    const [first, ...rest] = r.key.brand ? [r.key.brand, ...r.key.terms] : r.key.terms
    if (first) refs.push({ id: `niche:${r.key.id}`, brand: first, model: rest.join(' '), resalePrice: r.profit.resalePrudent })
  }
  fastBuy.updateSettings({ ...fb, profiles: [...fb.profiles.filter((p) => p.name !== name), profile], references: refs })
  return r.profit.resalePrudent !== null ? `Recherche « ${name} » et prix de référence ${r.profit.resalePrudent} € ajoutés à Fast Buy` : `Recherche « ${name} » ajoutée à Fast Buy`
}
