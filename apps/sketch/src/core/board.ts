// The drawing is a list of items, so shapes and pictures stay movable after they are placed.
export type Point = [number, number]
export type Stroke = { id: string; kind: 'stroke'; points: Point[]; color: string; size: number; erase?: boolean }
export type Shape = {
  id: string
  kind: 'rect' | 'ellipse' | 'line'
  /** For a line, (x, y) is the start and (x + w, y + h) the end. Boxes use w, h >= 0. */
  x: number
  y: number
  w: number
  h: number
  color: string
  size: number
  fill: boolean
}
export type Picture = { id: string; kind: 'image'; x: number; y: number; w: number; h: number; src: string }
export type Item = Stroke | Shape | Picture

export const WIDTH = 512
export const HEIGHT = 512

export const newId = () => Math.random().toString(36).slice(2, 10)

export function translate(item: Item, dx: number, dy: number): Item {
  if (item.kind === 'stroke') return { ...item, points: item.points.map(([x, y]): Point => [x + dx, y + dy]) }
  return { ...item, x: item.x + dx, y: item.y + dy }
}

function distanceToSegment([px, py]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const dx = bx - ax
  const dy = by - ay
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

/** The topmost item under a point. Eraser strokes cannot be picked. */
export function hitTest(items: Item[], point: Point, slack = 6): Item | undefined {
  for (let i = items.length - 1; i >= 0; i--) {
    const item = items[i]
    if (item.kind === 'stroke') {
      if (item.erase) continue
      const reach = item.size / 2 + slack
      const near = item.points.some((p, j) => distanceToSegment(point, item.points[j - 1] ?? p, p) <= reach)
      if (near) return item
    } else if (item.kind === 'line') {
      const end: Point = [item.x + item.w, item.y + item.h]
      if (distanceToSegment(point, [item.x, item.y], end) <= item.size / 2 + slack) return item
    } else if (
      point[0] >= item.x - slack &&
      point[0] <= item.x + item.w + slack &&
      point[1] >= item.y - slack &&
      point[1] <= item.y + item.h + slack
    ) {
      return item
    }
  }
}
