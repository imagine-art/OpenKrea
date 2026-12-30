import test from 'node:test'
import assert from 'node:assert/strict'
import { spriteLayout, spriteManifest } from '../src/tools/sprite-sheet.js'

test('sprite layout calculates a bounded grid with padding', () => {
  assert.deepEqual(spriteLayout(5, 100, 50, { columns: 3, padding: 2 }), {
    columns: 3, rows: 2, width: 308, height: 106,
  })
})

test('sprite manifest uses stable frame coordinates and durations', () => {
  const layout = { ...spriteLayout(3, 16, 16, { columns: 2, padding: 1 }), frameWidth: 16, frameHeight: 16, padding: 1 }
  const manifest = spriteManifest(3, 1, 3, layout)
  assert.deepEqual(manifest.frames[2], {
    filename: 'frame-0002.png', frame: 2, x: 1, y: 18, w: 16, h: 16, duration: 1 / 3,
  })
})
