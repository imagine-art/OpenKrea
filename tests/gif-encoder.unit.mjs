import assert from 'node:assert/strict'
import test from 'node:test'
import { gifEncoder, paletteBuilder } from '../src/tools/gif-encoder.js'
import { checkClip, checkPlan, clipPlan, frameSize, picturePlan, sampleFrames, smallerWidth } from '../src/tools/gif-model.js'

// A separate reader, written from the GIF89a specification, that draws every frame.
function decode(bytes) {
  let at = 0
  const byte = () => bytes[at++]
  const short = () => byte() | (byte() << 8)
  const blocks = () => {
    const parts = []
    for (let n; (n = byte()); at += n) parts.push(...bytes.subarray(at, at + n))
    return parts
  }
  assert.equal(String.fromCharCode(...bytes.subarray(0, 6)), 'GIF89a')
  at = 6
  const width = short(), height = short(), flags = byte()
  at += 2
  assert(flags & 0x80)
  const table = bytes.subarray(at, (at += 3 * (2 << (flags & 7))))
  const canvas = new Uint8Array(width * height * 3)
  const frames = []
  let loop, delay, transparent
  for (;;) {
    const kind = byte()
    if (kind === 0x3b) break
    if (kind === 0x21) {
      const label = byte()
      const data = blocks()
      if (label === 0xf9) {
        delay = data[1] | (data[2] << 8)
        transparent = data[0] & 1 ? data[3] : -1
      } else if (label === 0xff) loop = data[12] | (data[13] << 8)
      continue
    }
    assert.equal(kind, 0x2c)
    const left = short(), top = short(), w = short(), h = short()
    assert.equal(byte(), 0)
    const minimum = byte(), data = blocks()
    const clear = 1 << minimum
    let bit = 0, size = minimum + 1, codes, last
    const pixels = []
    for (;;) {
      let code = 0
      for (let i = 0; i < size; i++, bit++) code |= ((data[bit >> 3] >> (bit & 7)) & 1) << i
      assert(bit <= data.length * 8, 'read past the data')
      if (code === clear) {
        codes = Array.from({ length: clear + 2 }, (_, i) => [i])
        size = minimum + 1
        last = undefined
        continue
      }
      if (code === clear + 1) break
      const entry = codes[code] || [...last, last[0]]
      assert(code <= codes.length, 'unknown code')
      for (const value of entry) pixels.push(value)
      if (last && codes.length < 4096) codes.push([...last, entry[0]])
      if (codes.length === 1 << size && size < 12) size++
      last = entry
    }
    assert.equal(pixels.length, w * h)
    pixels.forEach((value, i) => {
      if (value === transparent) return
      const to = ((top + Math.floor(i / w)) * width + left + (i % w)) * 3
      for (let c = 0; c < 3; c++) canvas[to + c] = table[value * 3 + c]
    })
    frames.push({ delay, left, top, w, h, canvas: canvas.slice() })
  }
  assert.equal(at, bytes.length)
  return { width, height, loop, frames }
}

function image(width, height, color) {
  const pixels = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) pixels.set([...color(x, y), 255], (y * width + x) * 4)
  return pixels
}
function encode(images, width, height, { colors = 255, delay = 10, ...options } = {}) {
  const palette = paletteBuilder(colors)
  for (const pixels of images) palette.add(pixels)
  const gif = gifEncoder({ width, height, palette: palette.finish(), ...options })
  for (const pixels of images) gif.add(pixels, delay)
  return gif.finish()
}
const rgb = (pixels) => pixels.filter((_, i) => i % 4 !== 3)
const averageError = (a, b) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length
let seed = 7
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647

test('drawings with few colors come back exactly, with only the changed area stored', () => {
  const square = (at) => image(40, 30, (x, y) => (x >= at && x < at + 5 && y >= 10 && y < 15 ? [255, 1, 2] : [3, 4, 200]))
  const images = [square(5), square(8), square(8), square(20)]
  const { width, height, loop, frames } = decode(encode(images, 40, 30))
  assert.deepEqual([width, height, loop], [40, 30, 0])
  // The third image equals the second, so the second is shown for twice as long.
  assert.deepEqual(frames.map((frame) => frame.delay), [10, 20, 10])
  assert.deepEqual([frames[1].left, frames[1].top, frames[1].w, frames[1].h], [5, 10, 8, 5])
  assert.deepEqual(frames[0].canvas, new Uint8Array(rgb(images[0])))
  assert.deepEqual(frames[1].canvas, new Uint8Array(rgb(images[1])))
  assert.deepEqual(frames[2].canvas, new Uint8Array(rgb(images[3])))
})

test('noise fills and restarts the code table at every palette size', () => {
  for (const count of [1, 2, 3, 4, 7, 15, 16, 63, 127, 255]) {
    const colors = Array.from({ length: count }, (_, i) => [i, 255 - i, (i * 7) % 256])
    const images = [0, 1].map(() => image(150, 120, () => colors[Math.floor(random() * count)]))
    const { frames } = decode(encode(images, 150, 120, { loop: false }))
    assert.deepEqual(frames[0].canvas, new Uint8Array(rgb(images[0])), count + ' colors')
    if (count > 1) assert.deepEqual(frames[1].canvas, new Uint8Array(rgb(images[1])), count + ' colors')
  }
  // Lengths around a change of code size, where the last code can become wider.
  for (let length = 1; length < 1200; length++) {
    const pixels = image(length, 1, (x) => [(x * x) % 3, 0, 0])
    assert.deepEqual(decode(encode([pixels], length, 1)).frames[0].canvas, new Uint8Array(rgb(pixels)))
  }
})

test('photos stay close to the original with each kind of dithering', () => {
  const photo = image(96, 64, (x, y) => [x * 2.6, y * 3.9, 128 + 90 * Math.sin((x + y) / 14)])
  for (const [dither, limit] of [['none', 7], ['pattern', 8], ['smooth', 9]]) {
    const { frames } = decode(encode([photo], 96, 64, { dither }))
    assert(averageError(frames[0].canvas, rgb(photo)) < limit, dither)
  }
  // Dithering keeps the average brightness where a few colors would show bands.
  const gray = image(64, 64, (x, y) => (x === 0 ? [y * 4, y * 4, y * 4] : [100 + x / 8, 100 + x / 8, 100 + x / 8]))
  const smooth = decode(encode([gray], 64, 64, { colors: 4, dither: 'smooth' })).frames[0].canvas
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  assert(Math.abs(mean(smooth) - mean(rgb(gray))) < 6)
})

test('camera noise below the tolerance is not stored again and cannot build up', () => {
  const noisy = (level) => image(80, 60, (x, y) => [x + level + random() * 3, y * 2 + level, 90 + ((x * y) % 50)])
  const still = [noisy(0), noisy(0), noisy(0)]
  assert.equal(decode(encode(still, 80, 60, { tolerance: 6 })).frames.length, 1)
  // A slow fade is drawn once it differs enough from what is on screen.
  const fade = Array.from({ length: 12 }, (_, i) => noisy(i * 4))
  const { frames } = decode(encode(fade, 80, 60, { tolerance: 6 }))
  assert(averageError(frames.at(-1).canvas, rgb(fade.at(-1))) < 10)
})

test('clip timing does not drift and each direction has the right frames', () => {
  const plan = clipPlan({ start: 1, end: 4, rate: 15, speed: 1, direction: 'forward' })
  assert.equal(plan.length, 45)
  assert.equal(plan.reduce((sum, { delay }) => sum + delay, 0), 300)
  assert.equal(plan[0].time, 1)
  assert(plan.at(-1).time < 4)
  const fast = clipPlan({ start: 0, end: 4, rate: 10, speed: 2, direction: 'reverse' })
  assert.equal(fast.length, 20)
  assert(fast[0].time > fast[1].time && fast.at(-1).time === 0)
  assert.deepEqual(picturePlan(4, { seconds: 0.5, direction: 'bounce' }).map(({ picture }) => picture), [0, 1, 2, 3, 2, 1])
  assert.deepEqual(picturePlan(2, { seconds: 0.5, direction: 'bounce' }), [{ picture: 0, delay: 50 }, { picture: 1, delay: 50 }])
  assert.equal(picturePlan(1, { seconds: 1, direction: 'bounce' }).length, 1)
})

test('sizes crop around the center, never enlarge and shrink toward a file limit', () => {
  assert.deepEqual(frameSize({ width: 1920, height: 1080 }, 'source', 480), { width: 480, height: 270 })
  assert.deepEqual(frameSize({ width: 1920, height: 1080 }, '1', 2000), { width: 1080, height: 1080 })
  assert.deepEqual(frameSize({ width: 300, height: 200 }, 'source', 480), { width: 300, height: 200 })
  assert.equal(smallerWidth(400, 4e6, 1e6), 190)
  assert.equal(smallerWidth(400, 1.01e6, 1e6), 360)
  assert.throws(() => smallerWidth(60, 9e6, 1e6), /does not fit/)
})

test('limits explain what to change', () => {
  checkClip({ start: 0, end: 30 }, 60)
  for (const [start, end] of [[2, 2], [3, 2], [-1, 2], [0, 61], [NaN, 2]])
    assert.throws(() => checkClip({ start, end }, 60), /End must be/)
  assert.throws(() => checkClip({ start: 0, end: 31 }, 60), /up to 30 seconds/)
  assert.throws(() => checkPlan(Array(601)), /601 frames/)
  assert.deepEqual(sampleFrames(Array(3)), [0, 1, 2])
  const samples = sampleFrames(Array(600))
  assert(samples.length === 16 && samples[0] < 40 && samples.at(-1) > 560)
})
