import { turns } from '../local/voice/design.ts'
import { audioHistory } from './audio-history.js'

export function voiceDesign({ $, db, signal }, form, update, note) {
  const mode = $('voiceMode'), other = $('secondVoice'), weight = $('voiceWeight')
  const consent = $('voiceConsent'), voice = $('localVoice'), text = $('voiceText')
  const ids = ['voiceMode','localVoice','voiceSpeed','secondVoice','voiceWeight','voiceText']
  for (const option of voice.options) other.append(option.cloneNode(true))
  other.value = 'am_michael'
  function render() {
    const conversation = mode.value === 'dialogue'
    $('voiceDirection').hidden = mode.value === 'single'
    $('weightLabel').hidden = conversation
    $('dialogueExample').hidden = !conversation
    $('voiceHint').textContent = conversation
      ? 'Start with the first voice and alternate speakers on each new line. Use 2 to 24 lines.'
      : 'Combine two built-in voices. Compare your new sound with the first voice below.'
    for (const option of other.options) option.disabled = option.value === voice.value
    if (other.value === voice.value) other.value = [...other.options].find((item) => !item.disabled).value
    $('voiceBalance').textContent = weight.value + '%'
    $('voiceCost').textContent = text.value.trim().length + ' characters · $0 on this device'
    update()
  }
  render()
  const history = audioHistory({
    host: form, db, signal, key: 'voice-draft-v1', note,
    read: () => Object.fromEntries(ids.map((id) => [id, $(id).value])),
    apply: (state) => {
      for (const id of ids) $(id).value = state[id]
      consent.checked = false
      render()
    },
  })
  form.querySelector('.voiceDraft').prepend(history.toolbar)
  function change(event) {
    if (event?.target === consent) return
    consent.checked = false
    render()
    history.change()
  }
  form.oninput = change
  $('dialogueExample').onclick = () => {
    text.value = 'Did you see that tiny boat?\nYes! It sailed right under the bridge.\nLet’s follow it.'
    change()
  }
  return {
    change,
    direction() {
      if (mode.value === 'single') return
      if (mode.value === 'dialogue') turns(text.value)
      if (!consent.checked) throw Error('Confirm permission to use this script and voices.')
      return { mode: mode.value, other: other.value, percent: +weight.value, authorized: true }
    },
    working(value) {
      history.toolbar.inert = value
      for (const control of form.querySelectorAll('[data-cast]')) control.disabled = value
    },
  }
}
