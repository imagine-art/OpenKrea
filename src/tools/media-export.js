// Keep the WebCodecs and container-specific details outside the editors.
// The only inputs are a canvas redraw callback, optional PCM, and a clock.
import * as MP4 from 'mp4-muxer'
import * as WebM from 'webm-muxer'

export const fps = 24
const micros = (seconds) => Math.round(seconds * 1e6)

function encodeSamples(encoder, audio, offset, size) {
  const { sampleRate, numberOfChannels } = audio
  const data = new Float32Array(numberOfChannels * size)
  for (let channel = 0; channel < numberOfChannels; channel++) {
    data.set(audio.getChannelData(channel).subarray(offset, offset + size), size * channel)
  }
  const chunk = new AudioData({
    format: 'f32-planar',
    sampleRate,
    numberOfChannels,
    numberOfFrames: size,
    data,
    timestamp: micros(offset / sampleRate),
  })
  try {
    encoder.encode(chunk)
  } finally {
    chunk.close()
  }
}

// webm-muxer ends the clip where its last frame starts. A three-second clip
// then reads as 2.96 s, and every following step would drop another frame.
function setLength(buffer, seconds) {
  const head = new Uint8Array(buffer, 0, Math.min(1024, buffer.byteLength))
  const at = head.findIndex((byte, i) => byte === 0x44 && head[i + 1] === 0x89 && head[i + 2] === 0x88)
  if (at > 0) new DataView(buffer).setFloat64(at + 3, seconds * 1000)
}

export async function encodeFrames({ canvas, total, format, signal, progress, draw, audio, frameRate = fps }) {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined')
    throw Error('Video encoding needs WebCodecs. Try a current version of Chrome.')
  signal.throwIfAborted()
  const webm = format === 'webm'
  const { width, height } = canvas
  if (!Number.isInteger(frameRate) || frameRate < 1 || frameRate > 120)
    throw Error('Choose a video frame rate up to 120 fps.')
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16)
  const level = blocks * frameRate > 983040 ? '34'
    : blocks > 8704 || blocks * frameRate > 522240 ? '33' : '2a'
  const { Muxer, ArrayBufferTarget } = webm ? WebM : MP4
  const videoConfig = {
    codec: webm ? 'vp09.00.10.08' : 'avc1.4200' + level,
    width,
    height,
    framerate: frameRate,
    bitrate: Math.max(1000000, Math.round(width * height * 4 * Math.sqrt(frameRate / fps))),
    ...(!webm && { avc: { format: 'avc' } }),
  }
  if (!(await VideoEncoder.isConfigSupported(videoConfig)).supported)
    throw Error('This browser cannot encode this format. Try a different output format or Chrome.')
  const track = audio && { sampleRate: audio.sampleRate, numberOfChannels: audio.numberOfChannels }
  const audioConfig = { ...track, codec: webm ? 'opus' : 'mp4a.40.2', bitrate: 128000 }
  if (
    audio &&
    (typeof AudioEncoder === 'undefined' ||
      typeof AudioData === 'undefined' ||
      !(await AudioEncoder.isConfigSupported(audioConfig)).supported)
  ) {
    throw Error(
      (webm ? 'Opus' : 'AAC') +
        ' audio encoding is unavailable. Choose ' +
        (webm ? 'MP4' : 'WebM') +
        ' or uncheck Include audio.',
    )
  }
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: webm ? 'V_VP9' : 'avc', width, height, frameRate },
    ...(audio && { audio: { ...track, codec: webm ? 'A_OPUS' : 'aac' } }),
    ...(!webm && { fastStart: 'in-memory' }),
    firstTimestampBehavior: 'offset',
  })
  let failure
  const error = (reason) => {
    failure ??= reason
  }
  function check() {
    signal.throwIfAborted()
    if (failure) throw failure
  }
  const output = (add) => {
    // Some audio encoders include a negative timestamp for encoder delay.
    // The muxers require nonnegative input even with firstTimestampBehavior.
    let shift
    return (chunk, metadata) => {
      try {
        shift ??= Math.max(0, -chunk.timestamp)
        if (!signal.aborted && !failure) add.call(muxer, chunk, metadata, chunk.timestamp + shift)
      } catch (e) {
        error(e)
      }
    }
  }
  let video, sound
  const close = () => {
    for (const encoder of [video, sound]) if (encoder && encoder.state !== 'closed') encoder.close()
  }
  signal.addEventListener('abort', close, { once: true })
  try {
    check()
    video = new VideoEncoder({ output: output(muxer.addVideoChunk), error })
    video.configure(videoConfig)
    if (audio) {
      sound = new AudioEncoder({ output: output(muxer.addAudioChunk), error })
      sound.configure(audioConfig)
    }
    const count = Math.max(1, Math.ceil(total * frameRate - 1e-7))
    let offset = 0
    for (let f = 0; f < count; f++) {
      check()
      const time = f / frameRate
      const end = Math.min(total, (f + 1) / frameRate)
      await draw(time)
      check()
      const frame = new VideoFrame(canvas, {
        timestamp: micros(time),
        duration: micros(end) - micros(time),
      })
      try {
        video.encode(frame, { keyFrame: f % (2 * frameRate) === 0 })
      } finally {
        frame.close()
      }
      if (sound) {
        const until = Math.min(audio.length, Math.round(end * audio.sampleRate))
        while (offset < until) {
          const size = Math.min(Math.round(audio.sampleRate * 0.02), until - offset)
          encodeSamples(sound, audio, offset, size)
          offset += size
        }
      }
      // Yield to cancellation and avoid queuing an entire movie in GPU memory.
      if (f % 6 === 0) {
        progress(Math.floor(((f + 1) * 100) / count))
        await new Promise((resolve) => setTimeout(resolve, 0))
      }
      while (video.encodeQueueSize > 5 || sound?.encodeQueueSize > 24) {
        check()
        await new Promise((resolve) => setTimeout(resolve, 4))
      }
    }
    await Promise.all([video.flush(), sound?.flush()])
    check()
    muxer.finalize()
    if (webm) setLength(target.buffer, total)
    return new Blob([target.buffer], { type: webm ? 'video/webm' : 'video/mp4' })
  } catch (e) {
    check()
    throw e
  } finally {
    signal.removeEventListener('abort', close)
    close()
  }
}
