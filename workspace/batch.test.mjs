import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { batch, loadApp } from './batch.mjs'

const example = (name) => fileURLToPath(new URL('../examples/' + name + '.json', import.meta.url))
const solid = (color, width = 60, height = 40) => {
  const canvas = createCanvas(width, height)
  const painter = canvas.getContext('2d')
  painter.fillStyle = color
  painter.fillRect(0, 0, width, height)
  return canvas.toBuffer('image/png')
}
const pixel = async (path) => {
  const image = await loadImage(await readFile(path))
  const canvas = createCanvas(image.width, image.height)
  canvas.getContext('2d').drawImage(image, 0, 0)
  return [image.width, image.height, ...canvas.getContext('2d').getImageData(10, 10, 1, 1).data]
}
async function folder(t) {
  const path = await mkdtemp(join(tmpdir(), 'openkrea-batch-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  return path
}
const workflow = async (path, entries) => {
  await writeFile(path, JSON.stringify({ format: 'openkrea-app/1', name: 'Test', entries }))
  return path
}
const invert = [
  { id: 1, type: 'input', x: 0, y: 0, parents: [] },
  { id: 2, type: 'invert', x: 1, y: 0, parents: [[1]] },
  { id: 3, type: 'output', x: 2, y: 0, parents: [[2]] },
]

test('runs every picture in a folder, skips a bad one and never overwrites', async (t) => {
  const root = await folder(t)
  const app = await workflow(join(root, 'app.json'), invert)
  await writeFile(join(root, 'red.png'), solid('red'))
  await writeFile(join(root, 'broken.jpg'), 'not a picture')
  const out = join(root, 'out')
  const first = await batch({ app, paths: [root], out, log() {} })
  assert.equal(first.done, 1)
  assert.deepEqual(first.failed.map((f) => f.reason), ['Not a PNG, JPEG or WebP picture.'])
  assert.deepEqual(await pixel(join(out, 'red.png')), [1024, 1024, 0, 255, 255, 255])

  await writeFile(join(out, 'red.png'), 'mine')
  const second = await batch({ app, paths: [join(root, 'red.png')], out, log() {} })
  assert.equal(second.done, 0)
  assert.match(second.failed[0].reason, /already exists/)
  assert.equal(await readFile(join(out, 'red.png'), 'utf8'), 'mine')
})

test('the shipped postcard app takes new settings and writes one file per output', async (t) => {
  const root = await folder(t)
  await writeFile(join(root, 'lake.png'), solid('#27c'))
  const out = join(root, 'out')
  await batch({
    app: example('lake-postcard'),
    paths: [join(root, 'lake.png')],
    out,
    set: ['2.value=Original', '3.value=HELLO', '4.value=Top'],
    log() {},
  })
  assert.deepEqual((await readdir(out)).sort(), ['lake-5.png', 'lake-6.png'])
  assert.deepEqual(await pixel(join(out, 'lake-5.png')), [1024, 1024, 34, 119, 204, 255])
  // The caption band now covers the top.
  assert.ok((await pixel(join(out, 'lake-6.png')))[4] < 100)
})

test('asks which input takes the pictures, and keeps the sample on the other', async (t) => {
  const root = await folder(t)
  await writeFile(join(root, 'a.png'), solid('green'))
  const run = (extra) =>
    batch({
      app: example('double-exposure'),
      paths: [join(root, 'a.png')],
      out: join(root, 'out'),
      log() {},
      ...extra,
    })
  await assert.rejects(run(), /--input 1 or 2/)
  assert.equal((await run({ input: '1' })).done, 1)
})

test('refuses unknown settings, values out of range and steps that need a model', async (t) => {
  const root = await folder(t)
  await assert.rejects(loadApp(example('lake-postcard'), ['9.value=x']), /Unknown setting/)
  await assert.rejects(loadApp(example('lake-postcard'), ['2.mix=500']), /Filter strength/)
  const app = await workflow(join(root, 'model.json'), [
    { id: 1, type: 'generate', x: 0, y: 0, parents: [], value: 'a lake', seed: 1 },
    { id: 2, type: 'output', x: 1, y: 0, parents: [[1]] },
  ])
  await assert.rejects(loadApp(app), /needs a model or the browser/)
})
