// Service worker : démarrage instantané et fonctionnement hors-ligne.
const CACHE = 'achat-revente-v2'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin) return

  // fichiers versionnés (assets/xxx-hash.js) : cache d'abord, ils ne changent jamais
  if (url.pathname.includes('/assets/')) {
    e.respondWith(
      caches.match(e.request).then(
        (hit) => hit || fetch(e.request).then((res) => {
          const copy = res.clone()
          caches.open(CACHE).then((c) => c.put(e.request, copy))
          return res
        }),
      ),
    )
    return
  }

  // page et icônes : réponse du cache tout de suite, mise à jour en arrière-plan
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request)
      const net = fetch(e.request)
        .then((res) => { if (res.ok) c.put(e.request, res.clone()); return res })
        .catch(() => hit || c.match('./index.html'))
      return hit || net
    }),
  )
})
