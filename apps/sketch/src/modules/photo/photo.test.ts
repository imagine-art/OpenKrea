import { describe, expect, it } from 'vitest'
import type { Item } from '../../core/board.ts'
import { check, fit, place } from './photo.ts'

describe('photo', () => {
  it('fits wide pictures both ways', () => {
    expect(fit(1024, 512, 'contain')).toEqual({ x: 0, y: 128, w: 512, h: 256 })
    expect(fit(1024, 512, 'cover')).toEqual({ x: -256, y: 0, w: 1024, h: 512 })
  })
  it('goes under the drawing and replaces the previous photo', () => {
    const stroke: Item = { id: 's', kind: 'stroke', points: [[0, 0]], color: '#000', size: 1 }
    const once = place([stroke], 'data:a', fit(10, 10, 'cover'))
    const twice = place(once, 'data:b', fit(10, 10, 'cover'))
    expect(twice).toHaveLength(2)
    expect(twice[0]).toMatchObject({ src: 'data:b' })
    expect(twice[1]).toBe(stroke)
  })
  it('rejects other files and huge ones', () => {
    expect(() => check({ type: 'image/svg+xml', size: 10 })).toThrow()
    expect(() => check({ type: 'image/png', size: 30e6 })).toThrow('20 MB')
  })
})
