import { HEIGHT, type Item, WIDTH } from './board.ts'
import { PAPER } from './state.ts'

const cache = new Map<string, HTMLImageElement>()

export function loadImage(src: string): Promise<HTMLImageElement> {
  const hit = cache.get(src)
  if (hit?.complete && hit.naturalWidth) return Promise.resolve(hit)
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      cache.set(src, img)
      resolve(img)
    }
    img.onerror = () => reject(new Error('Could not read that image'))
    img.src = src
  })
}

export async function drawItems(ctx: CanvasRenderingContext2D, items: Item[]) {
  // Load pictures first so the drawing below is synchronous and never half painted.
  const images = new Map<string, HTMLImageElement>()
  for (const item of items) if (item.kind === 'image') images.set(item.src, await loadImage(item.src))

  ctx.fillStyle = PAPER
  ctx.fillRect(0, 0, WIDTH, HEIGHT)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const item of items) {
    if (item.kind === 'image') {
      ctx.drawImage(images.get(item.src)!, item.x, item.y, item.w, item.h)
      continue
    }
    ctx.strokeStyle = ctx.fillStyle = item.kind === 'stroke' && item.erase ? PAPER : item.color
    ctx.lineWidth = item.size
    ctx.beginPath()
    if (item.kind === 'stroke') {
      const [first, ...rest] = item.points
      ctx.moveTo(first[0], first[1])
      for (const [x, y] of rest.length ? rest : [first]) ctx.lineTo(x, y)
      ctx.stroke()
    } else if (item.kind === 'line') {
      ctx.moveTo(item.x, item.y)
      ctx.lineTo(item.x + item.w, item.y + item.h)
      ctx.stroke()
    } else {
      if (item.kind === 'rect') ctx.rect(item.x, item.y, item.w, item.h)
      else ctx.ellipse(item.x + item.w / 2, item.y + item.h / 2, item.w / 2, item.h / 2, 0, 0, Math.PI * 2)
      if (item.fill) ctx.fill()
      else ctx.stroke()
    }
  }
}

/** The drawing as a PNG data URL, the input every generator receives. */
export async function renderSketch(items: Item[]): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  await drawItems(canvas.getContext('2d')!, items)
  return canvas.toDataURL('image/png')
}
