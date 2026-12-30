// Offline audit of the source tree, including media used only in documentation.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { examples } from '../src/tools/gallery.js'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = (file) => readFileSync(resolve(root, file), 'utf8')
const inventory = read('docs/media-sources.md')
const records = new Map(JSON.parse(read('docs/photos.json')).map((row) => [row.path, row]))
const sha256 = (file) => createHash('sha256').update(readFileSync(join(root, file))).digest('hex')
const media =
  /\.(?:apng|avif|bmp|gif|heic|ico|jpe?g|jxl|png|svg|tiff?|webp|aac|aiff?|flac|m4a|mp3|ogg|opus|wav|avi|m4v|mkv|mov|mp4|webm|webvtt|pdf)$/i
const listed = new Set()
for (const [, target] of inventory.matchAll(/\]\(([^()]+)\)/g)) {
  if (/^https:\/\//.test(target)) continue
  const path = resolve(root, 'docs', target)
  assert.ok(existsSync(path), 'Broken media inventory link ' + target)
  if (media.test(path)) listed.add(relative(root, path))
}
const files = []
function collect(folder) {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    const name = join(folder, entry.name)
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules' && entry.name !== '.local' && !(folder === 'tests' && entry.name === 'fixtures'))
        collect(name)
    } else if (media.test(entry.name)) files.push(name)
  }
}
for (const folder of ['docs', 'public', 'src', 'tests', 'runtime']) collect(folder)
assert.deepEqual(files.sort(), [...listed].sort(), 'Update the media source list')

const sampleFiles = examples.map(({ title, src }) => {
  const file = join('public', src)
  const row = inventory
    .split('\n')
    .find((line) => line.includes('(../' + file.replaceAll('\\', '/') + ')'))
  assert.ok(
    row?.includes(title) && row.includes('(photos.json)'),
    'Match sample and source for ' + title,
  )
  const record = records.get(file.replaceAll('\\', '/'))
  assert.ok(record?.model && record.prompt && record.sha256 === sha256(file), 'Check the record for ' + file)
  return file
})
assert.deepEqual(
  sampleFiles.sort(),
  files.filter((file) => dirname(file) === join('public', 'photos')),
)
assert.deepEqual(
  read('docs/photos.sha256').trim().split(/\r?\n/),
  sampleFiles.map((file) => sha256(file) + '  ' + file.replaceAll('\\', '/')),
  'Gallery photos changed. Check their sources and refresh docs/photos.sha256.',
)
assert.equal(records.size, sampleFiles.length)

const guide = JSON.parse(
  read('docs/screens/guide-data.js').replace(/^globalThis\.screenGuide = /, ''),
)
const seen = new Set()
for (const [, route, large, small] of guide) {
  const pair = inventory.split('\n').find((line) => line.startsWith('| `' + route + '` |'))
  for (const path of [large, small]) {
    assert.ok(pair?.includes('(screens/' + path + ')'), 'Missing capture for ' + route)
    assert.ok(!seen.has(path), 'Duplicate screen guide capture ' + path)
    seen.add(path)
  }
}
const outputs = files.filter((file) => basename(file).startsWith('output.'))
for (const path of outputs) {
  const receipt = JSON.parse(read(join(dirname(path), 'receipt.json')))
  assert.equal(sha256(path), receipt.sha256, 'Run receipt mismatch for ' + path)
}
assert.ok(outputs.length >= 5)
console.log(
  files.length +
    ' media files, ' +
    sampleFiles.length +
    ' photos, ' +
    seen.size +
    ' guide captures and ' +
    outputs.length +
    ' output hashes checked.',
)
