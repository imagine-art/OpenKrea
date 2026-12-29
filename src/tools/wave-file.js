import { stereo } from './surround.js'

export function wav(buffer, start, end, gain, fade) {
  const rate = buffer.sampleRate
  const inputs = stereo(buffer)
  const channels = inputs.length
  const first = Math.round(start * rate)
  const frames = Math.min(buffer.length, Math.round(end * rate)) - first
  if (first < 0 || frames < 1 || !Number.isFinite(frames))
    throw Error('Check the selection start and end.')
  const bytes = frames * channels * 2
  const data = new DataView(new ArrayBuffer(44 + bytes))
  function text(at, string) {
    for (const [index, letter] of [...string].entries())
      data.setUint8(at + index, letter.charCodeAt(0))
  }
  const u32 = (i, v) => data.setUint32(i, v, true),
    u16 = (i, v) => data.setUint16(i, v, true)
  text(0, 'RIFF')
  u32(4, 36 + bytes)
  text(8, 'WAVEfmt ')
  u32(16, 16)
  u16(20, 1)
  u16(22, channels)
  u32(24, rate)
  u32(28, rate * channels * 2)
  u16(32, channels * 2)
  u16(34, 16)
  text(36, 'data')
  u32(40, bytes)
  for (let i = 0; i < frames; i++) {
    const volume =
      gain * (fade ? Math.min(1, i / (rate * 0.1), (frames - 1 - i) / (rate * 0.1)) : 1)
    for (let j = 0; j < channels; j++)
      data.setInt16(
        44 + 2 * (i * channels + j),
        Math.max(-1, Math.min(1, inputs[j][first + i] * volume)) * 32767,
        true,
      )
  }
  return new Blob([data], { type: 'audio/wav' })
}
