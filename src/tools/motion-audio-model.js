// Store a canonical mono/stereo PCM recording so templates and JSON never reference a URL.
export const rate = 48000
export const maxDuration = 45
const prefix = 'data:audio/wav;base64,'
function assert(ok) {
  if (!ok) throw Error('Invalid audio in Motion project. Use an embedded OpenKrea recording.')
}
export function waveInfo(src) {
  assert(typeof src === 'string' && src.startsWith(prefix) && src.length < 11600000)
  const encoded = src.slice(prefix.length)
  assert(encoded.length >= 64 && encoded.length % 4 === 0 && /^[a-zA-Z0-9+/]+={0,2}$/.test(encoded))
  const header = atob(encoded.slice(0, 60))
  const bytes = new DataView(Uint8Array.from(header, (ch) => ch.charCodeAt(0)).buffer)
  const read = (i) => bytes.getUint32(i, true)
  const short = (i) => bytes.getUint16(i, true)
  const channels = short(22),
    length = read(40) / (2 * channels)
  assert(
    header.slice(0, 4) === 'RIFF' &&
      header.slice(8, 16) === 'WAVEfmt ' &&
      header.slice(36, 40) === 'data',
  )
  assert(
    read(16) === 16 &&
      short(20) === 1 &&
      short(34) === 16 &&
      (channels === 1 || channels === 2) &&
      read(24) === rate,
  )
  assert(
    read(28) === rate * channels * 2 && short(32) === channels * 2 && read(4) === read(40) + 36,
  )
  const padding = encoded.endsWith('==') ? 2 : encoded.endsWith('=') ? 1 : 0
  assert((encoded.length * 3) / 4 - padding === 44 + read(40))
  assert(Number.isInteger(length) && length >= rate * 0.01 && length <= rate * maxDuration)
  return { length, channels, duration: length / rate }
}
export function parseTrack(track, seconds) {
  assert(track && typeof track.name === 'string' && track.name.length <= 100)
  const { name, src, start, end, offset, volume } = track
  const { duration } = waveInfo(src)
  assert([start, end, offset, volume].every(Number.isFinite))
  assert(start >= 0 && start < end && end <= duration && end - start >= 0.0099)
  assert(offset >= 0 && offset <= seconds - 0.01 && volume >= 0 && volume <= 200)
  const clean = { name, src, start, end, offset, volume }
  for (const key of ['fadeIn', 'fadeOut']) {
    const value = track[key]
    if (value === undefined) continue
    assert(Number.isFinite(value) && value >= 0 && value <= maxDuration)
    if (value) clean[key] = value
  }
  return clean
}
export function unpack(src) {
  const { length, channels } = waveInfo(src)
  const buffer = new AudioBuffer({ sampleRate: rate, numberOfChannels: channels, length })
  const pcm = new DataView(
    Uint8Array.from(atob(src.slice(prefix.length)), (x) => x.charCodeAt(0)).buffer,
  )
  for (let c = 0; c < channels; c++) {
    const out = buffer.getChannelData(c)
    for (let i = 0; i < length; i++)
      out[i] = pcm.getInt16(44 + 2 * (i * channels + c), true) / 32768
  }
  return buffer
}
export function mixChannel(source, dest, track, clip = true) {
  const first = Math.round(track.start * rate)
  const start = Math.round(track.offset * rate)
  const count = Math.min(
    Math.round(track.end * rate) - first,
    source.length - first,
    dest.length - start,
  )
  // Anchor both ramps to the audible section, even when the timeline cuts it short.
  const attack = Math.round((track.fadeIn || 0) * rate)
  const release = Math.round((track.fadeOut || 0) * rate)
  for (let i = 0; i < count; i++) {
    const gain = Math.min(1, attack ? i / attack : 1, release ? (count - 1 - i) / release : 1)
    const sample = (source[first + i] * track.volume * gain) / 100
    dest[start + i] = clip ? Math.max(-1, Math.min(1, sample)) : sample
  }
}
export function mixTrack(buffer, track, seconds, clip = true) {
  const out = new AudioBuffer({
    sampleRate: rate,
    numberOfChannels: buffer.numberOfChannels,
    length: seconds * rate,
  })
  for (let c = 0; c < buffer.numberOfChannels; c++)
    mixChannel(buffer.getChannelData(c), out.getChannelData(c), track, clip)
  return out
}

export const maxTracks = 4
export function soundtrack(project) {
  return project.audio ? [project.audio, ...(project.extraAudio || [])] : []
}

// Keep the original single-track project format when possible. An edit always
// replaces the array so that undo never mutates the previous mix.
export function assignTracks(project, tracks) {
  if (tracks.length > maxTracks) throw Error('Use up to four audio tracks.')
  if (tracks.length) project.audio = tracks[0]
  else delete project.audio
  if (tracks.length > 1) project.extraAudio = tracks.slice(1)
  else delete project.extraAudio
}

export function parseSoundtrack(project) {
  const extra = project.extraAudio
  if (
    extra !== undefined &&
    (!Array.isArray(extra) || extra.length >= maxTracks || !project.audio)
  ) throw Error('Invalid audio tracks in the project.')
  if (project.audio === undefined) return {}
  const result = {}
  assignTracks(result, [project.audio, ...(extra || [])].map((item) => parseTrack(item, project.seconds)))
  return result
}
