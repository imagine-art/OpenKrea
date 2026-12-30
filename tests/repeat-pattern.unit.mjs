import test from 'node:test'
import assert from 'node:assert/strict'
import { patternLayout, repeatPositions } from '../src/tools/repeat-pattern.js'

test('pattern layouts normalize mode and scale the tile', () => {
  assert.deepEqual(patternLayout(100, 50, { mode: 'half-drop', scale: .5, gap: 4 }), {
    mode: 'half-drop', width: 54, height: 29, columns: 2,
  })
})

test('repeat positions cover a viewport and offset alternating rows', () => {
  const points = repeatPositions(patternLayout(10, 10, { mode: 'brick' }), 20, 20)
  assert.ok(points.some((point) => point.x === -5 && point.y === 10))
  assert.ok(points.length >= 9)
})
