// Keep framing independent of adjustments so a light drag never reprojects the source.
import { drawFiltered } from './canvas-filter.js'
import { Euler, Matrix3, Matrix4, PerspectiveCamera } from 'three'
import { surface } from './references.js'

const radians = (degrees) => (Math.PI * degrees) / 180
const clamp = (value, limit) => Math.max(0, Math.min(value, limit - 1))

// Use Three's camera and a flat photo plane. Inverting the 3×3 projection once
// lets a 2D canvas sample source pixels even when WebGL is unavailable.
function project(source, { tilt, turn, roll }) {
  const { width: w, height: h } = source
  if (!tilt && !turn && !roll) return source
  const size = Math.max(w, h)
  const camera = new PerspectiveCamera((360 / Math.PI) * Math.atan(h / (size * 3)), w / h, 0.1, 10)
  camera.position.z = 3
  camera.updateMatrixWorld()
  const model = new Matrix4().makeRotationFromEuler(
    new Euler(radians(tilt), radians(turn), radians(-roll), 'YXZ'),
  )
  model.multiply(new Matrix4().makeScale(w / size, h / size, 1))
  const m = camera.projectionMatrix
    .clone()
    .multiply(camera.matrixWorldInverse)
    .multiply(model).elements
  const k = new Matrix3()
    .set(m[0], m[4], m[12], m[1], m[5], m[13], m[3], m[7], m[15])
    .invert().elements
  const before = source.getContext('2d').getImageData(0, 0, w, h).data
  const result = surface(w, h)
  const ctx = result.getContext('2d'),
    output = ctx.createImageData(w, h),
    after = output.data
  for (let y = 0; y < h; y++) {
    const ny = 1 - (2 * y + 1) / h
    for (let x = 0; x < w; x++) {
      const nx = (2 * x + 1) / w - 1
      const scale = k[2] * nx + k[5] * ny + k[8]
      const u = (((k[0] * nx + k[3] * ny + k[6]) / scale + 1) * w) / 2
      const v = ((1 - (k[1] * nx + k[4] * ny + k[7]) / scale) * h) / 2
      if (u < 0 || v < 0 || u >= w || v >= h) continue
      const sx = clamp(u - 0.5, w),
        sy = clamp(v - 0.5, h)
      const fx = Math.floor(sx),
        fy = Math.floor(sy),
        a = sx - fx,
        b = sy - fy
      const at = 4 * (fx + w * fy),
        right = fx + 1 < w ? 4 : 0,
        below = fy + 1 < h ? w * 4 : 0
      for (let c = 0; c < 4; c++) {
        const i = at + c
        after[(y * w + x) * 4 + c] =
          (1 - b) * ((1 - a) * before[i] + a * before[i + right]) +
          b * ((1 - a) * before[i + below] + a * before[i + right + below])
      }
    }
  }
  ctx.putImageData(output, 0, 0)
  return result
}

export const frameKey = (p) =>
  JSON.stringify([
    p.aspect,
    p.zoom,
    p.pan,
    p.rise,
    p.tilt,
    p.turn,
    p.roll,
    p.left,
    p.top,
    p.right,
    p.bottom,
  ])

export function framePicture(img, p) {
  const [a, b] = p.aspect.split(':').map(Number)
  const aspect = b ? a / b : img.width / img.height
  const w = Math.min(img.width, img.height * aspect),
    h = w / aspect
  const scale = Math.min(
    1,
    4096 / Math.max(w * (1 + (p.left + p.right) / 100), h * (1 + (p.top + p.bottom) / 100)),
  )
  const width = Math.max(1, Math.round(w * scale)),
    height = Math.max(1, Math.round(h * scale))
  const cropped = surface(width, height)
  const ctx = cropped.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  const cw = (w * 100) / p.zoom,
    ch = (h * 100) / p.zoom
  ctx.drawImage(
    img,
    ((img.width - cw) * p.pan) / 100,
    ((img.height - ch) * p.rise) / 100,
    cw,
    ch,
    0,
    0,
    width,
    height,
  )
  const photo = project(cropped, p)
  const x = Math.floor((width * p.left) / 100),
    y = Math.floor((height * p.top) / 100)
  const canvas = surface(
    Math.min(4096, x + width + Math.floor((width * p.right) / 100)),
    Math.min(4096, y + height + Math.floor((height * p.bottom) / 100)),
  )
  const g = canvas.getContext('2d')
  // Reflect each edge into the added area to give local inpainting a color guide.
  for (const col of [-1, 0, 1])
    for (const row of [-1, 0, 1]) {
      g.save()
      g.translate(x + (col === 1 ? 2 * width : 0), y + (row === 1 ? 2 * height : 0))
      g.scale(col === 0 ? 1 : -1, row === 0 ? 1 : -1)
      g.drawImage(photo, 0, 0)
      g.restore()
    }
  return { canvas, photo, x, y, expanded: canvas.width > width || canvas.height > height }
}

export function fillFrame(frame, destination, layer) {
  const { canvas, photo, x, y } = frame
  if (destination.width !== canvas.width || destination.height !== canvas.height) {
    destination.width = canvas.width
    destination.height = canvas.height
  }
  const g = destination.getContext('2d')
  g.clearRect(0, 0, canvas.width, canvas.height)
  g.drawImage(layer || canvas, 0, 0, canvas.width, canvas.height)
  // An expansion can change the border only, even with an older runner.
  if (layer && frame.expanded) {
    g.clearRect(x, y, photo.width, photo.height)
    g.drawImage(photo, x, y)
  }
}

export function colorPreview(source, destination, p) {
  const { width: w, height: h } = source
  if (destination.width !== w || destination.height !== h) {
    destination.width = w
    destination.height = h
  }
  const g = destination.getContext('2d')
  g.clearRect(0, 0, w, h)
  g.save()
  const filter =
    'brightness(' +
    p.light +
    '%) contrast(' +
    p.contrast +
    '%) saturate(' +
    p.color +
    '%) hue-rotate(' +
    p.hue +
    'deg)'
  drawFiltered(g, filter, source, 0, 0)
  // Keep the source alpha for every adjustment, including perspective corners.
  function overlay(mode, value, alpha) {
    if (!alpha) return
    g.globalCompositeOperation = mode
    g.globalAlpha = alpha
    g.fillStyle = value
    g.fillRect(0, 0, w, h)
  }
  if (p.temperature)
    overlay('soft-light', p.temperature > 0 ? '#ff9b36' : '#4089ff', Math.abs(p.temperature) / 100)
  if (p.photoMix) overlay('color', p.tone, p.photoMix / 100)
  for (const name of ['key', 'fill']) {
    const strength = p[name + 'Power']
    if (!strength) continue
    const x = (p[name + 'X'] * w) / 100,
      y = (p[name + 'Y'] * h) / 100
    const light = g.createRadialGradient(x, y, 0, x, y, (p[name + 'Radius'] * Math.max(w, h)) / 100)
    light.addColorStop(0, p[name + 'Color'])
    light.addColorStop(1, p[name + 'Color'] + '00')
    overlay(strength > 0 ? 'screen' : 'multiply', light, Math.abs(strength) / 100)
  }
  if (p.temperature || p.photoMix || p.keyPower || p.fillPower) {
    g.globalCompositeOperation = 'destination-in'
    g.globalAlpha = 1
    g.drawImage(source, 0, 0)
  }
  g.restore()
}

export async function editLayer(runner, frame, reference, prompt, strength, signal) {
  const { width, height } = runner.localDimensions(reference.width + ':' + reference.height)
  const input = surface(width, height)
  const g = input.getContext('2d')
  g.fillStyle = '#777'
  g.fillRect(0, 0, width, height)
  g.drawImage(reference, 0, 0, width, height)
  let mask
  if (frame.expanded) {
    const stencil = surface(width, height),
      ctx = stencil.getContext('2d')
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, width, height)
    const sx = width / reference.width,
      sy = height / reference.height
    ctx.fillStyle = 'black'
    ctx.fillRect(frame.x * sx, frame.y * sy, frame.photo.width * sx, frame.photo.height * sy)
    mask = stencil.toDataURL()
  }
  const layer = await runner.local({
    image: input.toDataURL(),
    mask,
    width,
    height,
    prompt,
    strength: strength / 100,
    signal,
  })
  signal.throwIfAborted()
  return layer
}
