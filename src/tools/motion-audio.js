import './motion-audio.css'
import WaveSurfer from 'wavesurfer.js'
import { wav } from './wave-file.js'
import { maxDuration, rate, mixTrack, unpack } from './motion-audio-model.js'

function asData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Could not read recording.'))
    reader.readAsDataURL(blob)
  })
}

export async function makeTrack(file, name) {
  if (file.size > 40000000) throw Error('Choose an audio file under 40 MB.')
  const decoder = new OfflineAudioContext(2, 1, rate)
  let buffer
  try {
    buffer = await decoder.decodeAudioData(await file.arrayBuffer())
  } catch {
    throw Error('Cannot decode this recording. Try a WAV file.')
  }
  if (buffer.duration > maxDuration || buffer.duration < 0.01)
    throw Error('Use 0.01–45 seconds of sound. Trim longer recordings in Audio.')
  const src = await asData(wav(buffer, 0, buffer.duration, 1, false))
  return {
    src,
    name: name.slice(0, 100),
    offset: 0,
    start: 0,
    end: Math.floor(buffer.duration * 100) / 100,
    volume: 100,
  }
}

// One rendered buffer drives the timeline, live audio clock, WAV and both movie exports.
export function audioLane({
  host,
  signal,
  stop,
  seek,
  commit,
  task,
  note,
  save,
  medium = 'video',
}) {
  host.innerHTML = `<div class="laneToolbar">
    <b>Audio</b><span class="laneTitle">One track · Up to 45 s</span>
    <input type="file" hidden accept="audio/*" aria-label="Audio recording">
    <button data-add-audio>Add audio</button><button data-record>Record</button>
  </div>
  <div class="laneEdit" hidden>
    <div class="laneTrack"><span>Soundtrack</span><div class="laneWave" aria-label="Audio waveform"></div></div>
    <div class="laneFields">
      <label>In (s)<input type="number" step="0.01" min="0" aria-label="Audio in"></label>
      <label>Out (s)<input type="number" step="0.01" min="0.01" aria-label="Audio out"></label>
      <label>Offset (s)<input type="number" step="0.01" min="0" aria-label="Audio offset"></label>
      <label>Volume <span><input type="range" min="0" max="200" aria-label="Audio volume"><output></output></span></label>
      <label>Fade in (s)<input type="number" step="0.01" min="0" max="${maxDuration}" aria-label="Audio fade in"></label>
      <label>Fade out (s)<input type="number" step="0.01" min="0" max="${maxDuration}" aria-label="Audio fade out"></label>
    </div>
    <div class="laneToolbar">
      <small></small><button data-audio-wav>Mix WAV</button><button data-remove-audio>Remove audio</button>
    </div>
  </div>
  <dialog class="laneRecorder" aria-label="Microphone">
    <h2>Record audio</h2><p>Waiting for microphone access…</p>
    <small>Record up to 30 seconds on this device. Using the take replaces only the selected track.</small>
    <div class="row"><button data-discard>Discard</button><button data-use class="primary" disabled>Stop and use</button></div>
  </dialog>`
  const $ = (s) => host.querySelector(s),
    picker = $('[type=file]'),
    panel = $('.laneEdit')
  const fields = [...host.querySelectorAll('.laneFields input')]
  const [start, end, offset, volume, fadeIn, fadeOut] = fields
  let track,
    seconds,
    buffer,
    mix,
    wave,
    waveFrame,
    context,
    playing,
    session,
    previewId = 0,
    position = 0
  const draw = () => {
    if (!mix) return
    if (!wave) {
      wave = WaveSurfer.create({
        container: $('.laneWave'),
        height: 48,
        barWidth: 2,
        barGap: 1,
        waveColor: '#74cab8',
        progressColor: '#d7fff3',
        cursorColor: '#fff',
        normalize: false,
      })
      wave.on('interaction', (value) => seek((value * 1000) / seconds))
      wave.on('ready', () => wave?.setTime((position * seconds) / 1000))
    }
    const peaks = Array.from({ length: mix.numberOfChannels }, (_, i) => mix.getChannelData(i))
    wave.load('', peaks, seconds).catch((e) => {
      if (e.name !== 'AbortError' && !signal.aborted) note('Could not show waveform.')
    })
  }
  function sync(next, length) {
    if (track === next && length === seconds) return
    cancelAnimationFrame(waveFrame)
    if (next && next.src !== track?.src) buffer = unpack(next.src)
    track = next
    seconds = length
    panel.hidden = !track
    $('[data-add-audio]').textContent = track ? 'Replace audio' : 'Add audio'
    $('.laneTitle').textContent = track?.name || 'One track · Up to 45 s'
    if (!track) {
      wave?.destroy()
      buffer = mix = wave = undefined
      return
    }
    mix = mixTrack(buffer, track, seconds)
    start.max = (track.end - 0.01).toFixed(2)
    end.min = (track.start + 0.01).toFixed(2)
    end.max = (Math.floor(buffer.duration * 100) / 100).toFixed(2)
    offset.max = (seconds - 0.01).toFixed(2)
    start.value = track.start
    end.value = track.end
    offset.value = track.offset
    volume.value = track.volume
    fadeIn.value = track.fadeIn ?? 0
    fadeOut.value = track.fadeOut ?? 0
    $('output').textContent = track.volume + '%'
    const used = Math.min(seconds - track.offset, track.end - track.start)
    $('small').textContent =
      used.toFixed(2) +
      ' s in ' +
      medium +
      (used + 0.0001 < track.end - track.start ? ' · Clipped at end' : '')
    waveFrame = requestAnimationFrame(draw)
  }
  function edit(target) {
    const values = fields.map((el) => el.valueAsNumber)
    const [a, b, o, v, attack, release] = values
    if (
      !values.every(Number.isFinite) ||
      !fadeIn.checkValidity() ||
      !fadeOut.checkValidity() ||
      a < 0 ||
      b - a < 0.0099 ||
      b > buffer.duration ||
      o < 0 ||
      o > seconds - 0.01 ||
      v < 0 ||
      v > 200
    ) {
      start.value = track.start
      end.value = track.end
      offset.value = track.offset
      fadeIn.value = track.fadeIn ?? 0
      fadeOut.value = track.fadeOut ?? 0
      return note(
        'Check the audio range, offset and fades (0–45 s). The selected sound must start inside the ' +
          medium +
          '.',
      )
    }
    const next = { ...track, start: a, end: b, offset: o, volume: v }
    if (attack) next.fadeIn = attack
    else delete next.fadeIn
    if (release) next.fadeOut = release
    else delete next.fadeOut
    commit(next, target)
  }
  for (const input of [start, end, offset, fadeIn, fadeOut]) input.onchange = () => edit()
  volume.oninput = () => edit(volume)
  $('[data-add-audio]').onclick = () => {
    stop()
    picker.click()
  }
  picker.onchange = () => {
    const file = picker.files[0]
    picker.value = ''
    if (file) attach(file, file.name)
  }
  $('[data-remove-audio]').onclick = () => commit()
  $('[data-audio-wav]').onclick = () => save(wav(mix, 0, mix.duration, 1, false), 'motion-mix.wav')
  function attach(file, name) {
    return task(async () => {
      note('Reading audio…')
      const item = await makeTrack(file, name)
      if (!signal.aborted) commit(item)
    })
  }
  const modal = $('.laneRecorder')
  const status = $('p')
  function finish(use) {
    const take = session
    if (!take) return
    session = null
    clearInterval(take.timer)
    take.keep = use
    if (take.recorder?.state === 'recording') take.recorder.stop()
    take.stream?.getTracks().forEach((t) => t.stop())
    modal.close()
  }
  $('[data-use]').onclick = () => finish(true)
  $('[data-discard]').onclick = () => finish(false)
  modal.oncancel = () => finish(false)
  $('[data-record]').onclick = async () => {
    stop()
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      return note('Microphone recording unavailable. Add an audio file instead.')
    const take = (session = {})
    status.textContent = 'Waiting for microphone access…'
    $('[data-use]').disabled = true
    modal.showModal()
    try {
      const stream = (take.stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false,
      }))
      if (signal.aborted || session !== take) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const chunks = []
      const recorder = (take.recorder = new MediaRecorder(stream))
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onstop = () => {
        if (session === take) finish(false)
        if (!signal.aborted && take.keep)
          attach(new Blob(chunks, { type: recorder.mimeType }), 'Microphone recording')
      }
      recorder.onerror = () => {
        if (session === take) finish(false)
        note('Microphone recording failed.')
      }
      recorder.start(500)
      const began = performance.now()
      status.textContent = 'Recording · 0.0 s'
      take.timer = setInterval(() => {
        const elapsed = (performance.now() - began) / 1000
        status.textContent = 'Recording · ' + elapsed.toFixed(1) + ' s'
        if (elapsed >= 30) finish(true)
      }, 100)
      $('[data-use]').disabled = false
    } catch {
      if (session === take) {
        finish(false)
        note('Microphone access unavailable. Check permissions or add an audio file.')
      }
    }
  }
  function pause() {
    previewId++
    if (playing) {
      playing.stop()
      playing.disconnect()
      playing = undefined
    }
  }
  async function play(from, samples = mix) {
    const id = ++previewId
    context ??= new AudioContext()
    await context.resume()
    if (signal.aborted || id !== previewId) return
    const when = context.currentTime
    playing = context.createBufferSource()
    playing.buffer = samples
    playing.connect(context.destination)
    playing.start(when, from)
    return () => context.currentTime - when + from
  }
  signal.addEventListener(
    'abort',
    () => {
      finish(false)
      pause()
      if (context && context.state !== 'closed')
        context.close().catch((error) => console.warn('Could not close audio playback.', error))
      cancelAnimationFrame(waveFrame)
      wave?.destroy()
    },
    { once: true },
  )
  return {
    sync,
    pause,
    play,
    attach,
    mixed: () => mix,
    position: (t) => {
      position = t
      if (wave) wave.setTime((t * seconds) / 1000)
    },
  }
}
