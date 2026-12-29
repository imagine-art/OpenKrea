import { hitTest, newId, type Stroke, translate } from './board.ts'
import { board, brush, commit } from './state.ts'
import type { Tool } from './types.ts'

function strokeTool(id: string, title: string, erase: boolean): Tool {
  return {
    id,
    title,
    start(point, preview) {
      const { color, size } = brush.get()
      const stroke: Stroke = { id: newId(), kind: 'stroke', points: [point], color, size, erase }
      const { items } = board.get()
      preview([...items, stroke])
      return {
        move(next) {
          stroke.points.push(next)
          preview([...items, stroke])
        },
        end: () => commit([...items, stroke]),
      }
    },
  }
}

export const moveTool: Tool = {
  id: 'move',
  title: 'Move',
  start([startX, startY], preview) {
    const { items } = board.get()
    const picked = hitTest(items, [startX, startY])
    if (!picked) return
    let next = items
    return {
      move([x, y]) {
        next = items.map((i) => (i === picked ? translate(i, x - startX, y - startY) : i))
        preview(next)
      },
      end() {
        if (next !== items) commit(next)
      },
    }
  },
}

export const coreTools = [strokeTool('brush', 'Brush', false), strokeTool('eraser', 'Eraser', true), moveTool]
