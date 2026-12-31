// The saved drawing format. Files come from anywhere, so every field is checked on the way in.
import type { Item } from '../../core/board.ts'
import { safeSeed } from '../../core/state.ts'

export type Project = { items: Item[]; prompt: string; strength: number; seed: number }

export const serialize = (p: Project) => JSON.stringify({ app: 'openkrea', version: 1, ...p })

const num = (v: unknown, low = -10_000, high = 10_000): number => {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < low || v > high) throw new Error('bad number')
  return v
}
const color = (v: unknown): string => {
  if (typeof v !== 'string' || !/^#[0-9a-f]{6}$/i.test(v)) throw new Error('bad color')
  return v
}

function item(raw: any): Item {
  const id = String(raw.id).slice(0, 40)
  if (raw.kind === 'stroke') {
    if (!Array.isArray(raw.points) || !raw.points.length) throw new Error('bad stroke')
    return {
      id,
      kind: 'stroke',
      points: raw.points.map((p: unknown[]) => [num(p[0]), num(p[1])]),
      color: color(raw.color),
      size: num(raw.size, 1, 200),
      erase: raw.erase === true,
    }
  }
  const box = { x: num(raw.x), y: num(raw.y), w: num(raw.w), h: num(raw.h) }
  if (raw.kind === 'image') {
    // Embedded pictures only, so opening a file never contacts another server.
    if (typeof raw.src !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(raw.src))
      throw new Error('bad picture')
    return { id, kind: 'image', src: raw.src, ...box }
  }
  if (raw.kind !== 'rect' && raw.kind !== 'ellipse' && raw.kind !== 'line') throw new Error('unknown item')
  if (raw.kind !== 'line' && (box.w < 0 || box.h < 0)) throw new Error('bad box')
  return { id, kind: raw.kind, ...box, color: color(raw.color), size: num(raw.size, 1, 200), fill: raw.fill === true }
}

export function parse(text: string): Project {
  try {
    const data = JSON.parse(text)
    if (data.app !== 'openkrea' || data.version !== 1 || !Array.isArray(data.items) || data.items.length > 5000)
      throw new Error('wrong format')
    return {
      items: data.items.map(item),
      prompt: String(data.prompt ?? '').slice(0, 4000),
      strength: num(data.strength, 0, 1),
      // Earlier versions could save any number here. Keep the drawing and correct the seed.
      seed: safeSeed(num(data.seed, -Infinity, Infinity)),
    }
  } catch {
    throw new Error('That is not an OpenKrea drawing file, or it is damaged')
  }
}
