// A copy of the built studio that opens without a connection.
export const cacheName = 'openkrea-offline'
const nextName = cacheName + '-next'
const listName = 'offline-files.json'
const hashHeader = 'x-offline-hash'
const at = (path) => new URL(path, document.baseURI).href

// The local launcher and desktop apps already run from files on this computer.
export const canKeepOffline = () =>
  'serviceWorker' in navigator &&
  'caches' in window &&
  'locks' in navigator &&
  !window.__OPEN_STUDIO__ &&
  !window.__TAURI__

// Development servers have no list of files.
export async function offlineList() {
  const response = await fetch(at(listName), { cache: 'no-store' })
  if (!response.ok) throw Error('This copy of the studio cannot be saved for offline use.')
  const list = await response.json()
  if (!Array.isArray(list.files)) throw Error('This copy of the studio cannot be saved for offline use.')
  return list
}

export async function savedList() {
  if (!(await caches.has(cacheName))) return
  const saved = await (await caches.open(cacheName)).match(at(listName))
  return saved?.json()
}

// One change to the copy at a time, across tabs.
const alone = (work) => navigator.locks.request(cacheName, work)

async function digest(response) {
  const bytes = await crypto.subtle.digest('SHA-256', await response.arrayBuffer())
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

// New files are collected to one side and moved in only once every one of them
// has arrived and matches the list, so a copy never mixes two releases.
export function keepOffline({ signal, progress = () => {} } = {}) {
  return alone(async () => {
    const list = await offlineList()
    await navigator.serviceWorker.register(at('sw.js'))
    const cache = await caches.open(cacheName)
    const next = await caches.open(nextName)
    const has = async (store, file) => {
      const saved = await store.match(at(file.path))
      return !!saved && saved.headers.get(hashHeader) === file.hash
    }
    const total = list.files.reduce((sum, file) => sum + file.size, 0)
    let done = 0
    let failed
    const queue = [...list.files]
    async function download() {
      for (let file; !failed && (file = queue.shift()); ) {
        signal?.throwIfAborted()
        // Unchanged files are kept, and an interrupted download carries on.
        if (!(await has(cache, file)) && !(await has(next, file))) {
          const response = await fetch(at(file.path), { cache: 'no-cache', signal })
          if (!response.ok || (await digest(response.clone())) !== file.hash)
            throw Error('Could not download ' + file.path + '.')
          const headers = new Headers(response.headers)
          headers.set(hashHeader, file.hash)
          await next.put(at(file.path), new Response(await response.blob(), { headers }))
        }
        progress((done += file.size), total)
      }
    }
    // Let every worker stop before reporting a failure and releasing the lock.
    const workers = Array.from({ length: 4 }, () =>
      download().catch((error) => {
        failed ||= error
      }),
    )
    await Promise.all(workers)
    if (failed) throw failed
    for (const request of await next.keys()) await cache.put(request, await next.match(request))
    // A visit to the folder itself is the same page.
    const page = await cache.match(at('index.html'))
    if (page) await cache.put(at('./'), page)
    const keep = new Set([at('./'), at(listName), ...list.files.map((file) => at(file.path))])
    for (const request of await cache.keys())
      if (!keep.has(request.url)) await cache.delete(request)
    await cache.put(at(listName), new Response(JSON.stringify(list)))
    await caches.delete(nextName)
    return total
  })
}

export function removeOffline() {
  return alone(async () => {
    await caches.delete(nextName)
    await caches.delete(cacheName)
    const registration = await navigator.serviceWorker.getRegistration(at('./'))
    await registration?.unregister()
  })
}

// After a new release, bring a saved copy up to date while there is a connection.
export async function refreshOffline() {
  if (!canKeepOffline() || !navigator.onLine || !(await caches.has(cacheName))) return
  const [list, saved] = await Promise.all([offlineList(), savedList()])
  if (saved?.version !== list.version) await keepOffline()
}
