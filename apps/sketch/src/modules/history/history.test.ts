import { expect, it } from 'vitest'
import type { Result } from '../../core/state.ts'
import { fileName, keep } from './history.ts'

const result = (image: string, prompt = 'A vase & a "poppy"!') => ({ image, prompt, seed: 9 }) as Result

it('names downloads from the prompt and image type', () => {
  expect(fileName(result('data:image/jpeg;base64,A'))).toBe('openkrea-a-vase-a-poppy-9.jpg')
  expect(fileName(result('data:image/webp;base64,A', 'vase'))).toBe('openkrea-vase-9.webp')
  expect(fileName(result('data:image/png;base64,A', '../..'))).toBe('openkrea-sketch-9.png')
})

it('keeps each image once, newest first, up to the limit', () => {
  const one = keep([], result('a'))
  expect(keep(one, result('a'))).toBe(one)
  expect(keep(keep(one, result('b'), 2), result('c'), 2).map((r) => r.image)).toEqual(['c', 'b'])
})
