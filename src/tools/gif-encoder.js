// An animated GIF writer without a DOM, so that it runs in a worker and in Node.
// One palette serves the whole animation. Each frame stores only the rectangle
// that changed, with unchanged pixels inside it left transparent.

const bucket = (r, g, b) => ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3)
const packed = (r, g, b) => (r << 16) | (g << 8) | b

// Collect colors from sample frames. Drawings with few colors keep them exactly.
export function paletteBuilder(limit) {
  const sums = new Float64Array(32768 * 4)
  let exact = new Set()
  return {
    add(pixels) {
      for (let i = 0; i < pixels.length; i += 4) {
        const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
        const at = bucket(r, g, b) * 4
        sums[at] += r
        sums[at + 1] += g
        sums[at + 2] += b
        sums[at + 3]++
        if (exact) {
          exact.add(packed(r, g, b))
          if (exact.size > limit) exact = undefined
        }
      }
    },
    finish() {
      if (exact) {
        const colors = [...exact].map((color) => [color >> 16, (color >> 8) & 255, color & 255])
        return { colors: colors.length ? colors : [[0, 0, 0]], exact: true }
      }
      const points = []
      for (let at = 0; at < sums.length; at += 4) {
        const n = sums[at + 3]
        if (n) points.push([sums[at] / n, sums[at + 1] / n, sums[at + 2] / n, n])
      }
      return { colors: split(points, limit), exact: false }
    },
  }
}

// Divide the box with the largest color error until there is one per palette entry.
function split(points, limit) {
  const measure = (items) => {
    const mean = [0, 0, 0], error = [0, 0, 0]
    let count = 0
    for (const p of items) {
      count += p[3]
      for (let c = 0; c < 3; c++) mean[c] += p[c] * p[3]
    }
    for (let c = 0; c < 3; c++) mean[c] /= count
    for (const p of items) for (let c = 0; c < 3; c++) error[c] += (p[c] - mean[c]) ** 2 * p[3]
    const axis = error.indexOf(Math.max(...error))
    return { items, mean, axis, error: items.length > 1 ? error[axis] : 0 }
  }
  const boxes = [measure(points)]
  while (boxes.length < limit) {
    let widest = 0
    for (let i = 1; i < boxes.length; i++) if (boxes[i].error > boxes[widest].error) widest = i
    const { items, mean, axis, error } = boxes[widest]
    if (!error) break
    const low = [], high = []
    for (const p of items) (p[axis] <= mean[axis] ? low : high).push(p)
    if (!low.length || !high.length) {
      boxes[widest].error = 0
      continue
    }
    boxes[widest] = measure(low)
    boxes.push(measure(high))
  }
  return boxes.map(({ mean }) => mean.map(Math.round))
}

const bayer = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26,
  12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
  3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25,
  15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
].map((n) => (n + 0.5) / 64 - 0.5)

function colorFinder({ colors, exact }) {
  const known = new Map(exact ? colors.map(([r, g, b], i) => [packed(r, g, b), i]) : [])
  const cache = new Int16Array(262144).fill(-1)
  return (r, g, b) => {
    const same = exact ? known.get(packed(r, g, b)) : undefined
    if (same !== undefined) return same
    const at = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2)
    if (cache[at] >= 0) return cache[at]
    let best = 0, distance = Infinity
    for (let i = 0; i < colors.length; i++) {
      const color = colors[i]
      // Eyes notice green most and blue least.
      const d = 3 * (r - color[0]) ** 2 + 6 * (g - color[1]) ** 2 + (b - color[2]) ** 2
      if (d < distance) {
        distance = d
        best = i
      }
    }
    return (cache[at] = best)
  }
}

function byteWriter() {
  let bytes = new Uint8Array(65536), length = 0
  return {
    get length() { return length },
    byte(value) {
      if (length === bytes.length) {
        const larger = new Uint8Array(length * 2)
        larger.set(bytes)
        bytes = larger
      }
      bytes[length++] = value
    },
    short(value) {
      this.byte(value & 255)
      this.byte(value >> 8)
    },
    text(value) { for (const c of value) this.byte(c.charCodeAt(0)) },
    setShort(at, value) {
      bytes[at] = value & 255
      bytes[at + 1] = value >> 8
    },
    result: () => bytes.slice(0, length),
  }
}

// GIF uses LZW with codes that grow from the palette size to 12 bits.
function compress(out, pixels, minimum, table) {
  const clear = 1 << minimum, end = clear + 1
  let size = minimum + 1, next = end + 1
  let bits = 0, held = 0
  const block = new Uint8Array(255)
  let filled = 0
  const flush = () => {
    if (!filled) return
    out.byte(filled)
    for (let i = 0; i < filled; i++) out.byte(block[i])
    filled = 0
  }
  const put = (value) => {
    block[filled++] = value
    if (filled === 255) flush()
  }
  const emit = (code) => {
    held |= code << bits
    bits += size
    while (bits >= 8) {
      put(held & 255)
      held >>>= 8
      bits -= 8
    }
  }
  out.byte(minimum)
  table.fill(0)
  emit(clear)
  let prefix = pixels[0]
  for (let i = 1; i < pixels.length; i++) {
    const at = (prefix << 8) | pixels[i]
    if (table[at]) {
      prefix = table[at]
      continue
    }
    emit(prefix)
    if (next < 4096) {
      if (next === 1 << size) size++
      table[at] = next++
    } else {
      emit(clear)
      table.fill(0)
      size = minimum + 1
      next = end + 1
    }
    prefix = pixels[i]
  }
  emit(prefix)
  // The reader adds one more entry here and may need a wider last code.
  if (next === 1 << size && size < 12) size++
  emit(end)
  if (bits) put(held & 255)
  flush()
  out.byte(0)
}

// Small changes in camera noise are not worth storing, so `tolerance` is the
// difference per channel that a pixel needs before it is drawn again.
export function gifEncoder({ width, height, palette, dither = 'pattern', loop = true, tolerance = 0 }) {
  const { colors, exact } = palette
  const find = colorFinder(palette)
  const clearIndex = colors.length
  const depth = Math.max(1, Math.ceil(Math.log2(colors.length + 1)))
  const spread = 64 / Math.cbrt(colors.length)
  const drawn = new Uint8ClampedArray(width * height * 4)
  const indexes = new Uint8Array(width * height)
  const table = new Uint16Array(4096 * 256)
  const out = byteWriter()
  let frames = 0, delayAt = 0, held = 0
  if (exact) {
    dither = 'none'
    tolerance = 0
  }

  out.text('GIF89a')
  out.short(width)
  out.short(height)
  out.byte(0x80 | (7 << 4) | (depth - 1))
  out.byte(0)
  out.byte(0)
  for (let i = 0; i < 1 << depth; i++) for (let c = 0; c < 3; c++) out.byte(colors[i]?.[c] ?? 0)
  if (loop) {
    out.byte(0x21)
    out.byte(0xff)
    out.byte(11)
    out.text('NETSCAPE2.0')
    out.byte(3)
    out.byte(1)
    out.short(0)
    out.byte(0)
  }

  // Mark what changed since each pixel was last drawn and choose its color.
  function quantize(pixels) {
    let left = width, right = -1, top = height, bottom = -1
    const diffuse = dither === 'smooth'
    let row = new Float32Array((width + 2) * 3), below = new Float32Array((width + 2) * 3)
    for (let y = 0, i = 0, p = 0; y < height; y++) {
      for (let x = 0; x < width; x++, i++, p += 4) {
        const r = pixels[p], g = pixels[p + 1], b = pixels[p + 2]
        if (frames && Math.abs(r - drawn[p]) <= tolerance && Math.abs(g - drawn[p + 1]) <= tolerance &&
          Math.abs(b - drawn[p + 2]) <= tolerance) {
          indexes[i] = clearIndex
          continue
        }
        drawn[p] = r
        drawn[p + 1] = g
        drawn[p + 2] = b
        if (x < left) left = x
        if (x > right) right = x
        if (y < top) top = y
        bottom = y
        if (dither === 'none') indexes[i] = find(r, g, b)
        else if (!diffuse) {
          const shift = bayer[(y & 7) * 8 + (x & 7)] * spread
          indexes[i] = find(clamp(r + shift), clamp(g + shift), clamp(b + shift))
        } else {
          const e = (x + 1) * 3
          const want = [clamp(r + row[e]), clamp(g + row[e + 1]), clamp(b + row[e + 2])]
          const color = colors[(indexes[i] = find(...want))]
          for (let c = 0; c < 3; c++) {
            const error = want[c] - color[c]
            row[e + 3 + c] += (error * 7) / 16
            below[e - 3 + c] += (error * 3) / 16
            below[e + c] += (error * 5) / 16
            below[e + 3 + c] += error / 16
          }
        }
      }
      if (diffuse) {
        ;[row, below] = [below, row]
        below.fill(0)
      }
    }
    return right < 0 ? undefined : { left, top, width: right - left + 1, height: bottom - top + 1 }
  }

  return {
    get size() { return out.length },
    get frames() { return frames },
    // `delay` is in hundredths of a second.
    add(pixels, delay) {
      const box = quantize(pixels)
      if (!box) {
        // Nothing moved. Show the previous frame for longer.
        held += delay
        out.setShort(delayAt, Math.min(65535, held))
        return
      }
      held = delay
      out.byte(0x21)
      out.byte(0xf9)
      out.byte(4)
      out.byte((1 << 2) | 1)
      delayAt = out.length
      out.short(delay)
      out.byte(clearIndex)
      out.byte(0)
      out.byte(0x2c)
      for (const value of [box.left, box.top, box.width, box.height]) out.short(value)
      out.byte(0)
      const part = new Uint8Array(box.width * box.height)
      for (let y = 0; y < box.height; y++) {
        const from = (box.top + y) * width + box.left
        part.set(indexes.subarray(from, from + box.width), y * box.width)
      }
      compress(out, part, Math.max(2, depth), table)
      frames++
    },
    finish() {
      out.byte(0x3b)
      return out.result()
    },
  }
}

const clamp = (n) => (n < 0 ? 0 : n > 255 ? 255 : Math.round(n))
