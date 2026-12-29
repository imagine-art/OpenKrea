import { surface } from './references.js'

// Interpolate across masked runs horizontally and vertically. Shorter spans get
// more weight so the nearest intact edges dominate. Works best on plain areas.
export function interpolate(data, mask, w, h) {
  const output = new Uint8ClampedArray(data)
  const weights = new Float32Array(w * h)
  function scan(start, step, count) {
    let i = 0
    while (i < count) {
      if (!mask[4 * (start + i * step) + 3]) {
        i++
        continue
      }
      const first = i
      while (i < count && mask[4 * (start + i * step) + 3]) i++
      if (first === 0 && i === count) continue
      const left = 4 * (start + (first ? first - 1 : i) * step)
      const right = 4 * (start + (i === count ? first - 1 : i) * step)
      const weight = 1 / (i - first + 1)
      for (let j = first; j < i; j++) {
        const index = start + j * step
        const blend = (j - first + 1) * weight
        const previous = weights[index]
        for (let c = 0; c < 4; c++) {
          const value = data[left + c] * (1 - blend) + data[right + c] * blend
          output[4 * index + c] =
            (value * weight + output[4 * index + c] * previous) / (weight + previous)
        }
        weights[index] += weight
      }
    }
  }
  for (let y = 0; y < h; y++) scan(y * w, 1, w)
  for (let x = 0; x < w; x++) scan(x, w, h)
  if (!weights.some(Boolean)) throw Error('Leave some background unselected for healing.')
  return output
}

export function changeRegion(original, mask, effect, amount, color, generated) {
  const { width: w, height: h } = original
  const layer = surface(w, h)
  const ctx = layer.getContext('2d')
  if (generated) ctx.drawImage(generated, 0, 0, w, h)
  else if (effect === 'Heal') {
    const data = original.getContext('2d').getImageData(0, 0, w, h)
    const alpha = mask.getContext('2d').getImageData(0, 0, w, h).data
    data.data.set(interpolate(data.data, alpha, w, h))
    ctx.putImageData(data, 0, 0)
  } else if (effect === 'Pixelate') {
    const factor = Math.max(2, Math.round(amount / 2))
    const small = surface(Math.max(1, Math.round(w / factor)), Math.max(1, Math.round(h / factor)))
    small.getContext('2d').drawImage(original, 0, 0, small.width, small.height)
    ctx.imageSmoothingEnabled = false
    ctx.drawImage(small, 0, 0, w, h)
  } else if (effect === 'Tint') {
    ctx.drawImage(original, 0, 0)
    ctx.globalCompositeOperation = 'color'
    ctx.globalAlpha = amount / 100
    ctx.fillStyle = color
    ctx.fillRect(0, 0, w, h)
    ctx.globalAlpha = 1
  } else {
    ctx.filter = effect === 'Blur' ? 'blur(' + amount / 4 + 'px)' : 'grayscale(' + amount + '%)'
    ctx.drawImage(original, 0, 0)
    ctx.filter = 'none'
  }
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(mask, 0, 0)
  const result = surface(w, h)
  const output = result.getContext('2d')
  output.drawImage(original, 0, 0)
  output.drawImage(layer, 0, 0)
  return result
}
