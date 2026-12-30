// Timing, dimensions and limits for GIF Maker. This file runs without a DOM.
export const maxFrames = 600
export const maxSeconds = 30
export const maxPictures = 60

const directions = {
  forward: (items) => items,
  reverse: (items) => [...items].reverse(),
  // The two ends are shown once, so that the turn does not pause.
  bounce: (items) => [...items, ...items.slice(1, -1).reverse()],
}

// Times are in seconds and delays in hundredths of a second. Rounding every
// delay on its own would make a long GIF drift away from the clip.
export function clipPlan({ start, end, rate, speed, direction }) {
  const count = Math.max(1, Math.round(((end - start) / speed) * rate))
  const times = Array.from({ length: count }, (_, i) => start + (i * speed) / rate)
  return directions[direction](times).map((time, i) => ({
    time, delay: Math.round(((i + 1) * 100) / rate) - Math.round((i * 100) / rate),
  }))
}

export const picturePlan = (count, { seconds, direction }) =>
  directions[direction]([...Array(count).keys()]).map((picture) => ({ picture, delay: Math.round(seconds * 100) }))

export function checkClip({ start, end }, duration) {
  if (!(start >= 0 && end > start && end <= duration + 0.01)) throw Error('End must be after start and inside the clip.')
  if (end - start > maxSeconds + 0.001) throw Error('Choose up to ' + maxSeconds + ' seconds.')
}

export function checkPlan(plan) {
  if (plan.length > maxFrames)
    throw Error('This GIF would have ' + plan.length + ' frames. The limit is ' + maxFrames + '. Shorten the clip or lower the frame rate.')
}

// The centered part of the source to use, and the GIF size. Pictures are never enlarged.
export function frameSize(source, ratio, width) {
  const shape = ratio === 'source' ? source.width / source.height : +ratio
  const crop = source.width / source.height > shape
    ? { width: source.height * shape, height: source.height }
    : { width: source.width, height: source.width / shape }
  const w = Math.max(1, Math.round(Math.min(width, crop.width)))
  return { width: w, height: Math.max(1, Math.round(w / shape)) }
}

// The width to try after a result of `size` bytes went over `limit`.
export function smallerWidth(width, size, limit) {
  const next = Math.floor(width * Math.min(0.9, Math.sqrt(limit / size) * 0.95))
  if (next < 48) throw Error('This does not fit in the largest file. Shorten the clip, lower the frame rate or raise the limit.')
  return next
}

// Up to 16 frames across the animation decide the palette.
export const sampleFrames = (plan) => {
  const count = Math.min(16, plan.length)
  return [...new Set(Array.from({ length: count }, (_, i) => Math.floor(((i + 0.5) * plan.length) / count)))]
}
