import { audioHistory } from './audio-history.js'
import { sequenceAudio } from './sequence-audio.js'
import { saveRecording } from './audio-files.js'
import { wav } from './wave-file.js'

export function audioMix(ctx, host) {
  const { signal, state, save } = ctx
  const data = (state.audioMix ??= { seconds: 12 })
  host.innerHTML = `<div class="mixTop">
    <label>Mix length (s)<input type="number" min="1" max="90" step="0.1" required></label>
    <button data-play>Play mix</button>
    <input type="range" aria-label="Mix position" min="0" max="1000" step="1" value="0"><output></output>
    <button data-keep>Save mix to Files</button>
    </div>
    <div class="mixLanes"></div>
    <span role="status"></span>`
  const $ = (s) => host.querySelector(s),
    length = $('[type=number]'),
    position = $('[type=range]'),
    play = $('[data-play]'),
    keep = $('[data-keep]')
  length.value = data.seconds
  const note = (text) => {
    if (!signal.aborted) $('[role=status]').textContent = text
  }
  let frame, revision = 0
  function stop() {
    audio.pause()
    cancelAnimationFrame(frame)
    frame = 0
    play.textContent = 'Play mix'
  }
  function tick(value) {
    position.value = value
    $('output').textContent = ((+position.value * data.seconds) / 1000).toFixed(2) + ' s'
    audio.position(+position.value)
  }
  function change(record = true) {
    revision++
    stop()
    audio.sync(data.seconds)
    if (record) history.change()
    tick(+position.value)
    keep.disabled = play.disabled = !audio.included()
    note(
      audio.included()
        ? 'Save a draft to keep both tracks editable, or download the mixed WAV.'
        : 'Add audio or record a take on either track.',
    )
  }
  const audio = sequenceAudio({
    host: $('.mixLanes'),
    standalone: true,
    data,
    signal,
    stop,
    note,
    save,
    change,
    seek: (value) => {
      stop()
      tick(value)
    },
    task: async (work) => {
      stop()
      host.inert = true
      try {
        await work()
      } catch (error) {
        note(error.message)
      } finally {
        host.inert = false
      }
    },
  })
  play.onclick = async () => {
    if (frame) return stop()
    try {
      const clock = await audio.play(
        +position.value >= 1000 ? 0 : (+position.value * data.seconds) / 1000,
      )
      if (!clock || signal.aborted) return
      play.textContent = 'Pause'
      function loop() {
        const progress = (clock() * 1000) / data.seconds
        tick(progress)
        if (progress >= 1000) stop()
        else frame = requestAnimationFrame(loop)
      }
      frame = requestAnimationFrame(loop)
    } catch {
      note('Audio playback is unavailable. Check browser permissions.')
    }
  }
  length.onchange = () => {
    if (!length.checkValidity()) {
      length.value = data.seconds
      return note('Set a mix length of 1 to 90 seconds in tenths of a second.')
    }
    data.seconds = length.valueAsNumber
    change()
  }
  position.oninput = () => {
    stop()
    tick(+position.value)
  }
  keep.onclick = async () => {
    keep.disabled = true
    const version = revision
    try {
      const sound = await audio.render().catch((error) => {
        if (revision === version) note(error.message)
      })
      if (!sound) return
      await saveRecording(
        ctx,
        wav(sound, 0, sound.duration, 1, false),
        'Mix-' + Date.now() + '.wav',
      )
      if (revision === version) note('Saved mix in Files.' + (sound.summary ? ' ' + sound.summary : ''))
    } catch {
      note('Could not save the mix. Check browser storage or download the WAV.')
    } finally {
      if (revision === version) keep.disabled = !audio.included()
    }
  }
  signal.addEventListener('abort', stop, { once: true })
  const history = audioHistory({
    host, db: ctx.db, signal, key: 'sound-mix-v1', note, limit: 32,
    read: () => ({
      seconds: data.seconds, first: data.tracks[0], second: data.tracks[1], position: +position.value,
      loudness: data.loudness || '',
    }),
    apply: (draft) => {
      data.seconds = draft.seconds
      length.value = draft.seconds
      data.loudness = draft.loudness
      data.tracks.splice(0, data.tracks.length, draft.first, draft.second)
      position.value = draft.position
      change(false)
    },
  })
  change(false)
  return { stop, attach: audio.attach }
}
