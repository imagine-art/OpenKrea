import test from 'node:test'
import assert from 'node:assert/strict'
import { applyCube, parseCube, sampleCube } from '../src/tools/cube-lut.js'

const identity = 'TITLE "Identity"\nLUT_3D_SIZE 2\n0 0 0\n0 0 1\n0 1 0\n0 1 1\n1 0 0\n1 0 1\n1 1 0\n1 1 1'

test('parses a complete cube and interpolates its identity corners', () => {
  const lut = parseCube(identity)
  assert.deepEqual(sampleCube(lut, .25, .5, .75).map((n) => +n.toFixed(5)), [.25, .5, .75])
})

test('applies LUT intensity without changing alpha', () => {
  const data = Uint8ClampedArray.from([255, 0, 0, 123])
  applyCube(data, parseCube(identity), 1)
  assert.deepEqual([...data], [255, 0, 0, 123])
})

test('rejects incomplete cube data', () => {
  assert.throws(() => parseCube('LUT_3D_SIZE 2\n0 0 0'), /complete 3D LUT/)
})
