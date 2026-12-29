import { checkFileRecords, mergeValue } from './studio-backup-format.js'

// Every place the studio keeps work. Sign-ins and provider keys are not here:
// keys stay with the local runner, and sessions stay in local storage.
export const sources = [
  { name: 'openkrea-studio', stores: [{ name: 'project' }] },
  { name: 'openkrea-library', stores: [{ name: 'items' }] },
  // The layered editor, with the schema it creates itself.
  { name: 'minipaint', stores: [{ name: 'documents', keyPath: 'id' }, { name: 'images' }] },
]
const studio = 'openkrea-studio'
const canvasKeys = new Set(['current', 'workspace', 'revision'])

function open({ name, stores }) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name)
    request.onupgradeneeded = () => {
      for (const { name, keyPath } of stores)
        request.result.createObjectStore(name, keyPath ? { keyPath } : undefined)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

// Run work on all stores of one database, saving everything or nothing.
async function transact(source, mode, work) {
  const database = await open(source)
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(
        source.stores.map((store) => store.name),
        mode,
      )
      let result, failure
      transaction.oncomplete = () => resolve(result)
      transaction.onabort = () => reject(failure || transaction.error)
      const fail = (error) => {
        failure = error
        transaction.abort()
      }
      work(transaction, (value) => (result = value), fail)
    })
  } finally {
    database.close()
  }
}

function readStores(source, transaction, then) {
  const found = new Map()
  let waiting = source.stores.length
  for (const { name } of source.stores) {
    const store = transaction.objectStore(name)
    const keys = store.getAllKeys()
    const values = store.getAll()
    values.onsuccess = () => {
      found.set(name, new Map(keys.result.map((key, i) => [key, values.result[i]])))
      if (!--waiting) then(found)
    }
  }
}

export async function readStudio() {
  const databases = []
  for (const source of sources) {
    const found = await transact(source, 'readonly', (transaction, done) =>
      readStores(source, transaction, done),
    )
    databases.push({
      name: source.name,
      stores: source.stores.map(({ name }) => ({
        name,
        // The revision belongs to this browser's tabs, not to the drawing.
        entries: [...found.get(name)].filter(
          ([key]) => !(source.name === studio && key === 'revision'),
        ),
      })),
    })
  }
  return databases
}

const entriesOf = (backup, database, store) =>
  new Map(
    backup.databases.find((d) => d.name === database)?.stores.find((s) => s.name === store)
      ?.entries,
  )

export function describeBackup(backup) {
  const library = entriesOf(backup, 'openkrea-library', 'items')
  return {
    created: backup.created,
    files: library.get('data')?.length || 0,
    drawing: entriesOf(backup, studio, 'project').has('current'),
  }
}

// True while the canvas holds nothing the person has edited.
export async function untouchedCanvas() {
  const source = sources[0]
  const found = await transact(source, 'readonly', (transaction, done) =>
    readStores(source, transaction, done),
  )
  return !(found.get('project').get('current')?.states?.length > 1)
}

export async function restoreStudio(backup, { replaceCanvas }) {
  checkFileRecords(entriesOf(backup, 'openkrea-library', 'items').get('data'))
  let added = 0
  for (const source of sources) {
    const incoming = backup.databases.find((database) => database.name === source.name)
    if (!incoming) continue
    added += await transact(source, 'readwrite', (transaction, done, fail) =>
      readStores(source, transaction, (found) => {
        try {
          let count = 0
          for (const { name, keyPath } of source.stores) {
            const store = transaction.objectStore(name)
            const current = found.get(name)
            const entries = new Map(incoming.stores.find((s) => s.name === name)?.entries)
            const put = (key, value) => (keyPath ? store.put(value) : store.put(value, key))
            if (source.name === studio) {
              if (entries.has('current') && (replaceCanvas || !current.has('current'))) {
                put('current', entries.get('current'))
                if (entries.has('workspace')) put('workspace', entries.get('workspace'))
                else store.delete('workspace')
                // Tabs that are still open must not write over the restored drawing.
                put('revision', crypto.randomUUID())
                count++
              }
              for (const key of canvasKeys) entries.delete(key)
            }
            for (const [key, value] of entries) {
              const merged = mergeValue(current.get(key), value)
              if (merged.value !== undefined) put(key, merged.value)
              count += merged.added
            }
          }
          done(count)
        } catch (error) {
          fail(error)
        }
      }),
    )
  }
  const channel = new BroadcastChannel('openkrea-records')
  channel.postMessage(['data'])
  channel.close()
  return added
}
