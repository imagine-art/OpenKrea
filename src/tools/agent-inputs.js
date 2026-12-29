import { readInput } from '../local/writer/client.js'
import { samples, recordBrief } from './agent-recorder.js'
import { loadImage, surface } from './references.js'
import { palette } from './color-samples.js'

export async function agentPhoto(url) {
  const image = await loadImage(url)
  const scale = Math.min(1, 640 / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = surface(
    Math.max(1, Math.round(image.naturalWidth * scale)),
    Math.max(1, Math.round(image.naturalHeight * scale)),
  )
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const ratio =
    canvas.width === canvas.height
      ? 'square'
      : canvas.width > canvas.height
        ? 'landscape'
        : 'portrait'
  return {
    image: canvas.toDataURL('image/jpeg', 0.88),
    text: ratio + ' image, colors ' + palette(canvas).join(', '),
  }
}

export function chatInputs({ $, brief, assets, upload, signal, toast, state }) {
  let picture, listening, reading, finishRecording, revision = 0
  const controls = $('agentOptions')
  function preview(item) {
    picture = item
    $('agentRecognize').hidden = !item || !!item.identified
    $('agentPhoto').hidden = !item
    if (item) {
      $('agentPhoto').querySelector('img').src = item.image
      $('agentPhoto').querySelector('small').textContent = item.text
    }
  }
  async function attach(src) {
    const version = ++revision
    try {
      const item = await agentPhoto(src)
      if (signal.aborted || revision !== version) return
      preview(item)
      $('agentPhoto').scrollIntoView({ block: 'nearest' })
    } catch {
      if (!signal.aborted) toast('Choose a different picture.')
    }
  }
  $('agentAdd').onclick = () => {
    controls.hidden = !controls.hidden
    $('agentAdd').setAttribute('aria-expanded', String(!controls.hidden))
  }
  $('agentFile').onclick = () => upload(attach)
  $('agentAssets').onclick = () => assets(attach)
  $('agentDetach').onclick = () => preview()
  $('agentRecording').onchange = (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (file) read('speech', file)
  }
  $('agentAudio').onclick = () => $('agentRecording').click()
  $('agentListen').onclick = () => finishRecording ? finishRecording() : read('speech')
  $('agentRecognize').onclick = () => read('picture')
  $('agentInputStop').onclick = () => reading?.abort()
  async function read(task, file) {
    if (reading || listening) return
    const request = new AbortController()
    reading = request
    const abort = AbortSignal.any([signal, request.signal])
    const info = $('agentReading')
    const progress = (status) => { info.querySelector('small').textContent = status }
    const record = $('agentListen')
    const locked = [...document.querySelectorAll('.agentView .composer button:enabled')]
      .filter((b) => b.id !== 'agentInputStop')
    locked.forEach((b) => b.disabled = true)
    info.hidden = false
    try {
      progress('Preparing…')
      const item = picture
      let input
      if (task === 'picture') input = await (await fetch(item.image)).blob()
      else {
        const clip = file || await recordBrief(abort, (done) => {
          finishRecording = done
          record.textContent = 'Finish dictation'
          record.disabled = false
          progress('Listening…')
        })
        finishRecording = undefined
        record.disabled = true
        record.textContent = 'Dictate locally'
        abort.throwIfAborted()
        input = await samples(clip)
      }
      progress('Preparing local model…')
      const text = await readInput(task, input, abort, progress)
      abort.throwIfAborted()
      if (task === 'speech') {
        state.draft = brief.value = (brief.value + ' ' + text).trim().slice(0, 2000)
        brief.focus()
      } else if (picture === item) {
        preview({ ...item, identified: true, text: item.text + '. Possible subjects: ' + text })
      }
    } catch (error) {
      if (!abort.aborted) toast(error.message)
    } finally {
      reading = finishRecording = undefined
      locked.forEach((b) => b.disabled = false)
      record.textContent = 'Dictate locally'
      info.hidden = true
    }
  }
  $('agentDictate').onclick = () => {
    if (listening) {
      listening.stop()
      return
    }
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition
    if (!Speech) return toast('This browser does not support dictation. Type your request instead.')
    if (
      !window.confirm(
        'Start dictation? Your browser may send this recording to its speech service.',
      )
    )
      return
    try {
      const session = new Speech()
      listening = session
      session.lang = navigator.language || 'en-US'
      session.interimResults = false
      session.onresult = ({ results }) => {
        if (signal.aborted || listening !== session) return
        state.draft = brief.value = (brief.value + ' ' + results[0][0].transcript)
          .trim()
          .slice(0, 2000)
      }
      session.onerror = () => {
        if (!signal.aborted && listening === session)
          toast('Could not hear your request. Try again or type it.')
      }
      session.onend = () => {
        if (signal.aborted || listening !== session) return
        listening = undefined
        $('agentDictate').setAttribute('aria-pressed', 'false')
      }
      session.start()
      $('agentDictate').setAttribute('aria-pressed', 'true')
    } catch {
      listening = undefined
      toast('Could not start dictation. Check your microphone settings.')
    }
  }
  const stop = () => {
    revision++
    reading?.abort()
    const session = listening
    listening = undefined
    session?.abort()
    if (!signal.aborted) $('agentDictate').setAttribute('aria-pressed', 'false')
  }
  signal.addEventListener('abort', stop, { once: true })
  return {
    photo: () => picture,
    restore: item => { stop(); preview(item) },
    stop,
    clear: () => {
      stop()
      preview()
    },
  }
}
