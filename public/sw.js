const cache = 'brechas-pt-offline-1'
const fallback = '/sem-ligacao.html'
self.addEventListener('install', (e) => e.waitUntil(caches.open(cache).then((c) => c.add(fallback))))
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (
    e.request.method !== 'GET' ||
    e.request.mode !== 'navigate' ||
    u.origin !== self.location.origin ||
    u.pathname.startsWith('/admin') ||
    u.pathname.startsWith('/api/')
  )
    return
  e.respondWith(fetch(e.request).catch(() => caches.open(cache).then((c) => c.match(fallback))))
})
