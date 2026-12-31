import assert from 'node:assert/strict'
import test from 'node:test'
import { readHtml } from '../src/tools/brand-source.js'

const page = (bytes, type = 'text/html') => new Blob([bytes], { type })
const latin = (text) => Buffer.from(text, 'latin1')

test('imported pages keep their accents and scripts', async () => {
  const title = '<title>Café Zoë</title>'
  assert.equal(await readHtml(page(title)), title)
  assert.equal(await readHtml(page(latin(title), 'text/html; charset=ISO-8859-1')), title)
  const declared = '<meta charset="windows-1252">' + title
  assert.equal(await readHtml(page(latin(declared))), declared)
  const older = '<META http-equiv=Content-Type content="text/html; charset=shift_jis"><title>'
  const japanese = new Blob([older, new Uint8Array([0x83, 0x4a, 0x83, 0x74, 0x83, 0x46])])
  assert.equal(await readHtml(japanese), older + 'カフェ')
  assert.equal(await readHtml(page(Buffer.from('\ufeff' + title, 'utf16le'))), title)
})

test('a byte order mark comes first, then the server, then the page', async () => {
  const text = '<meta charset="windows-1252">é'
  assert.equal(await readHtml(page('\ufeff' + text)), text)
  assert.equal(await readHtml(page(text, 'text/html;charset=utf-8')), text)
})

test('unknown, commented and impossible declarations fall back to UTF-8', async () => {
  for (const text of ['<meta charset="made-up">é', '<!-- <meta charset="windows-1252"> -->é', '<meta charset="utf-16">é'])
    assert.equal(await readHtml(page(text)), text)
  assert.equal(await readHtml(page('é', 'text/html;charset=made-up')), 'é')
})
