import { expect, it } from 'vitest'
import { board, undo } from '../../core/state.ts'
import { geometry, shapeTools } from './tools.ts'

it('normalises a drag in any direction', () => {
  expect(geometry('rect', [100, 100], [40, 70])).toEqual({ x: 40, y: 70, w: 60, h: 30 })
  expect(geometry('ellipse', [100, 100], [40, 130], true)).toEqual({ x: 40, y: 100, w: 60, h: 60 })
  expect(geometry('line', [10, 10], [110, 14], true)).toEqual({ x: 10, y: 10, w: 100, h: 0 })
})

it('adds one undoable shape per drag and none per click', () => {
  const rect = shapeTools[0]
  rect.start([10, 10], () => {})!.end()
  expect(board.get().items).toHaveLength(0)
  const gesture = rect.start([10, 10], () => {})!
  gesture.move([50, 60])
  gesture.end()
  expect(board.get().items).toMatchObject([{ kind: 'rect', x: 10, y: 10, w: 40, h: 50, fill: true }])
  undo()
  expect(board.get().items).toHaveLength(0)
})
