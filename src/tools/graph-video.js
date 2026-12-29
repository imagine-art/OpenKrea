// Workflow video cards reuse the editor's seek, sound decoding and export pipeline.
import { readMovie, readSound } from './movie-reader.js'
import { surface } from './references.js'
import { encodeFrames, fps } from './media-export.js'

function inspect(reader) {
  const { videoWidth: w, videoHeight: h } = reader.video
  if (Math.max(w, h) > 1920 || reader.duration > 45)
    throw Error('Use clips up to 45 seconds and 1920 pixels on the longest edge.')
}

export async function clipFile(file, signal) {
  const type = file?.type.split(';')[0]
  if (!['video/mp4', 'video/webm'].includes(type) || file.size > 40000000)
    throw Error('Choose an MP4 or WebM up to 40 MB.')
  const blob = file.slice(0, file.size, type)
  const reader = await readMovie(blob, signal)
  try {
    inspect(reader)
    return blob
  } finally {
    reader.close()
  }
}

function joinSound(parts, total) {
  if (!parts.some((part) => part.audio)) return
  const rate = 48000
  const joined = new AudioBuffer({
    length: Math.max(1, Math.round(total * rate)),
    numberOfChannels: 2,
    sampleRate: rate,
  })
  for (const { audio, offset } of parts) {
    if (!audio) continue
    for (let channel = 0; channel < 2; channel++) {
      const data = audio.getChannelData(Math.min(channel, audio.numberOfChannels - 1))
      joined.copyToChannel(data, channel, Math.round(offset * rate))
    }
  }
  return joined
}

export async function cutClips(n, inputs, signal, progress) {
  const parts = []
  try {
    let total = 0
    for (const blob of inputs) {
      signal.throwIfAborted()
      const reader = await readMovie(blob, signal)
      const start = n.type === 'trim' ? (n.from / 100) * reader.duration : 0
      const end = n.type === 'trim' ? (n.to / 100) * reader.duration : reader.duration
      const part = { reader, start, end, offset: total }
      parts.push(part)
      inspect(reader)
      if (n.type === 'frame') {
        const { video } = reader
        const image = surface(video.videoWidth, video.videoHeight)
        const time = Math.min(
          (reader.duration * parseInt(n.value, 10)) / 100,
          Math.max(0, reader.duration - 0.5 / fps),
        )
        image.getContext('2d').drawImage(await reader.seek(time), 0, 0)
        return image
      }
      total += end - start
      if (total > 45) throw Error('Trim the clips to a combined duration of 45 seconds or less.')
      if (end - start < 1 / fps) throw Error('Leave at least one frame in each trimmed clip.')
      part.audio = await readSound(reader.video, blob, { start, end }, signal)
    }
    const { videoWidth, videoHeight } = parts[0].reader.video
    const scale = Math.min(1, 1280 / Math.max(videoWidth, videoHeight))
    const even = (n) => Math.max(2, 2 * Math.round((n * scale) / 2))
    const width = even(videoWidth),
      height = even(videoHeight)
    const canvas = surface(width, height)
    const context = canvas.getContext('2d')
    return await encodeFrames({
      canvas,
      total,
      signal,
      progress,
      format: n.value.toLowerCase(),
      audio: joinSound(parts, total),
      draw: async (time) => {
        const part = parts.length === 2 && time >= parts[1].offset ? parts[1] : parts[0]
        const frame = await part.reader.seek(part.start + time - part.offset)
        const scale = Math.min(width / frame.videoWidth, height / frame.videoHeight)
        const w = frame.videoWidth * scale,
          h = frame.videoHeight * scale
        context.fillStyle = 'black'
        context.fillRect(0, 0, width, height)
        context.drawImage(frame, (width - w) / 2, (height - h) / 2, w, h)
      },
    })
  } finally {
    for (const part of parts) part.reader.close()
  }
}
