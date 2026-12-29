import { drawFiltered } from './canvas-filter.js'
import MagicWand from 'magic-wand-tool'
import { surface, cover } from './references.js'

// Pick the most common edge color using corner and near-corner samples.
// Only flood regions connected to a matching edge. An enclosed patch of the
// same color (for instance a white logo on a dark product) is preserved.
export function edgeMask(source, tolerance = 42) {
  const { width, height } = source
  const pixels = source.getContext('2d').getImageData(0, 0, width, height)
  const image = { width, height, data: pixels.data, bytes: 4 }
  const close = (a, b) =>
    [0, 1, 2].every((i) => Math.abs(image.data[a + i] - image.data[b + i]) <= tolerance)
  const points = []
  for (const u of [0, 0.14, 0.86, 1]) {
    const x = Math.round(u * (width - 1)),
      y = Math.round(u * (height - 1))
    for (const [a, b] of [
      [x, 0],
      [x, height - 1],
      [0, y],
      [width - 1, y],
    ]) {
      const i = b * width + a
      if (!points.includes(i)) points.push(i)
    }
  }
  let matches = []
  for (const n of points) {
    if (image.data[n * 4 + 3] === 0) continue
    const group = points.filter((i) => image.data[i * 4 + 3] && close(i * 4, n * 4))
    if (group.length > matches.length) matches = [n, ...group.filter((k) => k !== n)]
  }
  const mask = surface(width, height)
  if (matches.length < 2) return mask
  const result = new Uint8Array(width * height)
  let count = 0
  for (const at of matches) {
    if (result[at]) continue
    const region = MagicWand.floodFill(image, at % width, Math.floor(at / width), tolerance, result)
    if (!region) continue
    const { minX, minY, maxX, maxY } = region.bounds
    for (let y = minY; y <= maxY; y++)
      for (let x = minX; x <= maxX; x++) {
        const i = y * width + x
        if (region.data[i] && !result[i]) {
          result[i] = 1
          count++
        }
      }
  }
  // A flat image can be all one color. Never erase the entire image on load.
  if (count >= result.length * 0.995) return mask
  const ctx = mask.getContext('2d'),
    bitmap = ctx.createImageData(width, height)
  for (let n = 0; n < result.length; n++) bitmap.data[4 * n + 3] = 255 * result[n]
  ctx.putImageData(bitmap, 0, 0)
  return mask
}
export function composeCutout(
  source,
  mask,
  { feather = 0, background } = {},
  canvas = surface(source.width, source.height),
) {
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  ctx.save()
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(source, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'
  drawFiltered(ctx, feather ? 'blur(' + feather + 'px)' : 'none', mask, 0, 0)
  ctx.globalCompositeOperation = 'destination-over'
  if (typeof background === 'string') {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, width, height)
  } else if (background) cover(ctx, background, 0, 0, width, height)
  ctx.restore()
  return canvas
}
