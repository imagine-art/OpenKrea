import { drawFiltered } from './canvas-filter.js'
// The same unsharp mask serves the still and video editors. A negative strength
// blends the frame with the blurred plate for gentle noise reduction.
export function sharpen(canvas, strength) {
  if (!strength) return
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  const original = ctx.getImageData(0, 0, width, height),
    pixels = original.data
  drawFiltered(ctx, 'blur(1.5px)', canvas, 0, 0)
  const blur = ctx.getImageData(0, 0, width, height).data
  for (let i = 0; i < pixels.length; i++) pixels[i] += strength * (pixels[i] - blur[i]) * 2
  ctx.putImageData(original, 0, 0)
}

export function videoDetail(canvas, { softness, sharpness, grain }, time, fps = 24) {
  sharpen(canvas, -softness / 200)
  sharpen(canvas, sharpness / 100)
  if (!grain) return
  const { width, height } = canvas
  const ctx = canvas.getContext('2d')
  const frame = ctx.getImageData(0, 0, width, height),
    p = frame.data
  // Stable monochrome grain per output frame keeps stills and preview in sync.
  let state = Math.floor(time * fps + 1e-7) + 311
  for (let i = 0; i < p.length; i += 4) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const noise = (state / 4294967296 - 0.5) * grain
    p[i] += noise
    p[i + 1] += noise
    p[i + 2] += noise
  }
  ctx.putImageData(frame, 0, 0)
}
