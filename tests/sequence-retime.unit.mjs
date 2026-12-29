import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fitDuration } from '../src/tools/sequence-retime.js'

test('fits proportional timing without changing original durations', () => {
  const input = [2, 4, 6]
  assert.deepEqual(fitDuration(input, 18), [3, 6, 9])
  assert.deepEqual(fitDuration(input, 6), [1, 2, 3])
  assert.deepEqual(input, [2, 4, 6])
  assert.deepEqual(fitDuration(input, 12), input)
})
test('redistributes seconds at limits and breaks ties by timeline order', () => {
  assert.deepEqual(fitDuration([10, 1, 1], 18), [10, 4, 4])
  assert.deepEqual(fitDuration([1, 3, 9], 3), [1, 1, 1])
  assert.deepEqual(fitDuration([2, 2, 2], 7), [3, 2, 2])
  assert.deepEqual(fitDuration([1, 3, 9], 30), [10, 10, 10])
})
test('every legal duration allocates an exact integer total', () => {
  for (let n = 1; n <= 16; n++) {
    const shots = Array.from({ length: n }, (_, i) => i % 10 + 1)
    for (let t = n; t <= Math.min(n * 10, 90); t++) {
      const fitted = fitDuration(shots, t)
      assert.equal(fitted.reduce((a, b) => a + b), t)
      assert.ok(fitted.every(s => Number.isInteger(s) && s >= 1 && s <= 10))
    }
  }
})
test('rejects invalid targets and stored shot durations', () => {
  for (const t of [0, 1, 21, 2.5, NaN]) assert.throws(() => fitDuration([1, 2], t), RangeError)
  assert.throws(() => fitDuration(Array(16).fill(5), 91), RangeError)
  assert.throws(() => fitDuration([0, 2], 5), RangeError)
})
