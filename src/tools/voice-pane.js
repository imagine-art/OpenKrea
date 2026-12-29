import { voiceDesign } from './voice-design.js'
import { speak } from '../local/voice/client.ts'
import { saveRecording } from './audio-files.js'

const samples = [
  [
    'Kitchen story',
    'af_heart',
    'A little blue teapot sits beside the window. Outside, the first lemons are ready to pick.',
  ],
  [
    'Travel diary',
    'am_michael',
    'The mountain train winds through cedar trees. We cross the river just before dusk.',
  ],
  [
    'Nature note',
    'af_bella',
    'Watch the pale wings open in the morning sun. Our tiny visitor is ready to fly.',
  ],
  ['Workshop', 'am_adam', 'Fold the paper twice, trace a circle, then cut along the dotted curve.'],
]

export function voicePane(ctx, host, tabs, edit, mix) {
  const { $, signal, save, state, runner, openTool, toast } = ctx
  host.innerHTML = `<div class="voiceCards" aria-label="Voice examples"></div>
    <form id="voiceForm">
      <div class="voiceModes"></div>
      <textarea id="voiceText" aria-label="English script" required maxlength="1200" rows="2" placeholder="Write an English voiceover…"></textarea>
      <div class="voiceControls">
        <select data-cast aria-label="Voice mode" id="voiceMode">
          <option value="single">One voice</option><option value="design">Design voice</option><option value="dialogue">Dialogue</option>
        </select>
        <select aria-label="Voice" id="localVoice">
          <option value="af_heart">Heart</option><option value="af_bella">Bella</option>
          <option value="am_michael">Michael</option><option value="am_adam">Adam</option>
        </select>
        <label>Speed<input type="range" id="voiceSpeed" min="0.6" max="1.6" step="0.05" value="1">
          <output id="speedNote" for="voiceSpeed">1×</output></label>
        <span class="space"></span>
        <span class="voiceBadge" id="voiceCost"></span>
        <a href="#speech?provider=fal">Use fal · Paid</a>
        <button type="submit" class="primary" id="makeSpeech" title="Generate speech" aria-label="Generate speech">↑</button>
        <button type="button" hidden id="stopSpeech">Stop</button>
      </div>
      <section id="voiceDirection" hidden>
        <p id="voiceHint"></p>
        <div class="row">
          <label>Second voice <select data-cast id="secondVoice"></select></label>
          <label id="weightLabel">Second voice share <input data-cast type="range" id="voiceWeight" min="1" max="99" value="50"><output id="voiceBalance"></output></label>
          <button type="button" data-cast id="dialogueExample">Try example dialogue</button>
        </div>
        <label><input data-cast type="checkbox" id="voiceConsent"> I have permission to use this script and these voices.</label>
      </section>
      <div class="row voiceDraft">
        <a href="#audio?mode=clone">Use an authorized recording · Paid</a>
      </div>
      <div id="voiceProgress" role="status"></div>
      <div class="voiceResult" hidden>
        <small data-earlier hidden>This recording uses earlier settings. Generate speech again to hear your changes.</small>
        <div class="voiceComparison">
          <label hidden>First voice <audio id="voiceOriginal" aria-label="First voice" controls></audio></label>
          <label><span id="voiceResultTitle">Speech</span><audio id="voicePlayer" aria-label="Speech preview" controls></audio></label>
        </div>
        <div class="row">
          <button type="button" id="downloadSpeech">Download WAV</button>
          <button type="button" id="keepSpeech">Save to Files</button>
          <button type="button" id="trimSpeech">Edit audio</button>
          <button type="button" id="mixSpeech">Add to mix</button>
          <button type="button" id="motionSpeech">Use in Motion Studio</button>
        </div>
      </div>
    </form>`
  tabs(host.querySelector('.voiceModes'))
  const form = $('voiceForm'),
    script = $('voiceText'),
    voice = $('localVoice'),
    speed = $('voiceSpeed')
  const run = $('makeSpeech'),
    stop = $('stopSpeech'),
    status = $('voiceProgress')
  const player = $('voicePlayer'),
    original = $('voiceOriginal'),
    output = host.querySelector('.voiceResult')
  const cards = host.querySelector('.voiceCards')
  const preview = new Audio()
  let sampleURL
  function pauseSample() {
    preview.pause()
    preview.removeAttribute('src')
    if (sampleURL) URL.revokeObjectURL(sampleURL)
    sampleURL = undefined
    for (const play of cards.querySelectorAll('[data-listen]')) {
      play.textContent = '▶'
      play.setAttribute('aria-label', 'Preview ' + play.dataset.listen)
    }
    if (status.textContent.startsWith('Playing ')) status.textContent = ''
  }
  preview.onended = () => {
    status.textContent = ''
    pauseSample()
  }
  for (const [title, name, text] of samples) {
    const card = document.createElement('article')
    card.innerHTML =
      '<div><span></span><button data-listen>▶</button></div><b></b><p></p><button data-choose>Use script ↗</button>'
    const play = card.querySelector('[data-listen]'),
      pick = card.querySelector('[data-choose]')
    card.querySelector('span').textContent = title
    card.querySelector('b').textContent = Array.from(voice.options).find(
      (o) => o.value === name,
    ).text
    card.querySelector('p').textContent = text
    play.dataset.listen = title
    play.setAttribute('aria-label', 'Preview ' + title)
    pick.setAttribute('aria-label', 'Use ' + title)
    play.onclick = () => {
      if (active) return active.abort()
      if (play.textContent === '■') {
        pauseSample()
        status.textContent = ''
        return
      }
      generate(text, name, 1, { play, title })
    }
    pick.onclick = () => {
      pauseSample()
      script.value = text
      voice.value = name
      $('voiceMode').value = 'single'
      design.change()
      script.focus()
    }
    cards.append(card)
  }
  let active = null,
    audio,
    take,
    url
  script.value = state.voiceText || ''
  speed.value = state.speed || '1'
  voice.value = state.voice || 'af_heart'
  const update = () => {
    state.voiceText = script.value
    state.speed = speed.value
    state.voice = voice.value
    $('speedNote').textContent = Number(speed.value).toFixed(2) + '×'
    output.querySelector('[data-earlier]').hidden = !take ||
      (take.text === script.value.trim() && take.speaker === voice.value && take.pace === +speed.value)
  }
  const design = voiceDesign(ctx, form, update, (message) => { status.textContent = message })
  function release() {
    original.pause()
    if (original.src) URL.revokeObjectURL(original.src)
    original.removeAttribute('src')
    original.parentElement.hidden = true
    player.pause()
    player.removeAttribute('src')
    if (url) URL.revokeObjectURL(url)
    url = undefined
  }
  function working(value) {
    design.working(value)
    for (const el of [script, voice, speed, run, ...cards.querySelectorAll('button')])
      el.disabled = value
    stop.hidden = !value
  }
  signal.addEventListener(
    'abort',
    () => {
      active?.abort()
      pauseSample()
      release()
    },
    { once: true },
  )
  stop.onclick = () => active?.abort()
  $('downloadSpeech').onclick = () => save(audio, 'openkrea-speech.wav')
  $('trimSpeech').onclick = () => edit(audio)
  $('mixSpeech').onclick = () => mix(audio)
  $('keepSpeech').onclick = async () => {
    const captured = audio
    $('keepSpeech').disabled = true
    try {
      await saveRecording(ctx, captured, 'Speech-' + Date.now() + '.wav')
      if (!signal.aborted && audio === captured) status.textContent = 'Saved in Files.'
    } catch {
      if (!signal.aborted) $('keepSpeech').disabled = false
      toast('Storage full. Download your speech instead.')
    }
  }
  player.onplay = () => { pauseSample(); original.pause() }
  original.onplay = () => { pauseSample(); player.pause() }
  $('motionSpeech').onclick = () => openTool('motion-studio', { audio })
  player.onloadedmetadata = () => {
    $('mixSpeech').disabled = $('motionSpeech').disabled = player.duration > 45
    if (player.duration > 45) status.textContent = 'Trim to 45 seconds or less for Mix or Motion Studio.'
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (active || signal.aborted) return
    const text = script.value.trim()
    if (!/[a-z0-9]/i.test(text.normalize('NFKD'))) {
      status.textContent = 'Enter English words or numbers.'
      script.focus()
      return
    }
    try {
      await generate(text, voice.value, Number(speed.value), null, design.direction())
    } catch (error) {
      status.textContent = error.message
    }
  }
  async function generate(text, speaker, pace, example, direction) {
    if (active || signal.aborted) return
    pauseSample()
    const controller = (active = new AbortController())
    player.pause()
    original.pause()
    working(true)
    if (example) {
      example.play.textContent = '■'
      example.play.disabled = false
      example.play.setAttribute('aria-label', 'Stop preview')
    }
    try {
      const request = {
        text,
        voice: speaker,
        speed: pace,
        signal: controller.signal,
        localFiles: runner.launched(),
        onStatus: (message) => {
          if (!controller.signal.aborted) status.textContent = message
        },
      }
      const next = await speak({ ...request, direction })
      controller.signal.throwIfAborted()
      if (example) {
        preview.src = sampleURL = URL.createObjectURL(next)
        await preview.play()
        controller.signal.throwIfAborted()
        example.play.textContent = '■'
        status.textContent = 'Playing ' + example.title
        return
      }
      const compare = direction?.mode === 'design' && await speak({
        ...request, onStatus: (note) => { status.textContent = 'First voice · ' + note },
      })
      controller.signal.throwIfAborted()
      release()
      if (compare) {
        original.src = URL.createObjectURL(compare)
        original.parentElement.hidden = false
      }
      $('voiceResultTitle').textContent = compare ? 'Designed voice' : direction ? 'Dialogue' : 'Speech'
      audio = next
      take = { text, speaker, pace }
      update()
      url = URL.createObjectURL(audio)
      player.src = url
      output.hidden = false
      $('keepSpeech').disabled = false
      status.textContent = 'Ready to play'
      output.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      pauseSample()
      status.textContent = controller.signal.aborted ? 'Stopped. You can try again.' : error.message
    } finally {
      active = null
      working(false)
    }
  }

  return () => {
    active?.abort()
    player.pause()
    original.pause()
    pauseSample()
  }
}
