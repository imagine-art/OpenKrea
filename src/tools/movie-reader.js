import { stereo } from './surround.js'

// The browser decodes the same local file for the scrubber and for export.
// A separate element keeps rendering independent of playback and seeks.
function waitFor(video, event, signal, start) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const controller = new AbortController()
    const options = { signal: controller.signal, once: true }
    const timeout = setTimeout(
      () => done(Error('Reading this frame took too long. Try another clip.')),
      20000,
    )
    function done(error) {
      clearTimeout(timeout)
      controller.abort()
      if (error) reject(error)
      else resolve()
    }
    signal.addEventListener('abort', () => done(signal.reason), options)
    video.addEventListener(event, () => done(), options)
    video.addEventListener(
      'error',
      () => done(Error('Your browser cannot play this codec. Try another video.')),
      options,
    )
    try {
      start()
    } catch (error) {
      done(error)
    }
  })
}

export async function readMovie(file, signal) {
  const video = document.createElement('video')
  const url = URL.createObjectURL(file)
  video.muted = true
  video.playsInline = true
  video.preload = 'auto'
  function close() {
    video.removeAttribute('src')
    video.load()
    URL.revokeObjectURL(url)
  }
  // Chrome can report loadeddata at t=0 before the MP4 decoder has made
  // that frame drawable. The first read always waits for an explicit seek.
  let initial = true
  async function seek(time) {
    signal.throwIfAborted()
    if (initial || video.currentTime !== time || video.seeking)
      await waitFor(video, 'seeked', signal, () => {
        video.currentTime = time
      })
    initial = false
    return video
  }
  try {
    await waitFor(video, 'loadeddata', signal, () => {
      video.src = url
    })
    if (!video.videoWidth) throw Error('Choose a clip with a video track.')
    // MediaRecorder WebM files can omit duration. Let the demuxer seek to EOF.
    if (!Number.isFinite(video.duration)) {
      await seek(Number.MAX_SAFE_INTEGER)
      await seek(0)
    }
    if (!(video.duration > 0 && Number.isFinite(video.duration)))
      throw Error('This video has no readable duration.')
    return { duration: video.duration, video, seek, close }
  } catch (e) {
    close()
    throw e
  }
}

function hasSound(video) {
  if (video.audioTracks) return video.audioTracks.length > 0
  if (typeof video.mozHasAudio === 'boolean') return video.mozHasAudio
  if (video.webkitAudioDecodedByteCount > 0) return true
  if (!video.captureStream) return undefined
  // This stream comes from our own local video element, never a microphone.
  try {
    const stream = video.captureStream()
    const present = stream.getAudioTracks().length > 0
    stream.getTracks().forEach((track) => track.stop())
    return present
  } catch {
    return undefined
  }
}

export async function readSound(video, file, { start, end, mute, speed = 1, repeats = 1 }, signal) {
  if (mute) return undefined
  const present = hasSound(video)
  if (present === false) return undefined
  const rate = 48000
  const context = new OfflineAudioContext(2, 1, rate)
  const bytes = await file.arrayBuffer()
  signal.throwIfAborted()
  let decoded
  try {
    decoded = await context.decodeAudioData(bytes)
  } catch {
    throw Error('Cannot read this soundtrack. Choose a compatible file or select Mute.')
  }
  signal.throwIfAborted()
  const offset = Math.round(start * rate)
  const frames = Math.max(1, Math.round((end - start) * rate))
  const channels = stereo(decoded)
  const audio = new AudioBuffer({
    numberOfChannels: channels.length,
    length: frames,
    sampleRate: rate,
  })
  for (const [i, samples] of channels.entries())
    audio.copyToChannel(samples.subarray(offset, offset + frames), i)
  if (speed === 1 && repeats === 1) return audio
  // Match preview playbackRate with preservesPitch off. One continuous PCM
  // timeline avoids an extra encoder delay at every loop point.
  const length = Math.max(1, Math.round(((end - start) * repeats * rate) / speed))
  const mix = new OfflineAudioContext(channels.length, length, rate)
  const source = mix.createBufferSource()
  source.buffer = audio
  source.loop = repeats > 1
  source.playbackRate.value = speed
  source.connect(mix.destination)
  source.start()
  const rendered = await mix.startRendering()
  signal.throwIfAborted()
  return rendered
}
