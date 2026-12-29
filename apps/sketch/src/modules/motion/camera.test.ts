import { expect, it } from 'vitest'
import { extension, frame, type Move, MOVES } from './camera.ts'

it('never looks outside the picture', () => {
  for (const move of Object.keys(MOVES) as Move[])
    for (const t of [-1, 0, 0.3, 0.7, 1, 2]) {
      const f = frame(move, t)
      expect(Math.min(f.x, f.y)).toBeGreaterThanOrEqual(-1e-9)
      expect(Math.max(f.x, f.y) + f.size).toBeLessThanOrEqual(1 + 1e-9)
    }
})

it('moves the way its name says', () => {
  expect(frame('push-in', 1).size).toBeLessThan(frame('push-in', 0).size)
  expect(frame('pan-right', 1).x).toBeGreaterThan(frame('pan-right', 0).x)
  expect(frame('rise', 1).y).toBeLessThan(frame('rise', 0).y)
  expect(extension('video/webm;codecs=vp9')).toBe('webm')
})
