import { expect, it } from 'vitest'
import { enlarge, type Pixels, sharpen } from './resample.ts'

const image = (width: number, height: number, value: (x: number) => number): Pixels => {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let i = 0; i < width * height; i++) data.set([value(i % width), value(i % width), value(i % width), 255], i * 4)
  return { data, width, height }
}

it('keeps flat colour flat while enlarging', () => {
  const out = enlarge(image(5, 3, () => 90), 4)
  expect([out.width, out.height]).toEqual([20, 12])
  expect(out.data.filter((_, i) => i % 4 === 0).every((v) => v === 90)).toBe(true)
  expect(out.data[3]).toBe(255)
})

it('keeps an edge in the same place and sharpening steepens it', () => {
  const edge = image(8, 2, (x) => (x < 4 ? 50 : 200))
  const big = enlarge(edge, 2)
  expect(big.data[6 * 4]).toBeLessThan(125)
  expect(big.data[9 * 4]).toBeGreaterThan(125)
  const crisp = sharpen(edge, 1)
  expect(crisp.data[3 * 4]).toBeLessThan(50)
  expect(crisp.data[4 * 4]).toBeGreaterThan(200)
  expect(sharpen(edge, 0).data).toEqual(edge.data)
})
