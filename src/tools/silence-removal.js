const toLinear = (db) => 10 ** (db / 20)

export function detectSilence(samples, sampleRate, { thresholdDb = -40, minDuration = 0.35 } = {}) {
  if (!sampleRate || !samples?.length) return []
  const threshold = toLinear(thresholdDb)
  const ranges = []
  let start = null
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) <= threshold) {
      if (start === null) start = i
    } else if (start !== null) {
      if ((i - start) / sampleRate >= minDuration) ranges.push({ start: start / sampleRate, end: i / sampleRate })
      start = null
    }
  }
  if (start !== null && (samples.length - start) / sampleRate >= minDuration)
    ranges.push({ start: start / sampleRate, end: samples.length / sampleRate })
  return ranges
}

export function keepRanges(duration, silentRanges, { padding = 0.08, keep = new Set() } = {}) {
  const removed = silentRanges.filter((_, index) => !keep.has(index))
  const cuts = removed
    .map(({ start, end }) => ({ start: Math.max(0, start + padding), end: Math.min(duration, end - padding) }))
    .filter(({ start, end }) => end > start)
  const output = []
  let cursor = 0
  for (const cut of cuts.sort((a, b) => a.start - b.start)) {
    if (cut.start > cursor) output.push({ start: cursor, end: cut.start })
    cursor = Math.max(cursor, cut.end)
  }
  if (cursor < duration) output.push({ start: cursor, end: duration })
  return output
}

export function mapTime(time, ranges) {
  let output = 0
  for (const range of ranges) {
    if (time < range.start) return output
    if (time <= range.end) return output + time - range.start
    output += range.end - range.start
  }
  return output
}
