import { describe, expect, it } from 'vitest'
import { parse, type Project, serialize } from './project.ts'

const project: Project = {
  prompt: 'vase',
  strength: 0.4,
  seed: 3,
  items: [
    { id: 'a', kind: 'stroke', points: [[1, 2], [3, 4]], color: '#112233', size: 8, erase: false },
    { id: 'b', kind: 'line', x: 10, y: 10, w: -5, h: 0, color: '#000000', size: 2, fill: false },
    { id: 'c', kind: 'image', src: 'data:image/png;base64,AAAA', x: 0, y: 0, w: 512, h: 512 },
  ],
}

describe('project file', () => {
  it('round trips', () => expect(parse(serialize(project))).toEqual(project))
  it('refuses remote pictures, odd colors and other files', () => {
    const withItem = (patch: object) => serialize({ ...project, items: [{ ...project.items[2], ...patch } as never] })
    expect(() => parse(withItem({ src: 'https://example.com/track.png' }))).toThrow('damaged')
    expect(() => parse(withItem({ x: null }))).toThrow()
    expect(() => parse(serialize(project).replace('#112233', 'red'))).toThrow()
    expect(() => parse('{}')).toThrow()
    expect(() => parse('not json')).toThrow()
  })
})
