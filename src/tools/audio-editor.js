import { readInput } from '../local/writer/client.js'
import { samples } from './agent-recorder.js'
import { audioHistory } from './audio-history.js'
import WaveSurfer from 'wavesurfer.js'
import { wav } from './wave-file.js'
import { applyEffect } from './audio-effects.js'
import { saveRecording } from './audio-files.js'

export function audioEditor(ctx, host, reveal, mix) {
  const { $, save, signal, openTool } = ctx
  host.innerHTML = `<div class="studioPanel">
    <div class="row"><label>Open audio or video<input type="file" id="soundFile" accept="audio/*,video/*"></label>
    <small>Local files up to 40 MB</small></div>
    <div id="waves"></div>
    <div class="row" id="audioEffects" hidden>
      <label>Sound<select id="audioEffect"><option value="radio">Small radio</option><option value="echo">Echo</option><option value="soft">Soft focus</option><option value="clear">Reduce rumble</option></select></label>
      <label>Amount<input id="effectMix" type="range" min="0" max="100" value="80"></label><small>Applied to selection • Up to 3 min</small>
    </div>
    <div class="row"><label>Start (s)<input id="startAt" type="number" min="0" step="0.01" value="0"></label>
    <label>End (s)<input id="endAt" type="number" min="0" step="0.01" value="0"></label>
    <label>Volume<input id="gain" type="range" min="0" max="200" value="100"></label>
    <label><input id="fade" type="checkbox">Fade edges</label></div>
    <div class="row soundActions"><button disabled id="playEdit">Preview selection</button><audio id="audioResult" controls hidden></audio>
    <button id="saveAudio" disabled class="primary">Export WAV</button>
    <button disabled id="storeAudio">Save to Files</button>
    <button disabled id="sendAudioMix">Add to mix</button>
    <button disabled id="toMotion">Use in Motion Studio</button></div>
    <div class="row">
      <button disabled id="transcribeSelection">Transcribe selection</button>
      <button hidden id="cancelTranscript">Stop transcription</button>
      <small>English · up to 30 seconds · free on this device · 43 MB on first use</small>
    </div>
    <section id="localTranscript" hidden>
      <textarea aria-label="Selection transcript" rows="4"></textarea>
      <div class="row">
        <button id="saveTranscript">Save text to Files</button>
        <button id="downloadTranscript">Download text</button>
        <button id="voiceTranscript">Use in Voiceover</button>
      </div>
    </section>
    <small id="soundStatus" role="status"></small></div>`
  const player = $('audioResult'),
    transcript = $('localTranscript').querySelector('textarea'),
    controls = host.querySelectorAll('.soundActions button, #transcribeSelection'),
    status = $('soundStatus')
  let transcribing, source, wave,
    url,
    revision = 0
  function stop() {
    revision++
    transcribing?.abort()
    wave?.pause()
    player.pause()
    player.removeAttribute('src')
    player.hidden = true
    if (url) URL.revokeObjectURL(url)
    url = undefined
  }
  function note(text) {
    if (!signal.aborted) status.textContent = text
  }
  // Preview renders the current selection. Changing any control invalidates it.
  for (const field of host.querySelectorAll('input:not([type=file]), select'))
    field.oninput = () => {
      stop()
      if (wave?.getDecodedData()) note('Preview the selection to hear your changes.')
    }
  async function load(file, restoring = false) {
    if (!file || signal.aborted) return
    reveal(restoring)
    stop()
    for (const button of controls) button.disabled = true
    transcript.value = ''
    $('localTranscript').hidden = true
    source = null
    wave?.destroy()
    wave = undefined
    $('startAt').value = $('endAt').value = '0'
    if (file.size > 40000000) return note('Use a file under 40 MB.')
    note('Reading audio…')
    wave = WaveSurfer.create({
      container: $('waves'),
      barWidth: 2,
      barGap: 2,
      waveColor: '#927af5',
      progressColor: '#fb9a6f',
      height: 170,
      mediaControls: true,
      sampleRate: 44100,
    })
    const loading = wave
    try {
      await wave.loadBlob(file)
      if (signal.aborted || wave !== loading) return
      const buffer = wave.getDecodedData()
      if (!buffer?.length) throw Error('Missing sound')
      wave.on('play', () => player.pause())
      $('startAt').value = 0
      $('endAt').value = $('startAt').max = $('endAt').max = buffer.duration
      source = file
      if (!restoring) history.change()
      for (const b of controls) b.disabled = false
      note('Ready · ' + buffer.duration.toFixed(2) + ' s')
    } catch {
      if (wave === loading && !signal.aborted) {
        wave.destroy()
        wave = undefined
        note('Could not decode this audio format. Try a WAV file.')
      }
      if (restoring) throw Error('Could not reopen this recording.')
    }
  }
  const fields = ['startAt','endAt','gain','audioEffect','effectMix']
  const history = audioHistory({
    host: host.querySelector('.studioPanel'), db: ctx.db, signal, key: 'sound-edit-v1', note, limit: 20,
    read: () => source && ({
      source, text: transcript.value, fade: $('fade').checked, effects: !$('audioEffects').hidden, position: wave.getCurrentTime(),
      ...Object.fromEntries(fields.map((id) => [id, $(id).value])),
    }),
    apply: async (draft) => {
      stop()
      if (source !== draft.source) await load(draft.source, true)
      if (signal.aborted) return
      reveal(true, draft.effects)
      for (const id of fields) $(id).value = draft[id]
      $('fade').checked = draft.fade
      transcript.value = draft.text || ''
      $('localTranscript').hidden = !transcript.value
      wave.setTime(draft.position)
    },
  })
  for (const id of [...fields, 'fade']) $(id).onchange = () => {
    stop()
    history.change()
  }
  transcript.onchange = history.change
  $('soundFile').onchange = (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    load(file)
  }
  function action(id, fn) {
    $(id).onclick = async () => {
      try {
        stop()
        const version = revision
        const from = $('startAt').valueAsNumber,
          to = $('endAt').valueAsNumber
        let buffer = wave.getDecodedData()
        if (!buffer) throw Error('Open a sound first.')
        if (!(from >= 0 && to > from && to <= buffer.duration))
          return note('Choose a start and end inside the recording. The end must come after the start.')
        if (id === 'transcribeSelection' && to - from > 30)
          return note('Choose up to 30 seconds for English transcription.')
        if (['toMotion', 'sendAudioMix'].includes(id) && to - from > 45)
          return note('Trim the selection to 45 seconds or less.')
        const effects = !$('audioEffects').hidden
        const gain = +$('gain').value / 100,
          fade = $('fade').checked
        if (effects) {
          note('Applying effect…')
          buffer = await applyEffect(
            buffer,
            from,
            to,
            $('audioEffect').value,
            +$('effectMix').value / 100,
          )
          if (signal.aborted || revision !== version) return
        }
        note('')
        await fn(wav(buffer, effects ? 0 : from, effects ? buffer.duration : to, gain, fade))
      } catch (error) {
        note(error.message)
      }
    }
  }
  action('transcribeSelection', async (blob) => {
    const request = new AbortController()
    transcribing = request
    $('cancelTranscript').hidden = false
    $('transcribeSelection').disabled = true
    try {
      note('Reading the selection…')
      const input = await samples(blob)
      request.signal.throwIfAborted()
      const text = await readInput('speech', input, request.signal, note)
      request.signal.throwIfAborted()
      transcript.value = text
      $('localTranscript').hidden = false
      note('Check the transcript before using it.')
      history.change()
    } catch (error) {
      if (!request.signal.aborted) note(error.message)
    } finally {
      if (transcribing === request && !signal.aborted) {
        transcribing = null
        $('cancelTranscript').hidden = true
        $('transcribeSelection').disabled = !source
      }
    }
  })
  $('cancelTranscript').onclick = () => {
    transcribing?.abort()
    note('Stopped transcription.')
  }
  const textFile = () => new Blob([transcript.value], { type: 'text/plain' })
  $('downloadTranscript').onclick = () => save(textFile(), 'transcript.txt')
  $('saveTranscript').onclick = async () => {
    try {
      await saveRecording(ctx, textFile(), 'Transcript-' + Date.now() + '.txt')
      note('Saved the transcript in Files.')
    } catch { note('Storage full. Download the transcript instead.') }
  }
  $('voiceTranscript').onclick = () => {
    if (transcript.value.length > 1200) return note('Shorten the script to 1,200 characters first.')
    if (ctx.state.voiceText?.trim() && !confirm('Replace the current voiceover script?')) return
    ctx.state.voiceText = transcript.value
    openTool('audio', {voiceover:true})
  }
  action('playEdit', async (blob) => {
    player.src = url = URL.createObjectURL(blob)
    player.hidden = false
    await player.play()
  })
  action('saveAudio', (blob) => save(blob, 'selection.wav'))
  action('toMotion', (audio) => openTool('motion-studio', { audio }))
  action('sendAudioMix', mix)
  action('storeAudio', async (blob) => {
    try {
      await saveRecording(ctx, blob, 'Selection-' + Date.now() + '.wav')
      note('Saved in Files.')
    } catch {
      note('Storage full. Export the WAV instead.')
    }
  })
  signal.addEventListener(
    'abort',
    () => {
      stop()
      wave?.destroy()
    },
    { once: true },
  )
  return {
    load,
    stop,
    effects: (enabled) => {
      $('audioEffects').hidden = !enabled
    },
  }
}
