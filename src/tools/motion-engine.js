// A stateless clock allows seeking, reverse scrubbing and exact frame rendering.
import { Tween, Easing } from '@tweenjs/tween.js'
import { canAttach, rigPose } from './motion-rig.js'
import { parseSoundtrack } from './motion-audio-model.js'
import { photos } from '../photos.js'
import { cover } from './references.js'

export const curves = {
  Smooth: Easing.Cubic.InOut,
  Linear: Easing.Linear.None,
  Accelerate: Easing.Quadratic.In,
  Decelerate: Easing.Quadratic.Out,
  Bounce: Easing.Bounce.Out,
}
export const properties = {
  x: ['Horizontal', -50, 150, '%'],
  y: ['Vertical', -50, 150, '%'],
  scale: ['Scale', 5, 400, '%'],
  angle: ['Rotation', -360, 360, '°'],
  alpha: ['Opacity', 0, 100, '%'],
}
export const ranges = ['16:9', '9:16', '1:1']
export const types = ['Text', 'Photo', 'Circle', 'Bar']
export const motionFormat = 'openkrea-motion/1'
export const recipes = ['High country', 'Studio drop', 'Orbit']
const key = (t, x = 50, y = 50, scale = 100, angle = 0, alpha = 100, ease = 'Smooth') => ({
  t,
  x,
  y,
  scale,
  angle,
  alpha,
  ease,
})
export function layer(type, additions = {}) {
  return {
    type,
    color: type === 'Text' ? '#ffffff' : '#ff6745',
    text: type === 'Text' ? 'New title' : '',
    keys: [key(0)],
    ...additions,
  }
}
export function createMotion(name = recipes[0], input) {
  const data = {
    format: motionFormat,
    name,
    seconds: 4,
    ratio: '16:9',
    edge: 720,
    background: '#0e1723',
    layers: [],
  }
  const image = (photo, keys) => layer('Photo', { src: input || photos[photo], keys })
  if (name === recipes[1]) {
    data.background = '#b30f1e'
    data.ratio = '1:1'
    data.layers = [
      image(14, [key(0, 50, 50, 115, -4), key(1000, 50, 50, 140, 3)]),
      layer('Text', {
        text: 'DROP  01',
        keys: [key(0, 51, 18, 67), key(500, 51, 18, 83), key(1000, 51, 18, 67)],
      }),
      layer('Bar', {
        color: '#11111a',
        keys: [key(0, 48, 85, 94), key(500, 55, 85, 110, -6), key(1000, 48, 85, 94)],
      }),
      layer('Text', {
        text: 'NEW ARRIVALS',
        keys: [key(0, 48, 85, 34), key(500, 55, 85, 40, -6), key(1000, 48, 85, 34)],
      }),
    ]
  } else if (name === recipes[2]) {
    data.background = '#151332'
    data.layers = [
      layer('Circle', { color: '#4539eb', keys: [key(0, 31, 48, 360), key(1000, 75, 48, 380)] }),
      layer('Circle', {
        color: '#ff734d',
        keys: [
          key(0, 78, 28, 160, 0, 100, 'Bounce'),
          key(500, 55, 76, 132),
          key(1000, 23, 30, 190),
        ],
      }),
      layer('Text', {
        text: 'ORBIT',
        keys: [key(0, 50, 49, 114), key(500, 50, 50, 90, 12), key(1000, 50, 49, 114)],
      }),
    ]
  } else {
    data.layers = [
      image(1, [key(0), key(1000, 49, 50, 124)]),
      layer('Bar', { color: '#d9ff69', keys: [key(0, 34, 69, 21), key(1000, 66, 69, 21)] }),
      layer('Text', {
        text: 'FIELD NOTES    /    01',
        color: '#e7ff9e',
        keys: [key(0, 50, 31, 21), key(1000, 50, 28, 21)],
      }),
      layer('Text', {
        text: 'ROAM',
        keys: [key(0, 48, 50, 104), key(470, 50, 50, 131), key(1000, 52, 50, 104)],
      }),
    ]
  }
  return data
}

export function sample(keys, t) {
  const right = keys.findIndex((k) => k.t >= t)
  if (right <= 0 || keys[right].t === t) return { ...(right < 0 ? keys.at(-1) : keys[right]), t }
  const start = keys[right - 1],
    finish = keys[right]
  const values = {},
    target = {}
  for (const prop of Object.keys(properties)) {
    values[prop] = start[prop]
    target[prop] = finish[prop]
  }
  new Tween(values)
    .to(target, finish.t - start.t)
    .easing(curves[start.ease])
    .start(0)
    .update(t - start.t)
  return { ...values, t, ease: start.ease }
}

export function insertKey(item, t, changes = {}) {
  const index = item.keys.findIndex((k) => k.t === t)
  if (index < 0 && item.keys.length >= 24) throw Error('Up to 24 keys per layer.')
  const next = { ...sample(item.keys, t), ...changes, t }
  if (index >= 0) item.keys[index] = next
  else item.keys.push(next)
  item.keys.sort((a, b) => a.t - b.t)
}

export function parseMotion(data) {
  const require = (value) => {
    if (!value) throw Error('Invalid Motion project. Use a file exported by OpenKrea.')
  }
  const number = (n, min, max) => {
    require(Number.isFinite(n) && n >= min && n <= max)
    return n
  }
  const text = (t) => {
    require(typeof t === 'string' && t.length <= 80)
    return t
  }
  const color = (s) => {
    require(/^#[a-f0-9]{6}$/i.test(text(s)))
    return s
  }
  require(
    data?.format === motionFormat &&
      ranges.includes(data.ratio) &&
      [360, 720, 1080].includes(data.edge),
  )
  require(Number.isInteger(data.seconds) && data.seconds >= 1 && data.seconds <= 12)
  require(Array.isArray(data.layers) && data.layers.length >= 1 && data.layers.length <= 8)
  const layers = data.layers.map((l) => {
    require(
      types.includes(l?.type) && Array.isArray(l.keys) && l.keys.length >= 1 && l.keys.length <= 24,
    )
    const keys = l.keys.map((k, i) => {
      require(
        Number.isInteger(k?.t) &&
          (!i || k.t > l.keys[i - 1].t) &&
          typeof k.ease === 'string' &&
          Object.hasOwn(curves, k.ease),
      )
      const out = { t: number(k.t, 0, 1000), ease: k.ease }
      for (const [id, [, min, max]] of Object.entries(properties)) out[id] = number(k[id], min, max)
      return out
    })
    const item = { type: l.type, text: text(l.text), color: color(l.color), keys }
    if (l.parent !== undefined) {
      require(Number.isInteger(l.parent))
      item.parent = number(l.parent, 0, data.layers.length - 1)
    }
    for (const field of ['pivotX', 'pivotY'])
      if (l[field] !== undefined) item[field] = number(l[field], -50, 50)
    if (l.type === 'Photo') {
      require(
        typeof l.src === 'string' &&
          (photos.includes(l.src) ||
            (l.src.length < 4000000 &&
              /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+=*$/i.test(l.src))),
      )
      item.src = l.src
    }
    return item
  })
  layers.forEach((l, i) => require(canAttach(layers, i, l.parent)))
  return {
    format: motionFormat,
    name: text(data.name),
    seconds: data.seconds,
    ratio: data.ratio,
    edge: data.edge,
    background: color(data.background),
    ...parseSoundtrack(data),
    layers,
  }
}

export function drawMotion(canvas, data, images, t) {
  const { width: w, height: h } = canvas
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.fillStyle = data.background
  context.fillRect(0, 0, w, h)
  const boxes = []
  const poses = rigPose(data.layers, data.layers.map((l) => sample(l.keys, t)), w, h)
  for (const [i, l] of data.layers.entries()) {
    const pose = poses[i]
    context.save()
    context.transform(...pose.matrix)
    context.globalAlpha = pose.alpha
    context.fillStyle = l.color
    let width = w,
      height = h
    switch (l.type) {
      case 'Photo':
        cover(context, images.get(l.src), -w / 2, -h / 2, w, h)
        break
      case 'Circle':
        width = height = Math.min(w, h) * 0.24
        context.beginPath()
        context.arc(0, 0, width / 2, 0, 2 * Math.PI)
        context.fill()
        break
      case 'Bar':
        width = w * 0.58
        height = h * 0.106
        context.fillRect(-width / 2, -height / 2, width, height)
        break
      case 'Text':
        context.font = '800 ' + w * 0.143 + 'px "Inter Variable", sans-serif'
        width = Math.min(w * 0.92, context.measureText(l.text).width)
        height = w * 0.146
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.shadowColor = '#0006'
        context.shadowBlur = w * 0.009
        context.fillText(l.text, 0, 0, w * 0.92)
        break
    }
    boxes.push({ matrix: context.getTransform().inverse(), width, height, visible: pose.alpha > 0, drag: pose.drag })
    context.restore()
  }
  return boxes
}

export function pickLayer(boxes, x, y) {
  return boxes.findLastIndex((box) => {
    const p = box.matrix.transformPoint({ x, y })
    return box.visible && Math.abs(p.x) <= box.width / 2 && Math.abs(p.y) <= box.height / 2
  })
}
