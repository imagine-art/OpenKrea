import { gradeFrame } from './sequence-looks.js'
import { activeCaptions } from './sequence-captions.js'
import { encodeFrames } from './media-export.js'
export { encodeFrames, fps } from './media-export.js'

export const cameras = {
  'Push in': [100, 130, 50, 50, 50, 50],
  'Pull back': [130, 100, 50, 50, 50, 50],
  'Pan right': [128, 128, 0, 50, 100, 50],
  'Pan left': [128, 128, 100, 50, 0, 50],
  'Tilt up': [128, 128, 50, 100, 50, 0],
  'Tilt down': [128, 128, 50, 0, 50, 100],
  Still: [100, 100, 50, 50, 50, 50],
}
export function shot(src, move = 'Push in') {
  return { src, move, seconds: 3, transition: 'Dissolve', caption: '', camera: [...cameras[move]] }
}
export function dimensions(ratio, edge) {
  if (ratio === '1:1') return [edge, edge]
  const long = Math.round((edge * 8) / 9) * 2
  return ratio === '16:9' ? [long, edge] : [edge, long]
}
export function locate(shots, time) {
  let index = 0
  while (index < shots.length - 1 && time >= shots[index].seconds) time -= shots[index++].seconds
  const current = shots[index]
  return {
    index,
    progress: Math.min(1, Math.max(0, time / current.seconds)),
    blend:
      index === shots.length - 1 || current.transition === 'Cut'
        ? 0
        : Math.min(1, Math.max(0, (time - current.seconds + 0.5) * 2)),
  }
}
function captionLines(ctx, text, maxWidth) {
  const lines = []
  for (const paragraph of text.split('\n')) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean)
    if (!words.length) continue
    let line = words[0]
    for (let i = 1; i < words.length; i++) {
      const test = line + ' ' + words[i]
      if (ctx.measureText(test).width <= maxWidth) line = test
      else {
        lines.push(line)
        line = words[i]
      }
    }
    lines.push(line)
  }
  return lines
}

function drawCaptions(ctx, w, h, captions, time) {
  const active = activeCaptions(captions, time)
  if (!active.length) return
  ctx.save()
  ctx.fillStyle = '#fff'
  ctx.textAlign = 'center'
  const size = Math.min(w, h) * 0.062
  const maxWidth = w * 0.86
  ctx.font = '650 ' + size + 'px "Inter Variable", sans-serif'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = w * 0.009
  const lines = active
    .flatMap((cue) => captionLines(ctx, cue.text, maxWidth))
    .slice(-6)
  const lineHeight = size * 1.22
  lines.forEach((line, index) =>
    ctx.fillText(line, w / 2, h * 0.9 - (lines.length - 1 - index) * lineHeight, maxWidth),
  )
  ctx.restore()
}

export function drawSequence(canvas, shots, images, time, drawPath, captions = [], captionTime = time) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  const { index, progress, blend } = locate(shots, time)
  const timed = activeCaptions(captions, captionTime).some((cue) => cue.text.trim())
  function paint(current, t) {
    const picture = images.get(current.src)
    if (ctx.globalAlpha === 1) {
      ctx.fillStyle = '#111'
      ctx.fillRect(0, 0, w, h)
    }
    if (current.path) {
      ctx.drawImage(drawPath(picture, current.path, t, w, h), 0, 0)
    } else {
      const [start, end, x, y, u, v] = current.camera
      const ease = t * t * (3 - 2 * t)
      const lerp = (a, b) => (a + ease * (b - a)) / 100
      const zoom = Math.max(w / picture.width, h / picture.height) * lerp(start, end)
      const width = w / zoom,
        height = h / zoom
      ctx.drawImage(
        picture,
        (picture.width - width) * lerp(x, u),
        (picture.height - height) * lerp(y, v),
        width,
        height,
        0,
        0,
        w,
        h,
      )
    }
    gradeFrame(ctx, w, h, current.look)
    if (current.caption && !timed) {
      ctx.save()
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.font = '650 ' + Math.min(w, h) * 0.078 + 'px "Inter Variable", sans-serif'
      ctx.shadowColor = '#000'
      ctx.shadowBlur = w * 0.009
      ctx.fillText(current.caption, w / 2, h * 0.85, w * 0.89)
      ctx.restore()
    }
  }
  paint(shots[index], progress)
  if (blend > 0) {
    ctx.save()
    if (shots[index].transition === 'Wipe') {
      ctx.beginPath()
      ctx.rect(0, 0, w * blend, h)
      ctx.clip()
    } else ctx.globalAlpha = blend
    paint(shots[index + 1], 0)
    ctx.restore()
  }
  drawCaptions(ctx, w, h, captions, captionTime)
}
export async function encodeSequence({
  canvas,
  shots,
  images,
  drawPath,
  total,
  format,
  signal,
  progress,
  audio,
  captions = [],
}) {
  return encodeFrames({
    canvas,
    total,
    audio,
    format,
    signal,
    progress,
    draw: (time) => drawSequence(canvas, shots, images, time, drawPath, captions),
  })
}
