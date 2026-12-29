// Registered only after someone asks for an offline copy. The network always
// comes first, so an online visit is never served an older build. This worker
// writes nothing: src/tools/offline.js keeps the copy.
const name = 'openkrea-offline'

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return
  event.respondWith(
    fetch(request).catch(async (error) => {
      const cache = await caches.open(name)
      const saved = await cache.match(request, { ignoreSearch: true, ignoreVary: true })
      if (saved) return saved
      throw error
    }),
  )
})
