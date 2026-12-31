import assert from 'node:assert/strict'
import test from 'node:test'
import { extractBrand } from '../src/tools/brand-parse.js'

const colors = (css) => extractBrand('<style>' + css + '</style>').colors

test('ids in style rules are not mistaken for brand colors', () => {
  assert.deepEqual(colors('#add{color:#123456} #face,.menu #bad a:hover{margin:0}'), ['#123456'])
  assert.deepEqual(colors('@media (width > 9px){#fed{background:#abc}}'), ['#aabbcc'])
})

test('colors in values are still found', () => {
  assert.deepEqual(colors(':root{--brand:#f60;--ink:rgb(1, 2, 3)}a{color:#00ff00}').toSorted(),
    ['#00ff00', '#010203', '#ff6600'])
  assert.deepEqual(extractBrand('<p style="color:#123">x</p>').colors, ['#112233'])
})
