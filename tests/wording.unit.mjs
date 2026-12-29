import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { readdir, readFile } from 'node:fs/promises'
import test from 'node:test'
import { parseFragment } from 'parse5'
import { builtinTools } from '../src/tools/index.js'
import { toolStarts } from '../src/tools/tool-start.js'
import { concepts } from '../src/tools/discover.js'
import '../docs/screens/guide-data.js'

const text = path => readFile(new URL('../' + path, import.meta.url), 'utf8')
const normalize = value => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

test('every tool has a short introduction and a concrete starting point', () => {
  assert.deepEqual(Object.keys(toolStarts).sort(), [...Object.keys(builtinTools).filter(id => id !== 'home'), 'app'].sort())
  for (const [id, [line, example, selector]] of Object.entries(toolStarts)) {
    assert.ok(line.length < 48 && line.endsWith('.'), id)
    assert.ok(example.length > 24 && selector, id)
  }
})

test('every offline guide item has its current name and a pair of distinct local pictures', async () => {
  const rows = globalThis.screenGuide
  const screens = await text('docs/media-sources.md')
  const inventory = [...screens.matchAll(/^\| `(#[^`]*)` \|/gm)].map(m => m[1])
  assert.deepEqual(rows.map(row => row[1]), inventory)
  const seen = new Set()
  for (const [studio, route, large, small, title] of rows) {
    const [id, query] = route.slice(1).split('?')
    const name = id ? builtinTools[id].label : 'Model setup'
    assert.equal(studio, 'OpenKrea')
    if (query) assert.ok(title.startsWith(name + ' · ') && title.length > name.length + 3, route)
    else assert.equal(title, name, route)
    for (const [src, width] of [[large, 1440], [small, 390]]) {
      assert.match(src, /^preview\/[a-z0-9-]+\.jpg$/)
      assert.ok(src.endsWith('-' + width + '.jpg') && !seen.has(src), src)
      seen.add(src)
      const image = await readFile(new URL('../docs/screens/' + src, import.meta.url))
      assert.equal(image.readUInt16BE(0), 0xffd8, src)
      assert.equal(image.readUInt16BE(image.length - 2), 0xffd9, src)
    }
  }
})

test('headings, prompts, templates and controls avoid distinctive retained public wording', async () => {
  // Only compare retained public labels. Ignore common short actions and route lists.
  // Preserve the normalized label set without publishing the retired site inventory.
  const publicLabels = new Set((await text('tests/wording.sha256')).trim().split('\n'))
  const digest = value => createHash('sha256').update(value).digest('hex')
  assert.ok(publicLabels.size >= 30)
  const local = [
    ...Object.values(builtinTools).map(tool => tool.label),
    ...Object.values(toolStarts).flatMap(([line, example]) => [line, example]),
    ...concepts.flatMap(([title, , draft]) => [title, draft]),
  ]
  function collect(node) {
    for (const attr of node.attrs || []) {
      if (['aria-label', 'title', 'placeholder'].includes(attr.name)) local.push(attr.value)
    }
    if (/^(?:h[1-6]|button|option|summary|a|label)$/.test(node.tagName)) {
      local.push(node.childNodes.map(child => child.value || '').join(''))
    }
    for (const child of node.childNodes || []) collect(child)
  }
  collect(parseFragment(await text('index.html')))
  const files = await readdir(new URL('../src/', import.meta.url), { recursive: true })
  for (const file of files.filter(file => file.endsWith('.js'))) {
    const source = await text('src/' + file)
    for (const match of source.matchAll(/(['"`])([a-zA-Z0-9][a-zA-Z0-9 +,.!?→-]{10,200})\1/g)) local.push(match[2])
    // Read static markup from the tools without evaluating template expressions.
    for (const match of source.matchAll(/(?:'|`)(<[^'`]+>)(?:'|`)/g)) collect(parseFragment(match[1]))
  }
  const overlaps = new Set(local.map(normalize).filter(label => publicLabels.has(digest(label))))
  assert.deepEqual([...overlaps], [])
})
