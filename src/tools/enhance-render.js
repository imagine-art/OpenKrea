import { drawFiltered } from './canvas-filter.js'
import { surface } from './references.js'
import { videoDetail } from './frame-detail.js'

// Never silently crop or round an odd-sized source to even pixels.
export function outputSize(source, factor = 1) {
  const { width, height } = source
  const fit = Math.min(1, 8192 / Math.max(width, height), 4096 / Math.sqrt(width * height))
  const ratio = factor === 'Fit' ? fit : parseInt(factor)
  const w = Math.max(1, Math.floor(width * ratio)), h = Math.max(1, Math.floor(height * ratio))
  if (!Number.isFinite(ratio) || w > 8192 || h > 8192 || w * h > 4096 ** 2) return null
  return { width: w, height: h }
}

export function creativePrompt(fields) {
  const scene = {
    Portrait: 'lifelike skin texture, natural eyes, preserve facial features',
    Landscape: 'fine organic textures, natural foliage, clear atmospheric depth',
    Product: 'accurate materials, crisp edges, preserve labels and lettering',
    Illustration: 'clean drawn contours and consistent painted surfaces',
  }[fields.scene]
  return [fields.detailPrompt.trim(), scene].filter(Boolean).join(', ') ||
    'Restore fine surface detail while preserving the original composition'
}

// Protect an explicitly positioned face. A soft mask keeps the source at
// full strength inside the ellipse, with no face recognition or upload.
function restoreFace(ctx, source, fields) {
  const { width, height } = ctx.canvas
  const x = width * fields.faceX / 100, y = height * fields.faceY / 100
  const radius = Math.max(1, Math.round(Math.min(width, height) * fields.faceSize / 200))
  const mask = surface(2 * radius, Math.ceil(radius * 2.5))
  // On the GPU, this extra copy would change how every later draw resamples the source.
  const c = mask.getContext('2d', { willReadFrequently: true })
  const left = x - radius, top = y - mask.height / 2
  c.drawImage(source, -left, -top, width, height)
  c.scale(mask.width, mask.height)
  c.globalCompositeOperation = 'destination-in'
  const gradient = c.createRadialGradient(.5, .5, .32, .5, .5, .5)
  gradient.addColorStop(0, 'black')
  gradient.addColorStop(1, 'transparent')
  c.fillStyle = gradient
  c.fillRect(0, 0, 1, 1)
  ctx.save()
  ctx.globalAlpha = fields.faceRestore / 100
  ctx.drawImage(mask, left, top)
  ctx.restore()
}

export function renderEnhancement(canvas, original, fields, layers) {
  const { width, height } = outputSize(original, fields.scale)
  canvas.width = width
  canvas.height = height
  const c = canvas.getContext('2d', { willReadFrequently: true })
  c.save()
  c.imageSmoothingQuality = 'high'
  const filter = 'brightness(' + fields.light + '%) contrast(' + fields.contrast + '%) saturate(' + fields.color + '%)'
  drawFiltered(c, filter, layers.ai || original, 0, 0, width, height)
  if (layers.generated) {
    c.globalAlpha = 1 - fields.resemblance / 100
    drawFiltered(c, filter, fields.detailColor ? layers.matched : layers.generated, 0, 0, width, height)
  }
  c.restore()
  if (layers.scene && fields.sceneMix) {
    c.save()
    c.globalCompositeOperation = 'color'
    c.globalAlpha = fields.sceneMix / 100
    c.drawImage(layers.scene, 0, 0, width, height)
    c.restore()
  }
  videoDetail(canvas, { softness: fields.soften, sharpness: fields.sharp, grain: fields.texture }, 0)
  if (fields.faceRestore) restoreFace(c, original, fields)
}
