import { HEIGHT, newId, type Item, type Picture, WIDTH } from '../../core/board.ts'

export const MAX_BYTES = 20 * 1024 * 1024
export const TYPES = ['image/png', 'image/jpeg', 'image/webp']

export function check(file: { type: string; size: number }) {
  if (!TYPES.includes(file.type)) throw new Error('Choose a PNG, JPEG or WebP image')
  if (file.size > MAX_BYTES) throw new Error('That image is over 20 MB')
}

/** Centre an image on the canvas: `cover` crops to fill it, `contain` shows all of it. */
export function fit(width: number, height: number, mode: 'cover' | 'contain') {
  const pick = mode === 'cover' ? Math.max : Math.min
  const scale = pick(WIDTH / width, HEIGHT / height)
  const w = Math.round(width * scale)
  const h = Math.round(height * scale)
  return { x: Math.round((WIDTH - w) / 2), y: Math.round((HEIGHT - h) / 2), w, h }
}

/** The photo goes underneath, so strokes already drawn stay on top. A new photo replaces the old one. */
export function place(items: Item[], src: string, box: ReturnType<typeof fit>): Item[] {
  const photo: Picture = { id: `photo-${newId()}`, kind: 'image', src, ...box }
  return [photo, ...items.filter((i) => !(i.kind === 'image' && i.id.startsWith('photo-')))]
}
