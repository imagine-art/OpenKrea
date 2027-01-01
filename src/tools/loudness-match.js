import { stereo } from './surround.js'

export const loudnessTargets = {
  streaming: ['Music and video streaming · −14 LUFS', -14],
  podcast: ['Podcast and voice · −16 LUFS', -16],
  broadcast: ['Broadcast, EBU R 128 · −23 LUFS', -23],
}
export const loudnessOptions = '<option value="">Keep as it is</option>' +
  Object.entries(loudnessTargets).map(([id, [label]]) => `<option value="${id}">${label}</option>`).join('')
// Drafts can come from an earlier version or hold a target that no longer exists.
export const loudnessChoice = (id) => (Object.hasOwn(loudnessTargets, id ?? '') ? id : '')
const longest = 600

function run(channels, rate, target, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./loudness-worker.js', import.meta.url), { type: 'module' })
    const finish = (settle, value) => {
      worker.terminate()
      signal.removeEventListener('abort', cancel)
      settle(value)
    }
    const cancel = () => finish(reject, signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    worker.onerror = () => finish(reject, Error('Could not measure this sound. Try a shorter selection.'))
    worker.onmessage = ({ data }) => data.error ? finish(reject, Error(data.error)) : finish(resolve, data.result)
    worker.postMessage({ channels, rate, target }, channels.map((samples) => samples.buffer))
  })
}

// Copy the range, because the worker takes ownership of what it receives.
function range(buffer, from, to, fade, volume = 1) {
  const rate = buffer.sampleRate
  const first = Math.round(from * rate)
  const last = Math.min(buffer.length, Math.round(to * rate))
  if (last - first > longest * rate) throw Error('Trim the selection to ten minutes or less to measure loudness.')
  const channels = stereo(buffer).map((samples) => samples.slice(first, last))
  for (const samples of channels)
    for (let i = 0; i < samples.length; i++)
      samples[i] *= volume * (fade ? Math.min(1, i / (rate * 0.1), (samples.length - 1 - i) / (rate * 0.1)) : 1)
  return channels
}

const number = (value) => value.toFixed(1).replace('-', '−')
const level = ({ loudness, peak }) => number(loudness) + ' LUFS · peak ' + number(peak) + ' dBTP'

export async function readLoudness(buffer, from, to, fade, volume, signal) {
  const { before } = await run(range(buffer, from, to, fade, volume), buffer.sampleRate, undefined, signal)
  if (!Number.isFinite(before.loudness)) throw Error('This selection is too quiet or too short to measure.')
  return 'Loudness ' + level(before) + '.'
}

// Return something wav() and the video encoder can read like an AudioBuffer.
export async function applyLoudness(buffer, from, to, fade, id, signal) {
  const rate = buffer.sampleRate
  const { channels, before, after, reached } = await run(range(buffer, from, to, fade), rate, loudnessTargets[id][1], signal)
  return {
    sampleRate: rate, numberOfChannels: channels.length, length: channels[0].length,
    duration: channels[0].length / rate, getChannelData: (channel) => channels[channel],
    summary: 'Loudness ' + number(before.loudness) + ' → ' + level(after) + '.' +
      (reached ? '' : ' Going louder would squash the loudest moments.'),
  }
}
