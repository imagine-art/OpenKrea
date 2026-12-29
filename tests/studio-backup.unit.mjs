import test from 'node:test'
import assert from 'node:assert/strict'
import {
  checkFileRecords,
  decodeBackup,
  encodeBackup,
  mergeValue,
} from '../src/tools/studio-backup-format.js'

const wrap = (value) => [{ name: 'db', stores: [{ name: 's', entries: [['key', value]] }] }]
const unwrap = (backup) => backup.databases[0].stores[0].entries[0][1]
const roundTrip = async (value) => unwrap(await decodeBackup(await encodeBackup(wrap(value))))

test('a backup keeps the types that browser storage keeps', async () => {
  const value = {
    none: null,
    missing: undefined,
    numbers: [NaN, Infinity, -0, 1.5],
    date: new Date(5),
    map: new Map([[{ a: 1 }, new Set(['x'])]]),
    bytes: new Uint16Array([1, 2, 65535]),
    blob: new Blob(['clip'], { type: 'video/webm' }),
    file: new File(['note'], 'brief.txt', { type: 'text/plain', lastModified: 7 }),
  }
  const copy = await roundTrip(value)
  assert.ok('missing' in copy)
  assert.deepEqual(copy.numbers, value.numbers)
  assert.deepEqual(copy.date, value.date)
  assert.deepEqual(copy.map, value.map)
  assert.deepEqual(copy.bytes, value.bytes)
  assert.equal(copy.blob.type, 'video/webm')
  assert.equal(await copy.blob.text(), 'clip')
  assert.equal(copy.file.name, 'brief.txt')
  assert.equal(copy.file.lastModified, 7)
})

test('a picture shared by every undo step is written once and stays shared', async () => {
  const image = { src: 'data:image/png;base64,' + 'A'.repeat(200000) }
  const states = Array.from({ length: 50 }, () => ({ image }))
  const file = await encodeBackup(wrap({ states }))
  assert.ok(file.size < 220000, String(file.size))
  const copy = unwrap(await decodeBackup(file))
  assert.equal(copy.states[0].image, copy.states[49].image)
  assert.equal(copy.states[0].image.src, image.src)
})

test('a changed, shortened or foreign file is refused', async () => {
  const file = await encodeBackup(wrap({ blob: new Blob(['original bytes']) }))
  const bytes = new Uint8Array(await file.arrayBuffer())
  const flipped = (at) => {
    const copy = bytes.slice()
    copy[at] ^= 1
    return new Blob([copy])
  }
  for (const bad of [
    flipped(bytes.length - 1),
    flipped(60),
    file.slice(0, file.size - 1),
    new Blob([file, 'extra']),
    new Blob(['{"format":"openkrea-1"}']),
  ])
    await assert.rejects(decodeBackup(bad), /not a complete OpenKrea backup/)
})

test('a __proto__ key in a backup cannot change object prototypes', async () => {
  const copy = await roundTrip(JSON.parse('{"__proto__":{"polluted":true}}'))
  assert.equal(copy.polluted, undefined)
  assert.equal(Object.getPrototypeOf(copy), Object.prototype)
  assert.equal({}.polluted, undefined)
})

test('a record type the backup cannot hold stops it instead of being dropped', async () => {
  await assert.rejects(encodeBackup(wrap(/pattern/)), /cannot hold a RegExp/)
})

test('restoring adds missing records and keeps what is already here', () => {
  const here = [{ id: 'a', title: 'edited here' }]
  const saved = [{ id: 'a', title: 'older' }, { id: 'b' }]
  assert.deepEqual(mergeValue(here, saved), { value: [here[0], saved[1]], added: 1 })
  assert.deepEqual(mergeValue(['Looks'], ['Looks', 'Spring']), {
    value: ['Looks', 'Spring'],
    added: 1,
  })
  assert.deepEqual(mergeValue({ draft: 'mine' }, { draft: 'theirs' }), { added: 0 })
  assert.deepEqual(mergeValue(undefined, saved), { value: saved, added: 2 })
})

test('file records that could break out of markup are refused', () => {
  checkFileRecords([{ id: 'a-1', src: 'data:image/png;base64,AA==' }, { id: 'b', blobKey: 'x' }])
  for (const rows of [
    [{ id: '"><img src=x onerror=alert(1)>' }],
    [{ id: 'a', src: 'x" onerror="alert(1)' }],
    { id: 'a' },
  ])
    assert.throws(() => checkFileRecords(rows), /did not write/)
})
