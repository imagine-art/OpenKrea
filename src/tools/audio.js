import { voicePane } from './voice-pane.js'
import { audioEditor } from './audio-editor.js'
import { audioMix } from './audio-mix.js'
import { cloudAudio, isAudioTask } from './audio-cloud.js'
import './speech.css'

const modes = [
  [
    'voice',
    'Narration',
    'English speech on this device. Previewing or generating may download up to 124 MB.',
  ],
  ['mix', 'Mix', 'Layer two recordings, set their timing and save a WAV.'],
  ['effects', 'Effects', 'Choose a recording and shape its sound in the browser.'],
  ['create', 'Create', 'Make a score or effects, add sound to video, transcribe or match a voice with your fal key. Charges apply.'],
  ['edit', 'Trim audio', 'Trim, transcribe or fade a recording, or extract sound from a video.'],
]
export function audio(ctx) {
  const { screen, signal, routeData } = ctx
  if (signal.aborted) return
  screen.innerHTML = `<div class="soundSpace">
    <div class="soundHeading"><h1></h1><div class="soundModes"></div><p></p></div>
    <div class="speechView"></div>
    <div class="mixView" hidden></div>
    <div class="soundCreate" hidden></div>
    <div class="editView" hidden></div>
  </div>`
  const $ = (s) => screen.querySelector(s),
    voice = $('.speechView'),
    mix = $('.mixView'),
    edit = $('.editView')
  function tabs(container) {
    for (const [id, label] of modes) {
      const control = document.createElement('button')
      control.type = 'button'
      control.textContent = label
      control.dataset.soundMode = id
      if (container.matches('.soundModes') && id === 'voice') control.id = 'speech'
      control.onclick = () => show(id)
      container.append(control)
    }
  }
  tabs($('.soundModes'))
  let selected, mixer, creator
  function show(id) {
    if (selected === id) return
    if (selected === 'voice') pauseVoice()
    if (selected === 'create') creator.pause()
    if (selected === 'mix') mixer.stop()
    if (selected === 'edit' || selected === 'effects') editor.stop()
    selected = id
    const [, title, detail] = modes.find(([key]) => key === id)
    $('.soundSpace').dataset.mode = id
    $('.soundHeading h1').textContent = title
    $('.soundHeading p').textContent = detail
    for (const item of screen.querySelectorAll('[data-sound-mode]'))
      item.setAttribute('aria-pressed', item.dataset.soundMode === id)
    voice.hidden = id !== 'voice'
    $('.soundCreate').hidden = id !== 'create'
    if (id === 'create') creator ??= cloudAudio(ctx, $('.soundCreate'))
    mix.hidden = id !== 'mix'
    if (id === 'mix') mixer ??= audioMix(ctx, mix)
    edit.hidden = id !== 'effects' && id !== 'edit'
    editor.effects(id === 'effects')
    if (id !== 'voice') $('.soundSpace').scrollIntoView({ block: 'start' })
  }
  function addMix(blob) {
    show('mix')
    mixer.attach(blob, 'Voice selection')
  }
  const editor = audioEditor(
    ctx,
    edit,
    (_, effects = selected === 'effects') => show(effects ? 'effects' : 'edit'),
    addMix,
  )
  const pauseVoice = voicePane(ctx, voice, tabs, (blob) => editor.load(blob), addMix)
  if (routeData?.audio instanceof Blob) editor.load(routeData.audio)
  else show(!routeData?.voiceover && isAudioTask(ctx.params.get('mode')) ? 'create' : 'voice')
}
