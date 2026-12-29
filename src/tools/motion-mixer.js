import { mix } from '../local/vendor/audio-buffer-utils/mix.js'
import { mixTrack, unpack, rate } from './motion-audio-model.js'

// Each buffer starts at the same time, with its own trim, volume and silence.
// Clip only after summing the lanes, so phase cancellation is independent of order.
export function combineTracks(buffers) {
  if (buffers.length <= 1) return buffers[0]
  const out = new AudioBuffer({
    length: buffers[0].length,
    numberOfChannels: Math.max(...buffers.map((b) => b.numberOfChannels)),
    sampleRate: rate,
  })
  for (const source of buffers) mix(out, source, (a, b) => a + b)
  for (let c = 0; c < out.numberOfChannels; c++) {
    const channel = out.getChannelData(c)
    for (let i = 0; i < out.length; i++) channel[i] = Math.max(-1, Math.min(1, channel[i]))
  }
  return out
}

// Reuse unchanged lanes while scrubbing or adjusting one track. Keep no
// references to deleted clips here. The editor controls the undo budget.
export function mixer() {
  let cache = new Map(), duration, output
  return (tracks, seconds) => {
    if (duration !== seconds) cache.clear()
    duration = seconds
    if (output && tracks.length === cache.size && tracks.every((track) => cache.has(track)))
      return output
    const next = new Map()
    const buffers = tracks.map((track) => {
      const lane = cache.get(track) || mixTrack(unpack(track.src), track, seconds)
      next.set(track, lane)
      return lane
    })
    cache = next
    return (output = combineTracks(buffers))
  }
}
