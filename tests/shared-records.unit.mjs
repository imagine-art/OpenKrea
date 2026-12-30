import assert from 'node:assert/strict'
import test from 'node:test'
import { sharedRecords } from '../src/tools/shared-records.js'
import { revisions } from '../src/tools/board-revisions.js'
import { mergeSessions } from '../src/tools/image-sessions.js'

// A small store with one transaction at a time, which commits every write or none.
function storage() {
  const data = new Map()
  let queue = Promise.resolve()
  const tick = () => new Promise((resolve) => setImmediate(resolve))
  const db = (mode, callback) => new Promise((resolve, reject) => {
    queue = queue.then(async () => {
      const changes = new Map()
      const requests = []
      let aborted = false
      const transaction = { abort: () => (aborted = true) }
      const store = {
        transaction,
        get(name) {
          const request = {}
          requests.push(() => {
            request.result = structuredClone(changes.has(name) ? changes.get(name) : data.get(name))
            request.onsuccess?.()
          })
          return request
        },
        put(value, name) {
          if (db.full === name) throw new DOMException('Full', 'QuotaExceededError')
          changes.set(name, structuredClone(value))
          db.writes?.push(name)
        },
        delete: (name) => void changes.set(name, undefined),
      }
      try {
        Promise.resolve(callback(store)).then(resolve, reject)
      } catch (error) {
        return reject(error)
      }
      while (requests.length && !aborted) {
        await tick()
        requests.shift()()
      }
      await tick()
      if (aborted) return transaction.onabort?.()
      for (const [name, value] of changes) value === undefined ? data.delete(name) : data.set(name, value)
      transaction.oncomplete?.()
    })
  })
  return { db, data }
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 60))
// News from another tab can take longer on a busy computer. The checks after this still fail when it never comes.
async function until(ready) {
  for (const end = Date.now() + 5000; !ready() && Date.now() < end; ) await settle()
}
async function tab(db, key = 'data', options) {
  const view = { rows: [] }
  view.records = sharedRecords(key, db, (rows, remote) => {
    view.rows = rows
    view.remote = remote
  }, options)
  await view.records.load()
  return view
}
const names = (boards) => boards.map((board) => board.name)

test('two tabs that save at the same moment keep both new files', async () => {
  const { db, data } = storage()
  const [a, b] = [await tab(db), await tab(db)]
  await Promise.all([a.records.save([{ id: 'a' }]), b.records.save([{ id: 'b' }])])
  assert.deepEqual(data.get('data').map((row) => row.id).sort(), ['a', 'b'])
  await until(() => a.rows.length > 1 && b.rows.length > 1)
  for (const { rows } of [a, b]) assert.deepEqual(rows.map((row) => row.id).sort(), ['a', 'b'])
  a.records.stop()
  b.records.stop()
})

test('a failed save writes nothing and reports the storage error', async () => {
  const { db, data } = storage()
  const { records } = await tab(db)
  await records.save([{ id: 'a' }], [['photo-a', 'pixels']])
  db.full = 'data'
  await assert.rejects(records.save([{ id: 'b' }, { id: 'a' }], [['photo-b', 'pixels']]), { name: 'QuotaExceededError' })
  assert.equal(data.has('photo-b'), false)
  db.full = undefined
  await records.save([{ id: 'c' }, { id: 'a' }])
  assert.deepEqual(data.get('data').map((row) => row.id), ['c', 'a'])
  records.stop()
})

test('undo in one tab keeps the boards and names that another tab saved', async () => {
  const { db, data } = storage()
  const access = new AbortController()
  const options = { signal: access.signal }
  const first = await revisions(db, options)
  first.boards.unshift({ id: 'a', name: 'Harbor', items: ['one'] })
  await first.save('a')
  const second = await revisions(db, options)
  second.boards.unshift({ id: 'b', name: 'Forest', items: [] })
  await second.save('b')
  await until(() => first.boards.length > 1)
  assert.deepEqual(names(first.boards), ['Forest', 'Harbor'])
  second.boards.find((board) => board.id === 'a').name = 'Quiet harbor'
  await second.save('b')
  await until(() => names(first.boards).includes('Quiet harbor'))
  first.boards.find((board) => board.id === 'a').items = ['one', 'two']
  await first.save('a')
  assert.equal(first.step(true), 'a')
  await first.save('a', false)
  assert.deepEqual(data.get('moodboards-v1'), [
    { id: 'b', name: 'Forest', items: [] },
    { id: 'a', name: 'Quiet harbor', items: ['one'] },
  ])
  first.step(false)
  await first.save('a', false)
  assert.deepEqual(data.get('moodboards-v1')[1].items, ['one', 'two'])
  access.abort()
})

test('undo after a reload keeps a board that the last tab had not seen', async () => {
  const { db, data } = storage()
  const access = new AbortController()
  const options = { signal: access.signal }
  const first = await revisions(db, options)
  const second = await revisions(db, options)
  first.boards.unshift({ id: 'a', name: 'Harbor', items: [] })
  second.boards.unshift({ id: 'b', name: 'Forest', items: [] })
  await Promise.all([first.save('a'), second.save('b')])
  const reopened = await revisions(db, options)
  assert.deepEqual(names(reopened.boards), ['Forest', 'Harbor'])
  reopened.step(true)
  await reopened.save(reopened.activeId, false)
  assert.deepEqual(names(data.get('moodboards-v1')), ['Harbor'])
  access.abort()
})

test('a copied community board joins the boards of other tabs in one transaction', async () => {
  const { db, data } = storage()
  const access = new AbortController()
  const files = await tab(db)
  const community = await revisions(db, { signal: access.signal })
  const other = await tab(db, 'moodboards-v1')
  await other.records.save([{ id: 'a', name: 'Harbor', items: [] }])
  community.boards.unshift({ id: 'b', name: 'Copied', items: ['photo'] })
  await files.records.save([{ id: 'photo' }], community.changes('b'))
  assert.deepEqual(names(data.get('moodboards-v1')), ['Copied', 'Harbor'])
  assert.equal(data.get('moodboards-cursor-v1').id, 'b')
  await until(() => other.rows.length > 1)
  assert.deepEqual(names(other.rows), ['Copied', 'Harbor'])
  access.abort()
  for (const { records } of [files, other]) records.stop()
})

test('image sessions keep what another tab added, renamed, removed or restored', () => {
  const before = { current: 'a', sessions: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], hidden: ['old', 'mine'] }
  const stored = {
    current: 'c',
    sessions: [{ id: 'c', name: 'C' }, { id: 'a', name: 'Renamed' }, { id: 'b', name: 'B' }],
    hidden: ['mine', 'theirs'],
  }
  const after = {
    current: 'd',
    sessions: [{ id: 'd', name: 'D' }, { id: 'a', name: 'A' }, { id: 'b', name: 'Better' }],
    hidden: ['old', 'new'],
  }
  assert.deepEqual(mergeSessions(stored, before, after), {
    current: 'd',
    sessions: [{ id: 'd', name: 'D' }, { id: 'c', name: 'C' }, { id: 'a', name: 'Renamed' }, { id: 'b', name: 'Better' }],
    hidden: ['theirs', 'new'],
  })
})

const picture = (letter) => 'data:image/png;base64,' + letter.repeat(9000)
const pictureNames = (data) => [...data.keys()].filter((name) => name.startsWith('data-picture/'))
const library = (db) => tab(db, 'data', { pictures: true })

test('pictures are stored beside the list, and a small edit writes none of them', async () => {
  const { db, data } = storage()
  const view = await library(db)
  const rows = [
    { id: 'a', src: picture('a'), generationContext: { refs: [{ snapshot: picture('r') }] } },
    { id: 'b', src: picture('b'), generationContext: { refs: [{ snapshot: picture('r') }] } },
  ]
  await view.records.save(rows)
  assert.deepEqual(view.rows, rows)
  assert.ok(JSON.stringify(data.get('data')).length < 1000)
  // Both rows use the same reference, which is stored once.
  assert.equal(pictureNames(data).length, 3)
  db.writes = []
  await view.records.save(view.rows.map((row) => (row.id === 'a' ? { ...row, star: true } : row)))
  assert.deepEqual(db.writes, ['data'])
  assert.deepEqual((await library(db)).rows, [{ ...rows[0], star: true }, rows[1]])
  await view.records.save(view.rows.filter((row) => row.id !== 'a'))
  assert.equal(pictureNames(data).length, 2)
  assert.deepEqual((await library(db)).rows, [rows[1]])
})

test('a library of an earlier version is moved by the next save, or stays as it was', async () => {
  const { db, data } = storage()
  const old = [{ id: 'a', src: picture('a') }, { id: 'b', src: picture('b') }]
  data.set('data', structuredClone(old))
  const [view, other] = [await library(db), await library(db)]
  assert.deepEqual(view.rows, old)
  assert.deepEqual(data.get('data'), old)
  db.full = 'data'
  await assert.rejects(view.records.save([{ id: 'c', src: picture('c') }, ...old]), { name: 'QuotaExceededError' })
  assert.deepEqual([...data], [['data', old]])
  db.full = undefined
  await view.records.save([{ id: 'c', src: picture('c') }, ...old])
  assert.equal(pictureNames(data).length, 3)
  // The other tab still knew the old list. Its edit keeps every picture.
  await other.records.save([{ ...old[0], star: true }, old[1]])
  const reopened = await library(db)
  assert.deepEqual(reopened.rows, [{ id: 'c', src: picture('c') }, { ...old[0], star: true }, old[1]])
  assert.equal(pictureNames(data).length, 3)
})

test('a tab that still runs an earlier version loses no pictures', async () => {
  const { db, data } = storage()
  const [view, earlier] = [await library(db), await tab(db)]
  await view.records.save([{ id: 'a', src: picture('a') }])
  await until(() => earlier.rows.length)
  await earlier.records.save([{ id: 'b', src: picture('b') }, { ...earlier.rows[0], star: true }])
  await until(() => view.rows.length > 1)
  const expected = [{ id: 'b', src: picture('b') }, { id: 'a', src: picture('a'), star: true }]
  assert.deepEqual(view.rows, expected)
  await view.records.save(view.rows.map((row) => ({ ...row, title: row.id })))
  assert.equal(pictureNames(data).length, 2)
  assert.deepEqual((await library(db)).rows, expected.map((row) => ({ ...row, title: row.id })))
})

test('two tabs that add, replace and delete pictures at once keep the list and records in step', async () => {
  const { db, data } = storage()
  const [a, b] = [await library(db), await library(db)]
  await a.records.save(['1', '2', '3'].map((id) => ({ id, src: picture(id) })))
  await until(() => b.rows.length === 3)
  await Promise.all([
    a.records.save([{ id: '4', src: picture('4') }, ...a.rows.filter((row) => row.id !== '1')]),
    b.records.save(b.rows.map((row) => (row.id === '2' ? { ...row, src: picture('x') } : { ...row, star: true }))),
    // A second save of the same tab starts before the first one has finished.
    a.records.save([{ id: '5', src: picture('5') }, { id: '4', src: picture('4') }, ...a.rows.filter((row) => row.id !== '1')]),
  ])
  const { rows } = await library(db)
  assert.deepEqual(Object.fromEntries(rows.map((row) => [row.id, row.src])), {
    2: picture('x'), 3: picture('3'), 4: picture('4'), 5: picture('5'),
  })
  assert.equal(rows.find((row) => row.id === '3').star, true)
  assert.equal(pictureNames(data).length, 4)
})

test('a missing picture leaves its file in the list, and other edits still save', async () => {
  const { db, data } = storage()
  const view = await library(db)
  await view.records.save([{ id: 'a', title: 'A', src: picture('a') }, { id: 'b', src: picture('b') }])
  data.delete(data.get('data')[0].src.pictureRecord)
  const reopened = await library(db)
  assert.equal(reopened.rows[0].src, undefined)
  await reopened.records.save(reopened.rows.map((row) => ({ ...row, star: true })))
  assert.deepEqual((await library(db)).rows, [
    { id: 'a', title: 'A', src: undefined, star: true }, { id: 'b', src: picture('b'), star: true },
  ])
})
