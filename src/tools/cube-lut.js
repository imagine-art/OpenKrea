const clamp = (n) => Math.max(0, Math.min(1, n))

export function parseCube(text) {
  let size = 0
  const values = []
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const parts = line.split(/\s+/)
    if (parts[0] === 'LUT_3D_SIZE') size = Number(parts[1])
    else if (parts.length === 3 && parts.every((part) => Number.isFinite(+part)))
      values.push(parts.map(Number))
  }
  if (!Number.isInteger(size) || size < 2 || values.length !== size ** 3)
    throw Error('The .cube file must contain a complete 3D LUT.')
  return { size, values }
}

export function sampleCube(lut, red, green, blue) {
  const { size, values } = lut
  const scale = size - 1
  const x = clamp(red) * scale, y = clamp(green) * scale, z = clamp(blue) * scale
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z)
  const x1 = Math.min(scale, x0 + 1), y1 = Math.min(scale, y0 + 1), z1 = Math.min(scale, z0 + 1)
  const tx = x - x0, ty = y - y0, tz = z - z0
  // .cube stores blue as the fastest-changing coordinate, then green, then red.
  const at = (ix, iy, iz) => values[iz + iy * size + ix * size * size]
  const out = [0, 0, 0]
  for (let c = 0; c < 3; c++) {
    const a = at(x0, y0, z0)[c] * (1 - tx) + at(x1, y0, z0)[c] * tx
    const b = at(x0, y1, z0)[c] * (1 - tx) + at(x1, y1, z0)[c] * tx
    const d = at(x0, y0, z1)[c] * (1 - tx) + at(x1, y0, z1)[c] * tx
    const e = at(x0, y1, z1)[c] * (1 - tx) + at(x1, y1, z1)[c] * tx
    out[c] = (a * (1 - ty) + b * ty) * (1 - tz) + (d * (1 - ty) + e * ty) * tz
  }
  return out
}

export function applyCube(data, lut, intensity = 1) {
  const amount = clamp(intensity)
  for (let i = 0; i < data.length; i += 4) {
    const result = sampleCube(lut, data[i] / 255, data[i + 1] / 255, data[i + 2] / 255)
    for (let c = 0; c < 3; c++) data[i + c] = Math.round(255 * (data[i + c] / 255 * (1 - amount) + result[c] * amount))
  }
  return data
}
