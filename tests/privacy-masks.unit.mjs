import test from 'node:test'
import assert from 'node:assert/strict'
import { activeMasks, normalizeMask } from '../src/tools/privacy-masks.js'

test('privacy masks clamp geometry and preserve bounded timing', () => {
  assert.deepEqual(normalizeMask({ x: -1, y: 2, width: 4, height: -.5, start: 4, end: 2 }), {
    x: 0, y: 1, width: 1, height: 0, mode: 'pixelate', strength: 12, start: 4, end: 4,
  })
})

test('active masks follow the inclusive timeline', () => {
  const masks = [{ start: 1, end: 2 }, { start: 3, end: 4 }]
  assert.equal(activeMasks(masks, 2).length, 1)
  assert.equal(activeMasks(masks, 2.5).length, 0)
  assert.equal(activeMasks(masks, 3)[0].start, 3)
})
