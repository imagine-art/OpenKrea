import test from 'node:test'
import assert from 'node:assert/strict'
import { detectSilence, keepRanges, mapTime } from '../src/tools/silence-removal.js'

test('detects only quiet runs longer than the configured minimum', () => {
  const samples = Float32Array.from([0, 0, 0, .5, .5, 0, 0, 0, 0])
  assert.deepEqual(detectSilence(samples, 4, { thresholdDb: -20, minDuration: .5 }), [
    { start: 0, end: .75 },
    { start: 1.25, end: 2.25 },
  ])
})

test('keeps room tone padding and maps source time into compact output time', () => {
  const kept = keepRanges(10, [{ start: 2, end: 5 }], { padding: .5 })
  assert.deepEqual(kept, [{ start: 0, end: 2.5 }, { start: 4.5, end: 10 }])
  assert.equal(mapTime(6, kept), 4)
})
