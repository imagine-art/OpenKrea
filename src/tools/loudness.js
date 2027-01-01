// Measure programme loudness with ITU-R BS.1770-4 (the method behind LUFS and
// EBU R 128) and move a recording to a chosen level. Plain arrays in and out,
// so the same code runs in a worker and in Node tests.
export const ceiling = -1
const hopSeconds = 0.1
const headroom = 10 // Most dB the limiter may take off a peak before it is audible.
const decibels = (power) => 10 * Math.log10(power)
const linear = (db) => 10 ** (db / 20)
const loudnessOf = (power) => -0.691 + decibels(power)

// The standard lists coefficients for 48 kHz only. Derive them for other rates.
function kWeighting(rate) {
  let k = Math.tan((Math.PI * 1681.974450955533) / rate)
  let q = 0.7071752369554196
  const high = linear(3.999843853973347)
  const middle = high ** 0.4996667741545416
  let a0 = 1 + k / q + k * k
  const shelf = [
    (high + (middle * k) / q + k * k) / a0, (2 * (k * k - high)) / a0, (high - (middle * k) / q + k * k) / a0,
    (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0,
  ]
  k = Math.tan((Math.PI * 38.13547087602444) / rate)
  q = 0.5003270373238773
  a0 = 1 + k / q + k * k
  return [shelf, [1, -2, 1, (2 * (k * k - 1)) / a0, (1 - k / q + k * k) / a0]]
}

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

// Integrated loudness in LUFS. Silence and sounds under 0.4 seconds have none.
export function integratedLoudness(channels, rate) {
  const hop = Math.round(rate * hopSeconds)
  const hops = new Float64Array(Math.floor(channels[0].length / hop))
  const [[b0, b1, b2, a1, a2], [, , , c1, c2]] = kWeighting(rate)
  for (const samples of channels) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0
    for (let h = 0, i = 0; h < hops.length; h++) {
      let energy = 0
      for (const end = i + hop; i < end; i++) {
        const x = samples[i]
        const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        const z = y - 2 * y1 + y2 - c1 * z1 - c2 * z2
        x2 = x1; x1 = x; y2 = y1; y1 = y; z2 = z1; z1 = z
        energy += z * z
      }
      hops[h] += energy / hop
    }
  }
  // Blocks of 400 ms overlap by 75%. Quiet passages must not lower the result.
  let blocks = []
  for (let h = 3; h < hops.length; h++) blocks.push((hops[h - 3] + hops[h - 2] + hops[h - 1] + hops[h]) / 4)
  blocks = blocks.filter((power) => loudnessOf(power) > -70)
  if (!blocks.length) return -Infinity
  const gate = average(blocks) / 10
  return loudnessOf(average(blocks.filter((power) => power > gate)))
}

// A converter draws a curve through the samples, and it can rise above all of
// them. Look at three points between each pair with a windowed sinc.
const reach = 12
const between = [0.25, 0.5, 0.75].map((shift) => {
  const taps = Array.from({ length: 2 * reach }, (_, i) => {
    const x = i - reach + 1 - shift
    return (Math.sin(Math.PI * x) / (Math.PI * x)) * Math.cos((Math.PI * x) / (2 * reach)) ** 2
  })
  const sum = taps.reduce((total, tap) => total + tap, 0)
  return Float64Array.from(taps, (tap) => tap / sum)
})

// Report the highest level at or after each sample that passes the floor. Between
// samples the curve rarely doubles the level of its neighbors, so skip the rest.
function scanPeaks(samples, floor, report) {
  const { length } = samples
  const quiet = floor / 2
  let last = -Infinity
  for (let i = 0; i < length; i++) {
    for (let ahead = i ? i + 2 : 0; ahead <= i + 2; ahead++) if (Math.abs(samples[ahead]) > quiet) last = ahead
    if (last < i - 1) continue
    const first = i - reach + 1
    const inside = first >= 0 && i + reach < length
    let peak = Math.abs(samples[i])
    for (let b = 0; b < 3; b++) {
      const taps = between[b]
      let value = 0
      if (inside) for (let t = 0; t < 2 * reach; t++) value += taps[t] * samples[first + t]
      else for (let t = 0; t < 2 * reach; t++) value += taps[t] * (samples[first + t] || 0)
      peak = Math.max(peak, Math.abs(value))
    }
    if (peak > floor) report(i, peak)
  }
}

export function truePeak(channels) {
  let peak = 0
  for (const samples of channels) for (const value of samples) peak = Math.max(peak, Math.abs(value))
  const floor = peak
  if (floor) for (const samples of channels) scanPeaks(samples, floor, (_, value) => { peak = Math.max(peak, value) })
  return peak
}

// Turn the level down just before a peak and back up after it. Both channels
// share one gain, so the stereo picture stays in place.
function limit(channels, rate, gain, top) {
  const { length } = channels[0]
  const output = channels.map((samples) => samples.map((value) => value * gain))
  const needed = new Float32Array(length).fill(1)
  for (const samples of output)
    scanPeaks(samples, top, (i, peak) => {
      needed[i] = Math.min(needed[i], top / peak)
      if (i + 1 < length) needed[i + 1] = Math.min(needed[i + 1], top / peak)
    })
  const window = Math.max(1, Math.round(rate * 0.005))
  // The lowest gain needed within the next window, found with a monotonic queue.
  const queue = new Int32Array(length)
  const release = 1 - Math.exp(-1 / (rate * 0.08))
  const ramp = new Float32Array(length)
  let head = 0, tail = 0, next = 0, level = 1
  for (let i = 0; i < length; i++) {
    for (; next < Math.min(length, i + window); next++) {
      while (tail > head && needed[queue[tail - 1]] >= needed[next]) tail--
      queue[tail++] = next
    }
    while (queue[head] < i) head++
    level = Math.min(needed[queue[head]], level + (1 - level) * release)
    ramp[i] = level
  }
  // Averaging the last window turns each step down into a slope that ends at the peak.
  let sum = window * ramp[0]
  for (let i = 0; i < length; i++) {
    sum += ramp[i] - (i >= window ? ramp[i - window] : ramp[0])
    const amount = Math.min(1, sum / window)
    for (const samples of output) samples[i] *= amount
  }
  return output
}

export function measure(channels, rate) {
  return { loudness: integratedLoudness(channels, rate), peak: 2 * decibels(truePeak(channels)) }
}

export function matchLoudness(channels, rate, target) {
  const before = measure(channels, rate)
  if (!Number.isFinite(before.loudness))
    throw Error(channels[0].length < rate * 0.4
      ? 'Choose at least 0.4 seconds to match loudness.'
      : 'This selection is too quiet to match its loudness.')
  const most = ceiling + headroom - before.peak
  const wanted = target - before.loudness
  let gain = Math.min(wanted, most)
  let output
  for (let pass = 0; pass < 5; pass++) {
    output = before.peak + gain > ceiling
      ? limit(channels, rate, linear(gain), linear(ceiling - 0.1))
      : channels.map((samples) => samples.map((value) => value * linear(gain)))
    // Limiting lowers the loudness a little. Make up for it while there is room.
    const missing = target - integratedLoudness(output, rate)
    if (Math.abs(missing) < 0.05 || gain === most) break
    gain = Math.min(gain + missing, most)
  }
  let after = measure(output, rate)
  if (after.peak > ceiling) {
    const trim = linear(ceiling - after.peak)
    for (const samples of output) for (let i = 0; i < samples.length; i++) samples[i] *= trim
    after = measure(output, rate)
  }
  return { channels: output, before, after, reached: target - after.loudness < 0.5 }
}
