import { loadImage } from './render.ts'
import type { Generator } from './types.ts'

/** Softens and posterizes pixels in place, with repeatable grain from the seed. */
export function paint(data: Uint8ClampedArray, strength: number, seed: number) {
  const levels = Math.max(3, Math.round(16 - strength * 12))
  const step = 255 / (levels - 1)
  let random = seed | 0 || 1
  for (let i = 0; i < data.length; i += 4) {
    random ^= random << 13
    random ^= random >>> 17
    random ^= random << 5
    const grain = ((random >>> 0) / 2 ** 32 - 0.5) * 60 * strength
    for (let c = 0; c < 3; c++) data[i + c] = Math.round((data[i + c] + grain) / step) * step
    // Blurring fades the outer pixels into the empty canvas. The paper has no see-through parts.
    data[i + 3] = 255
  }
}

export const filterGenerator: Generator = {
  id: 'filter',
  title: 'Paint filter (offline, not an AI model)',
  note: 'A canvas filter so you can try the app without a model. It ignores the prompt.',
  async generate({ sketch, strength, seed }) {
    const img = await loadImage(sketch)
    const canvas = document.createElement('canvas')
    canvas.width = img.width
    canvas.height = img.height
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.filter = `blur(${strength * 3}px) saturate(1.3)`
    ctx.drawImage(img, 0, 0)
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
    paint(pixels.data, strength, seed)
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL('image/png')
  },
}
