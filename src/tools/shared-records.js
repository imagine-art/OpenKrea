import { get, promisifyRequest } from 'idb-keyval'
import { recordPictures } from './record-pictures.js'

const same = (a, b) =>
  a === b || (a && b && typeof a === 'object' && JSON.stringify(a) === JSON.stringify(b))
const fields = (a, b) =>
  Object.keys({ ...a, ...b }).filter((name) => name !== 'id' && !same(a[name], b[name]))
const byId = (rows) => new Map(rows.map((row) => [row.id, row]))

// Apply what changed between two lists of one tab to the stored list. Records and
// fields that this tab left alone keep the value another tab gave them.
export function mergeRecords(stored, before, after) {
  const old = byId(before)
  const now = byId(after)
  const added = after.filter((row) => !old.has(row.id))
  const kept = stored.filter((row) => (old.has(row.id) ? now.has(row.id) : !now.has(row.id)))
  return [
    ...added,
    ...kept.map((row) => {
      const next = now.get(row.id)
      const changed = next ? fields(old.get(row.id), next) : []
      return changed.length
        ? { ...row, ...Object.fromEntries(changed.map((name) => [name, next[name]])) }
        : row
    }),
  ]
}

// Keep the object of an unchanged record, for code that still holds it.
export function reuseRecords(current, rows) {
  const old = byId(current)
  return rows.map((row) => {
    const item = old.get(row.id)
    return item && !fields(item, row).length ? item : row
  })
}

// Write every key or none of them. A function receives the value stored now, so
// that no other tab can save between reading a list and writing it back. It can
// use the store for records that belong to the list.
function write(db, entries) {
  let failure
  return db('readwrite', (store) => {
    const done = promisifyRequest(store.transaction)
    const attempt = (action) => {
      if (failure) return
      try {
        action()
      } catch (error) {
        failure = error
        store.transaction.abort()
      }
    }
    for (const [name, value] of entries) {
      attempt(() => {
        if (typeof value !== 'function') return store.put(value, name)
        const stored = store.get(name)
        stored.onsuccess = () => attempt(() => store.put(value(stored.result, store), name))
      })
    }
    return done
  }).catch((error) => {
    throw failure || error || Error('Could not save in this browser.')
  })
}

// One list of records that several tabs can edit. `adopt` receives the stored list
// after a load, after a save and, with `true`, after a change in another tab. Its
// third argument is the list this tab last saw, to find edits it has yet to save.
// With `pictures`, embedded pictures are stored beside the list, not inside it.
export function sharedRecords(key, db, adopt, { pictures = false } = {}) {
  const shelf = pictures ? recordPictures(key) : undefined
  let seen = []
  let version = 0
  const copy = (rows) => rows.map((row) => ({ ...row }))
  const list = (rows = []) => {
    if (!Array.isArray(rows)) throw Error('Invalid list in browser storage.')
    return rows
  }
  const take = (rows, remote) => {
    const before = seen
    seen = copy(rows)
    adopt(rows, remote, before)
  }
  async function read() {
    if (!shelf) return { rows: list(await get(key, db)) }
    let result
    await db('readonly', (store) => {
      const request = store.get(key)
      request.onsuccess = () => {
        const rows = request.result
        result = { rows, pictures: Array.isArray(rows) ? shelf.read(store, rows) : new Map() }
      }
      return promisifyRequest(store.transaction)
    })
    return { ...result, rows: list(result.rows) }
  }
  const open = ({ rows, pictures }) => (shelf ? shelf.open(rows, pictures) : rows)
  async function load(remote = false) {
    const current = version
    const result = await read()
    // A save that started in the meantime reads the newer list itself.
    if (current === version) take(open(result), remote)
  }
  // The entry that saves these rows, also inside the transaction of another list.
  const change = (rows, prepare = (merged) => merged, done = () => {}) => {
    const after = copy(rows)
    return [key, (value, store) => {
      const stored = list(value)
      if (!shelf) {
        const rows = prepare(mergeRecords(stored, seen, after))
        done({ rows })
        return rows
      }
      const rows = prepare(mergeRecords(shelf.pack(stored), shelf.pack(seen), shelf.pack(after)))
      done({ rows, pictures: shelf.write(store, stored, rows) })
      return rows
    }]
  }
  const channel = new BroadcastChannel('openkrea-records')
  channel.onmessage = ({ data }) => {
    if (data.includes(key)) load(true).catch(() => {})
  }
  // Node keeps a unit test running for as long as a channel is open.
  channel.unref?.()
  async function save(rows, changes = [], prepare = (merged) => merged) {
    const current = ++version
    const after = copy(rows)
    let merged
    const entry = change(after, prepare, (result) => (merged = result))
    await write(db, [entry, ...changes])
    // A later save of this tab was made from this list, not from the merged one.
    seen = after
    if (current === version) take(open(merged), false)
    channel.postMessage([key, ...changes.map(([name]) => name)])
  }
  return { load, save, change, stop: () => (channel.onmessage = null) }
}
