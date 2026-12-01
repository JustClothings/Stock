// Mode « site privé » : l'application tourne comme artifact Claude (page privée sur claude.ai).
// La page y est isolée : pas de requêtes réseau externes, pas de service worker, pas de confirm()/alert(),
// téléchargements via une capacité dédiée. Les capacités Claude remplacent ces fonctions :
//  - db      : sauvegarde privée de tes données, synchronisée entre tes appareils,
//  - sample  : analyse IA via ton propre compte Claude (plus besoin de clé API),
//  - downloads : export JSON / CSV.

type ClaudeRuntime = { use: (name: string) => Promise<unknown> }

export const isSite = typeof window !== 'undefined' && !!(window as unknown as { claude?: ClaudeRuntime }).claude

const cache = new Map<string, Promise<unknown>>()
/** Capacité Claude ou null si indisponible (toujours null hors mode site). */
export function capability<T>(name: string): Promise<T | null> {
  if (!isSite) return Promise.resolve(null)
  if (!cache.has(name)) {
    const rt = (window as unknown as { claude: ClaudeRuntime }).claude
    cache.set(name, rt.use(name).catch(() => null))
  }
  return cache.get(name) as Promise<T | null>
}
