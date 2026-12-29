// Lanczos-3 enlargement and an unsharp mask on RGBA pixels.
export type Pixels = { data: Uint8ClampedArray; width: number; height: number }

const lanczos = (x: number) => {
  if (x === 0) return 1
  if (Math.abs(x) >= 3) return 0
  const p = Math.PI * x
  return (3 * Math.sin(p) * Math.sin(p / 3)) / (p * p)
}

/** For each output position, the source positions that feed it and their weights. */
function weights(from: number, to: number) {
  const ratio = from / to
  return Array.from({ length: to }, (_, i) => {
    const centre = (i + 0.5) * ratio - 0.5
    const taps: [number, number][] = []
    let total = 0
    for (let j = Math.floor(centre) - 2; j <= Math.floor(centre) + 3; j++) {
      const w = lanczos(j - centre)
      taps.push([Math.min(from - 1, Math.max(0, j)), w])
      total += w
    }
    return taps.map(([j, w]): [number, number] => [j, w / total])
  })
}

export function enlarge({ data, width, height }: Pixels, factor: number): Pixels {
  const outW = width * factor
  const outH = height * factor
  // Horizontal pass into floats so rounding happens only once.
  const mid = new Float32Array(outW * height * 4)
  const across = weights(width, outW)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < outW; x++)
      for (const [sx, w] of across[x])
        for (let c = 0; c < 4; c++) mid[(y * outW + x) * 4 + c] += data[(y * width + sx) * 4 + c] * w
  const out = new Uint8ClampedArray(outW * outH * 4)
  const down = weights(height, outH)
  const row = new Float32Array(outW * 4)
  for (let y = 0; y < outH; y++) {
    row.fill(0)
    for (const [sy, w] of down[y]) for (let i = 0; i < outW * 4; i++) row[i] += mid[sy * outW * 4 + i] * w
    out.set(row, y * outW * 4)
  }
  return { data: out, width: outW, height: outH }
}

/** Boosts the difference between each pixel and its neighbours. `amount` 0 changes nothing. */
export function sharpen({ data, width, height }: Pixels, amount: number): Pixels {
  const out = data.slice()
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) {
        const at = (dx: number, dy: number) =>
          data[(Math.min(height - 1, Math.max(0, y + dy)) * width + Math.min(width - 1, Math.max(0, x + dx))) * 4 + c]
        const here = at(0, 0)
        const around = (at(-1, 0) + at(1, 0) + at(0, -1) + at(0, 1)) / 4
        out[(y * width + x) * 4 + c] = here + (here - around) * amount
      }
  return { data: out, width, height }
}
