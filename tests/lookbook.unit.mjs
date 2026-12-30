import assert from 'node:assert/strict'
import test from 'node:test'
import { unzlibSync } from 'fflate'
import { grids, pageSize, pictureCrop, planPages, textColor, wrap } from '../src/tools/lookbook-model.js'
import { canWrite, pdfWriter, textWidth } from '../src/tools/pdf-writer.js'

const settings = (changes) => ({
  paper: 'a4', direction: 'portrait', perPage: 4, fit: 'whole', margin: 'medium', background: '#ffffff',
  cover: false, title: '', subtitle: '', captions: true, numbers: true, ...changes,
})
const pictures = (count, changes) =>
  Array.from({ length: count }, (_, i) => ({ width: 1600, height: 900, caption: 'Picture ' + (i + 1), ...changes }))
const join = (parts) => Buffer.concat(parts.map((part) => Buffer.from(part)))
const streams = (file) => [...file.toString('latin1').matchAll(/\/Length (\d+) >>\nstream\n/g)].map((match) => {
  const from = match.index + match[0].length
  assert.equal(file.toString('latin1', from + +match[1], from + +match[1] + 10), '\nendstream')
  return file.subarray(from, from + +match[1])
})

test('the file index points at every object and streams have their real length', () => {
  const pdf = pdfWriter({ title: 'Été 東京', date: new Date(Date.UTC(2026, 0, 2, 3, 4, 5)) })
  const photo = pdf.jpeg(new Uint8Array([255, 216, 10, 13, 255, 217]), 4, 2)
  const word = pdf.pixels(new Uint8Array(12).fill(200), 2, 2)
  pdf.page({ width: 200, height: 100, background: '#ff0000', items: [
    { image: photo, x: 10, y: 20, width: 40, height: 20 },
    { image: word, x: 0, y: 0, width: 5, height: 5 },
    { text: 'A (b) \\ é €', x: 10, baseline: 60, size: 12, color: '#000000', bold: true },
  ] })
  pdf.page({ width: 200, height: 100, background: '#ffffff', items: [] })
  const file = join(pdf.finish()), text = file.toString('latin1')
  const table = +text.match(/startxref\n(\d+)\n%%EOF\n$/)[1]
  const rows = text.slice(table).match(/^\d{10} \d{5} [nf] $/gm)
  assert.equal(rows.length, +text.match(/\/Size (\d+)/)[1])
  rows.slice(1).forEach((row, i) => assert(text.startsWith(i + 1 + ' 0 obj\n', parseInt(row, 10))))
  assert.match(text, /\/Count 2/)
  assert.match(text, /\/CreationDate \(D:20260102030405Z\)/)
  assert(text.includes('/Title <feff00c9007400e9002067714eac>'))
  const [jpeg, pixels, content] = streams(file)
  assert.deepEqual([...jpeg], [255, 216, 10, 13, 255, 217])
  assert.deepEqual([...unzlibSync(pixels)], Array(12).fill(200))
  const drawing = Buffer.from(unzlibSync(content)).toString()
  assert.match(drawing, /^1 0 0 rg\n0 0 200 100 re f/)
  // PDF pages count from the bottom.
  assert(drawing.includes(`q 40 0 0 20 10 60 cm /I${photo} Do Q`))
  assert(drawing.includes('/F2 12 Tf 10 40 Td <4120286229205c20e92080> Tj'))
})

test('text that Helvetica cannot show is recognized', () => {
  for (const text of ['', 'Plain', 'Crème brûlée – “x” €5 … ©']) assert(canWrite(text), text)
  for (const text of ['東京', 'Привет', 'ok 🙂', 'tab\t', 'Łódź', '\u0085']) assert(!canWrite(text), text)
  assert.equal(textWidth('AV', 10), 13.34)
  assert.equal(textWidth('é', 10), textWidth('e', 10))
  assert(textWidth('Bold', 10, true) > textWidth('Bold', 10))
})

test('every picture appears once, inside the page and without overlap', () => {
  for (const perPage of Object.keys(grids)) for (const paper of ['a4', 'letter', 'slides', 'square'])
    for (const direction of ['portrait', 'landscape']) for (const fit of ['whole', 'crop']) for (const margin of ['none', 'large']) {
      const options = settings({ perPage, paper, direction, fit, margin })
      const pages = planPages(pictures(23), options, textWidth)
      const name = [perPage, paper, direction, fit, margin].join(' ')
      assert.equal(pages.length, Math.ceil(23 / perPage), name)
      assert.deepEqual(pages.flatMap(({ items }) => items.flatMap(({ picture }) => picture ?? [])), [...Array(23).keys()], name)
      const { width, height } = pageSize(options)
      for (const { items } of pages) {
        const boxes = items.filter((item) => item.picture !== undefined)
        for (const [i, a] of boxes.entries()) {
          assert(a.width > 20 && a.height > 20, name)
          assert(a.x >= -0.01 && a.y >= -0.01 && a.x + a.width <= width + 0.01 && a.y + a.height <= height + 0.01, name)
          if (fit === 'whole') assert(Math.abs(a.width / a.height - 16 / 9) < 0.001, name)
          for (const b of boxes.slice(i + 1))
            assert(a.x + a.width <= b.x + 0.01 || b.x + b.width <= a.x + 0.01 || a.y + a.height <= b.y + 0.01, name)
        }
        for (const item of items.filter(({ text }) => text)) {
          assert(item.x >= 0 && item.x + textWidth(item.text, item.size, item.bold) <= width && item.baseline <= height, name)
          // No text over a picture.
          assert(!boxes.some((box) => item.baseline > box.y && item.baseline - item.size * 0.7 < box.y + box.height &&
            item.x < box.x + box.width && item.x + 5 > box.x), name)
        }
      }
    }
})

test('a cover has the title below the first picture and numbering counts it', () => {
  const pages = planPages(pictures(5), settings({ cover: true, title: 'Spring '.repeat(30), subtitle: 'Studio' }), textWidth)
  assert.equal(pages.length, 3)
  const [photo, ...text] = pages[0].items
  assert.equal(photo.picture, 0)
  assert.equal(text.length, 4)
  assert(text[2].text.endsWith('…'))
  assert(text.every((line, i) => line.baseline - line.size > photo.y + photo.height && (!i || line.baseline > text[i - 1].baseline)))
  assert(text.at(-1).baseline <= pages[0].height - 24)
  assert.equal(pages[1].items.at(-1).text, '2')
  assert.equal(planPages(pictures(1), settings({ cover: true }), textWidth)[0].items.length, 1)
  assert.deepEqual(planPages([], settings({ cover: true }), textWidth), [])
})

test('long words and captions are shortened to fit', () => {
  const measure = (text) => [...text].length
  assert.deepEqual(wrap('one two three', 7, 3, measure), ['one two', 'three'])
  assert.deepEqual(wrap('abcdefghij', 4, 3, measure), ['abcd', 'efgh', 'ij'])
  assert.deepEqual(wrap('one two three four', 7, 2, measure), ['one two', 'three…'])
  assert.deepEqual(wrap('🙂🙂🙂🙂🙂', 2, 2, measure), ['🙂🙂', '🙂…'])
})

test('stored pictures have the resolution of the page and never more than the source', () => {
  const box = { width: 144, height: 144 }
  const crop = pictureCrop({ width: 4000, height: 2000 }, box, 300)
  assert.deepEqual([crop.width, crop.height], [600, 600])
  assert.deepEqual(Object.values(crop.source).map(Math.round), [1000, 0, 2000, 2000])
  const small = pictureCrop({ width: 100, height: 100 }, box, 300)
  assert.deepEqual([small.width, small.height], [100, 100])
})

test('text stays readable on light and dark pages', () => {
  assert.deepEqual(['#ffffff', '#ffff00', '#000000', '#1030a0'].map(textColor), ['#1a1a1a', '#1a1a1a', '#ffffff', '#ffffff'])
})
