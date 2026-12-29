// Local tools share the same crop, reference composition and generation dimensions.
export function surface(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

export async function loadImage(src) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

export function cover(ctx, image, x, y, width, height) {
  const scale = Math.max(width / image.width, height / image.height)
  const w = width / scale,
    h = height / scale
  ctx.drawImage(image, (image.width - w) / 2, (image.height - h) / 2, w, h, x, y, width, height)
}

export function dimensions(aspect, edge, multiple = 8) {
  const [w, h] = aspect.split(':').map(Number)
  const fit = (n) => Math.max(256, Math.round((edge * n) / Math.max(w, h) / multiple) * multiple)
  return { width: fit(w), height: fit(h) }
}

export function blendReferences(images, { width, height }, mix) {
  const result = surface(width, height)
  const ctx = result.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  images.forEach((image, i) => {
    ctx.globalAlpha = i ? mix / 100 : 1
    cover(ctx, image, 0, 0, width, height)
  })
  return result
}

export const styles = {
  'No style': '',
  'Analog film': '35mm color negative film, subtle grain, nostalgic warm highlights',
  Editorial: 'editorial photograph, striking composition, hard directional flash',
  Studio: 'product photography, large softbox, seamless backdrop, crisp detail',
  Cinema: 'cinematic still, anamorphic lens, deep shadows and rim lighting',
  Watercolor: 'transparent watercolor, cold pressed paper, edges bleeding softly',
  Ink: 'black ink illustration, expressive line work, fine crosshatching',
  Clay: 'hand sculpted clay miniature, studio lighting, visible fingerprints',
}

export function promptWithStyle(text, style) {
  const prompt = text.trim()
  if (!prompt) throw Error('Write a prompt first.')
  const full = [prompt, styles[style]].filter(Boolean).join(', ')
  if (full.length > 2000) throw Error('Shorten the prompt to leave room for the style.')
  return full
}

// Leave Konva and the paid queue out of the ordinary Image and Edit paths.
export async function openImageGuides(ctx, options) {
  try {
    const { imageGuides } = await import('./image-conditioning.js')
    await ctx.filesReady
    if (!ctx.signal.aborted && !ctx.screen.querySelector('.imageGuides')) imageGuides(ctx, options)
  } catch (error) {
    if (!ctx.signal.aborted) ctx.toast(error.message)
  }
}
