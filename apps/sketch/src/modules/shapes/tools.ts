import { newId, type Point, type Shape } from '../../core/board.ts'
import { board, brush, commit } from '../../core/state.ts'
import { createStore } from '../../core/store.ts'
import type { Tool } from '../../core/types.ts'

export const options = createStore({ fill: true })

/** The shape a drag from `a` to `b` makes. `even` gives squares, circles and 45 degree lines. */
export function geometry(kind: Shape['kind'], a: Point, b: Point, even = false) {
  let w = b[0] - a[0]
  let h = b[1] - a[1]
  if (kind === 'line') {
    if (even) {
      const angle = Math.round(Math.atan2(h, w) / (Math.PI / 4)) * (Math.PI / 4)
      const length = Math.hypot(w, h)
      w = Math.round(Math.cos(angle) * length)
      h = Math.round(Math.sin(angle) * length)
    }
    return { x: a[0], y: a[1], w, h }
  }
  if (even) {
    const side = Math.max(Math.abs(w), Math.abs(h))
    w = side * (Math.sign(w) || 1)
    h = side * (Math.sign(h) || 1)
  }
  return { x: Math.min(a[0], a[0] + w), y: Math.min(a[1], a[1] + h), w: Math.abs(w), h: Math.abs(h) }
}

let shiftHeld = false
if (typeof window !== 'undefined') {
  const track = (e: KeyboardEvent | PointerEvent) => (shiftHeld = e.shiftKey)
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointermove'] as const)
    window.addEventListener(type, track, true)
}

function shapeTool(kind: Shape['kind'], title: string): Tool {
  return {
    id: `shape-${kind}`,
    title,
    start(from, preview) {
      const { color, size } = brush.get()
      const { items } = board.get()
      const base = { id: newId(), kind, color, size, fill: kind !== 'line' && options.get().fill }
      let shape: Shape | undefined
      return {
        move(to) {
          shape = { ...base, ...geometry(kind, from, to, shiftHeld) }
          preview([...items, shape])
        },
        end() {
          // A click without a drag would leave an invisible item behind.
          if (shape && Math.hypot(shape.w, shape.h) > 3) commit([...items, shape])
        },
      }
    },
  }
}

export const shapeTools = [shapeTool('rect', 'Rectangle'), shapeTool('ellipse', 'Ellipse'), shapeTool('line', 'Line')]
