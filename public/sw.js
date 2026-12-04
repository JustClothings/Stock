// Service worker : démarrage instantané et fonctionnement hors-ligne.
const CACHE = 'achat-revente-v4'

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

  // page : réseau d'abord (toujours la dernière version), cache si hors-ligne ou réseau trop lent
  if (e.request.mode === 'navigate' || url.pathname.endsWith('/') || url.pathname.endsWith('.html')) {
    e.respondWith(
      caches.open(CACHE).then(async (c) => {
        const net = fetch(e.request, { cache: 'no-store' }).then((res) => { if (res.ok) c.put(e.request, res.clone()); return res })
        const slow = new Promise((r) => setTimeout(r, 3000)).then(() => c.match(e.request))
        try {
          return (await Promise.race([net, slow])) || (await net)
        } catch {
          return (await c.match(e.request)) || (await c.match('./index.html')) || Response.error()
        }
      }),
    )
    return
  }

  // icônes, manifeste… : cache tout de suite, mise à jour en arrière-plan
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(e.request)
      const net = fetch(e.request)
        .then((res) => { if (res.ok) c.put(e.request, res.clone()); return res })
        .catch(() => hit || Response.error())
      return hit || net
    }),
  )
})

// Clic sur une notification Fast Buy : ouvre (ou remet au premier plan) l'app sur le récapitulatif de l'annonce.
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const target = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope)
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => c.url.startsWith(self.registration.scope))
      if (client) {
        client.postMessage({ type: 'fastbuy-open', hash: target.hash })
        return client.focus()
      }
      return self.clients.openWindow(target.href)
    }),
  )
})
