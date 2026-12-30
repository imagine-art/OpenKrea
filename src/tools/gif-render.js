import { frameSize, sampleFrames, smallerWidth } from './gif-model.js'
import { cover, surface } from './references.js'

export function drawCaption(ctx, { width, height }, { caption, place }) {
  const text = caption.trim()
  if (!text) return
  const size = Math.max(10, Math.round(Math.min(width / 12, height / 6)))
  ctx.font = '700 ' + size + 'px "Inter Variable", sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  const lines = ['']
  for (const word of text.split(/\s+/)) {
    const line = (lines.at(-1) + ' ' + word).trim()
    if (lines.at(-1) && ctx.measureText(line).width > width * 0.92) lines.push(word)
    else lines[lines.length - 1] = line
  }
  const step = size * 1.2
  const top = place === 'top' ? size * 0.9 : height - size * 0.9 - step * (lines.length - 1)
  lines.forEach((line, i) => {
    ctx.lineWidth = size / 5
    ctx.strokeStyle = '#000'
    ctx.strokeText(line, width / 2, top + i * step, width * 0.96)
    ctx.fillStyle = '#fff'
    ctx.fillText(line, width / 2, top + i * step, width * 0.96)
  })
}

// A video element reports its picture size under other names than an image.
export function drawFrame(canvas, picture, settings) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.imageSmoothingQuality = 'high'
  if (picture.videoWidth) {
    const { videoWidth, videoHeight } = picture
    const scale = Math.max(canvas.width / videoWidth, canvas.height / videoHeight)
    const w = canvas.width / scale, h = canvas.height / scale
    ctx.drawImage(picture, (videoWidth - w) / 2, (videoHeight - h) / 2, w, h, 0, 0, canvas.width, canvas.height)
  } else cover(ctx, picture, 0, 0, canvas.width, canvas.height)
  drawCaption(ctx, canvas, settings)
  return ctx
}

function encoder(signal) {
  const worker = new Worker(new URL('./gif-worker.js', import.meta.url), { type: 'module' })
  let waiting
  const stop = (error) => {
    worker.terminate()
    waiting?.reject(error)
    waiting = undefined
  }
  const abort = () => stop(signal.reason)
  signal.addEventListener('abort', abort, { once: true })
  worker.onmessage = ({ data }) => {
    waiting?.resolve(data)
    waiting = undefined
  }
  worker.onerror = worker.onmessageerror = () => stop(Error('The GIF could not be written. Try a smaller size.'))
  return {
    send(message, pixels) {
      signal.throwIfAborted()
      return new Promise((resolve, reject) => {
        waiting = { resolve, reject }
        worker.postMessage({ ...message, pixels }, pixels ? [pixels.buffer] : [])
      })
    },
    close() {
      signal.removeEventListener('abort', abort)
      worker.terminate()
    },
  }
}

// `source.at(step)` returns a drawable for one step of the plan. Frames go to the
// worker one at a time, so a long GIF does not need all of them in memory.
export async function makeGif(source, plan, settings, { signal, progress }) {
  const limit = settings.limit * 1e6
  let width = settings.width
  for (let attempt = 1; ; attempt++) {
    const size = frameSize(source, settings.ratio, width)
    const canvas = surface(size.width, size.height)
    const worker = encoder(signal)
    const read = async (step) => {
      const picture = await source.at(step)
      signal.throwIfAborted()
      return drawFrame(canvas, picture, settings).getImageData(0, 0, size.width, size.height).data
    }
    try {
      // One palette entry is kept for unchanged pixels.
      await worker.send({ type: 'open', options: { colors: settings.colors - 1 } })
      for (const index of sampleFrames(plan)) await worker.send({ type: 'sample' }, await read(plan[index]))
      await worker.send({ type: 'encode', options: {
        ...size, dither: settings.dither, loop: settings.loop, tolerance: source.noisy ? 6 : 0,
      } })
      let over = 0
      for (const [i, step] of plan.entries()) {
        progress({ done: i, total: plan.length, attempt })
        const { size: bytes } = await worker.send({ type: 'frame', delay: step.delay }, await read(step))
        // The first frame is the largest, so do not guess the total from it.
        if (limit && bytes > limit) {
          over = Math.max(bytes, (bytes * plan.length) / (i + 1))
          break
        }
      }
      if (!over) {
        const { reply } = await worker.send({ type: 'finish' })
        if (!limit || reply.length <= limit)
          return { blob: new Blob([reply], { type: 'image/gif' }), ...size, frames: plan.length }
        over = reply.length
      }
      width = smallerWidth(size.width, over, limit)
    } finally {
      worker.close()
    }
  }
}
