import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import test from 'node:test'
import { normalizePath } from 'vite'
import config from '../vite.config.js'

const plugin = config.plugins.find(({ name }) => name === 'scan-editor-types')
const line = "import { BufferWriter, Writer } from './writer';"

test('type imports of the scan editor are marked on every system', () => {
  // Vite passes ids with forward slashes, while resolve() uses backslashes on Windows.
  const id = normalizePath(resolve('vendor/supersplat/src/serialize/zip-writer.ts'))
  assert.equal(plugin.transform(line, id).code, "import { BufferWriter, type Writer } from './writer';")
})

test('files outside the scan editor stay as they are', () => {
  for (const file of ['src/main.js', 'vendor/supersplat/src-other/writer.ts'])
    assert.equal(plugin.transform(line, normalizePath(resolve(file))), undefined)
})
