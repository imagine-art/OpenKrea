import { drawLines, fitLines } from './text-lines.js'
import { gradeFrame } from './sequence-looks.js'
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
export function drawSequence(canvas, shots, images, time, drawPath) {
  const { width: w, height: h } = canvas
  const ctx = canvas.getContext('2d')
  const { index, progress, blend } = locate(shots, time)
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
    if (current.caption) {
      ctx.save()
      ctx.fillStyle = '#fff'
      ctx.textAlign = 'center'
      ctx.shadowColor = '#000'
      ctx.shadowBlur = w * 0.009
      const caption = fitLines(ctx, current.caption, {
        width: w * 0.89, size: Math.min(w, h) * 0.078, font: (px) => '650 ' + px + 'px "Inter Variable", sans-serif',
      })
      drawLines(ctx, caption, w / 2, h * 0.85 - caption.height)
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
}) {
  return encodeFrames({
    canvas,
    total,
    audio,
    format,
    signal,
    progress,
    draw: (time) => drawSequence(canvas, shots, images, time, drawPath),
  })
}
