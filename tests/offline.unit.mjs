import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'
import { cacheName, keepOffline, savedList } from '../src/tools/offline.js'

// The parts of the browser the copy uses, with a server that can change releases.
const base = 'https://studio.test/'
const stores = new Map()
const store = () => {
  const entries = new Map()
  const key = (request) => new URL(request.url || request, base).href
  return {
    match: async (request) => entries.get(key(request))?.clone(),
    put: async (request, response) => void entries.set(key(request), response),
    delete: async (request) => entries.delete(key(request)),
    keys: async () => [...entries.keys()].map((url) => ({ url })),
  }
}
let files = {}
let broken
let fetched = []
const list = () => ({
  version: JSON.stringify(files),
  files: Object.entries(files).map(([path, text]) => ({
    path,
    size: text.length,
    hash: createHash('sha256').update(text).digest('hex'),
  })),
})
const define = (name, value) => Object.defineProperty(globalThis, name, { value, configurable: true })
define('document', { baseURI: base })
define('navigator', {
  locks: { request: (_name, work) => work() },
  serviceWorker: { register: async () => {} },
})
define('caches', {
  open: async (name) => stores.get(name) || stores.set(name, store()).get(name),
  has: async (name) => stores.has(name),
  delete: async (name) => stores.delete(name),
})
define('fetch', async (url) => {
  const path = url.slice(base.length)
  if (path === 'offline-files.json') return new Response(JSON.stringify(list()))
  fetched.push(path)
  if (path === broken) return new Response('gone', { status: 404 })
  return new Response(files[path])
})
const text = async (path) => (await (await caches.open(cacheName)).match(base + path))?.text()

test('a release that only partly arrives leaves the saved copy as it was', async () => {
  files = { 'index.html': 'one', 'assets/a.js': 'a', 'editor.js': 'same' }
  await keepOffline()
  assert.equal(await text(''), 'one')

  files = { 'index.html': 'two', 'assets/b.js': 'b', 'editor.js': 'same' }
  broken = 'assets/b.js'
  await assert.rejects(keepOffline(), /Could not download assets\/b\.js/)
  assert.equal(await text('index.html'), 'one')
  assert.equal(await text('assets/a.js'), 'a')
  assert.notEqual((await savedList()).version, list().version)

  broken = undefined
  fetched = []
  await keepOffline()
  assert.equal(await text(''), 'two')
  assert.equal(await text('assets/b.js'), 'b')
  assert.equal(await text('assets/a.js'), undefined)
  // What already arrived, and what did not change, is not downloaded again.
  assert.ok(!fetched.includes('editor.js') && !fetched.includes('index.html'), fetched.join())
})

test('a file that does not match the list is refused', async () => {
  stores.clear()
  files = { 'index.html': 'new' }
  const real = globalThis.fetch
  define('fetch', async (url) => (url.endsWith('index.html') ? new Response('old') : real(url)))
  await assert.rejects(keepOffline(), /Could not download index\.html/)
  assert.equal(await savedList(), undefined)
  define('fetch', real)
})
