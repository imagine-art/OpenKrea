import { fitQuality, formats, layout, markPlaces } from './batch-export-model.js'
import { surface } from './references.js'

// Measure the watermark for one result, so that it has the same relative size on
// every picture of a batch.
function watermark(settings, logo, frame) {
  const width = (frame.width * settings.scale) / 100
  if (settings.mark === 'logo') {
    const height = Math.min((width * logo.height) / logo.width, frame.height * 0.9)
    const size = { width: (height * logo.width) / logo.height, height }
    return { ...size, draw: (ctx, x, y) => ctx.drawImage(logo, x, y, size.width, size.height) }
  }
  const text = settings.text.trim()
  const probe = surface(1, 1).getContext('2d')
  const font = (size) => '600 ' + size + 'px "Inter Variable", sans-serif'
  probe.font = font(100)
  const size = Math.min((width / probe.measureText(text).width) * 100, frame.height * 0.5)
  probe.font = font(size)
  return {
    width: probe.measureText(text).width,
    height: size,
    draw(ctx, x, y) {
      ctx.font = font(size)
      ctx.textBaseline = 'middle'
      ctx.fillStyle = settings.color
      // Keep light text readable on a light picture.
      ctx.shadowColor = settings.color.toLowerCase() === '#000000' ? '#fff8' : '#0008'
      ctx.shadowBlur = size / 8
      ctx.fillText(text, x, y + size / 2)
    },
  }
}

export async function renderPicture(blob, settings, logo) {
  let image
  try {
    // Phones store the rotation beside the pixels. The browser applies it here.
    image = await createImageBitmap(blob)
  } catch {
    throw Error('Could not open this picture.')
  }
  try {
    const frame = layout(image, settings)
    const canvas = surface(frame.width, frame.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error('This picture is too large for the browser. Choose a smaller size.')
    const framed = !['original', 'edge'].includes(settings.size) && settings.fit === 'contain'
    if (framed || settings.format === 'jpeg') {
      ctx.fillStyle = settings.background
      ctx.fillRect(0, 0, canvas.width, canvas.height)
    }
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, frame.x, frame.y, frame.drawWidth, frame.drawHeight)
    if (settings.mark !== 'none') {
      const mark = watermark(settings, logo, frame)
      ctx.globalAlpha = settings.opacity / 100
      for (const [x, y] of markPlaces(frame, mark, settings.position)) mark.draw(ctx, x, y)
    }
    return canvas
  } finally {
    image.close()
  }
}

// Only pixels are encoded, so camera details and locations stay out of the file.
export function encodePicture(canvas, { format, quality, limit }) {
  const type = 'image/' + format
  const encode = (quality) =>
    new Promise((resolve, reject) =>
      canvas.toBlob((blob) => {
        if (!blob) reject(Error('This picture is too large for the browser. Choose a smaller size.'))
        else if (blob.type !== type)
          reject(Error('This browser cannot write ' + formats[format][0] + ' files. Choose another format.'))
        else resolve(blob)
      }, type, quality / 100),
    )
  // PNG has no quality setting, so its size cannot be reduced here.
  return format === 'png' ? encode(100) : fitQuality(encode, quality, limit * 1000)
}
