import { beforeEach, describe, expect, it } from 'vitest'
import { hitTest, type Item, translate } from './board.ts'
import { paint } from './filter.ts'
import { singleFlight } from './generate.ts'
import { board, commit, redo, undo } from './state.ts'
import { coreTools } from './tools.ts'

const line: Item = { id: 'a', kind: 'stroke', points: [[10, 10], [100, 10]], color: '#000', size: 4 }
const box: Item = { id: 'b', kind: 'rect', x: 200, y: 200, w: 50, h: 50, color: '#000', size: 2, fill: true }

describe('board', () => {
  beforeEach(() => board.set({ items: [], past: [], future: [] }))

  it('picks the item under the pointer', () => {
    expect(hitTest([line, box], [50, 12])?.id).toBe('a')
    expect(hitTest([line, box], [225, 225])?.id).toBe('b')
    expect(hitTest([line, box], [150, 150])).toBeUndefined()
    expect(hitTest([{ ...line, erase: true } as Item], [50, 10])).toBeUndefined()
  })
  it('moves strokes and boxes', () => {
    expect(translate(box, 5, -5)).toMatchObject({ x: 205, y: 195 })
    expect(translate(line, 1, 2)).toMatchObject({ points: [[11, 12], [101, 12]] })
  })
  it('undoes and redoes', () => {
    commit([line])
    commit([line, box])
    undo()
    expect(board.get().items).toEqual([line])
    redo()
    expect(board.get().items).toEqual([line, box])
  })
  it('drags an item with the move tool as one undo step', () => {
    commit([box])
    const gesture = coreTools.find((t) => t.id === 'move')!.start([220, 220], () => {})!
    gesture.move([230, 220])
    gesture.move([320, 220])
    gesture.end()
    expect(board.get().items[0]).toMatchObject({ x: 300 })
    undo()
    expect(board.get().items[0]).toMatchObject({ x: 200 })
  })
})

it('collapses calls made while a preview is running', async () => {
  let runs = 0
  let release = () => {}
  const run = singleFlight(() => {
    runs++
    return new Promise<void>((resolve) => (release = resolve))
  })
  const done = run()
  run()
  run()
  release()
  await new Promise((r) => setTimeout(r))
  release()
  await done
  expect(runs).toBe(2)
})

it('gives the same grain for the same seed', () => {
  const a = new Uint8ClampedArray(400).fill(128)
  const b = a.slice()
  paint(a, 0.8, 7)
  paint(b, 0.8, 7)
  expect(a).toEqual(b)
})

it('leaves no see-through pixels where the blur reaches the edge', () => {
  const pixels = new Uint8ClampedArray([200, 200, 200, 143, 200, 200, 200, 255])
  paint(pixels, 0.5, 1)
  expect([pixels[3], pixels[7]]).toEqual([255, 255])
})
