import { get, update } from 'idb-keyval'
import { resultPlayers } from './graph-files.js'
import { wav } from './wave-file.js'
import { saveRecording } from './audio-files.js'

// Public list prices on each linked fal model page. Estimates exclude rounding,
// volume discounts and taxes. Compute time cannot be predicted for Whisper.
const tasks = {
  effects: {
    name: 'Sound effect', model: 'MMAudio', page: 'mmaudio-v2/text-to-audio', rate: 0.001,
    hint: 'Describe a sound to create.', example: 'Pebbles tumble down a stone staircase, ending with a single splash.',
  },
  soundtrack: {
    name: 'Sound for video', model: 'MMAudio', page: 'mmaudio-v2', rate: 0.001, accept: 'video/mp4',
    hint: 'Choose a 1–30 second MP4 to add synchronized sound.', example: 'Soft rain on the glass, light wind in the branches.',
  },
  score: {
    name: 'Original score', model: 'ACE-Step', page: 'ace-step', rate: 0.0002,
    hint: 'Describe your original instrumental by mood, genre and instruments.', example: 'Warm, quiet documentary, plucked strings, soft percussion',
  },
  transcribe: {
    name: 'Transcript', model: 'Whisper', page: 'whisper', accept: 'audio/wav,audio/mpeg,audio/mp4,audio/webm,video/mp4,video/webm',
    hint: 'Choose a WAV, MP3, M4A, MP4 or WebM to create a text file.',
  },
  clone: {
    name: 'Voice from recording', model: 'Chatterbox', page: 'chatterbox/text-to-speech', rate: 0.025 / 1000, accept: 'audio/wav,audio/mpeg',
    hint: 'Use a clear WAV or MP3 of a consenting speaker to read a new script.', example: 'Before sunrise, the river is quiet and still.',
  },
}
export const isAudioTask = (id) => Object.hasOwn(tasks, id)
const storage = 'audio-jobs-v1'
function fileUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error('Could not read this file. Select it again.'))
    reader.readAsDataURL(file)
  })
}

export function cloudAudio(ctx, host) {
  const { runner, signal, params, db, save } = ctx
  const players = resultPlayers(ctx)
  host.innerHTML = `<form class="studioPanel">
    <div class="row">
      <select aria-label="Audio tool" name="task"></select><b data-name></b>
      <button type="button" data-pair>Set up fal</button>
    </div>
    <p data-hint></p>
    <label data-file>Source · up to 11 MB<input type="file" name="source"></label>
    <audio data-sample controls hidden></audio><video data-clip controls playsinline hidden></video>
    <textarea name="prompt" aria-label="Sound description or script" rows="3" maxlength="2000"></textarea>
    <div class="row">
      <button type="button" data-example>Use example</button>
      <label>Seconds<input name="seconds" type="number" value="8" min="1" max="30" step="1"></label>
      <label>Expression<input name="expression" type="range" min="0" max="1" value="0.25" step="0.05"></label>
      <label><input type="checkbox" name="translate">Translate to English</label>
    </div>
    <label><input type="checkbox" name="rights" required><span data-permission></span></label>
    <div class="row"><output></output><a target="_blank" rel="noreferrer" data-rates>Check fal prices ↗</a></div>
    <button class="primary" type="submit">Review paid request</button>
  </form>
  <p role="status"></p>
  <section class="soundJobs" aria-label="Audio jobs"></section>`
  const $ = (s) => host.querySelector(s)
  const form = $('form')
  const { task, source, prompt, seconds, expression, rights, translate } = form.elements
  const submit = $('[type=submit]')
  const note = (text) => { if (!signal.aborted) $('[role=status]').textContent = text }
  const samples = [$('[data-sample]'), $('[data-clip]')]
  let sourceURL
  function clear() {
    for (const player of samples) {
      player.pause()
      player.removeAttribute('src')
      player.hidden = true
    }
    if (sourceURL) URL.revokeObjectURL(sourceURL)
    sourceURL = null
  }
  const pause = () => host.querySelectorAll('audio,video').forEach((player) => player.pause())
  signal.addEventListener('abort', clear, { once: true })
  for (const [key, entry] of Object.entries(tasks)) task.append(new Option(entry.name, key))
  if (isAudioTask(params.get('mode'))) task.value = params.get('mode')
  function estimate() {
    const { rate } = tasks[task.value]
    const amount = task.value === 'clone' ? prompt.value.trim().length : seconds.valueAsNumber
    $('output').textContent = rate
      ? 'Estimated $' + (rate * (Number.isFinite(amount) && amount > 0 ? amount : 0)).toFixed(5)
      : 'Paid by processing time · exact fee unknown'
  }
  function select() {
    clear()
    const id = task.value, config = tasks[id]
    source.value = prompt.value = ''
    source.accept = config.accept || ''
    rights.checked = translate.checked = false
    $('[data-name]').textContent = config.model
    $('[data-hint]').textContent = config.hint
    $('[data-rates]').href = 'https://fal.ai/models/fal-ai/' + config.page
    $('[data-file]').hidden = source.disabled = !config.accept
    source.required = !!config.accept
    prompt.disabled = prompt.hidden = $('[data-example]').hidden = !config.example
    prompt.required = !!config.example
    prompt.placeholder = config.example || ''
    seconds.parentElement.hidden = seconds.disabled = ['transcribe','clone'].includes(id)
    seconds.min = id === 'score' ? 5 : 1
    seconds.max = id === 'score' ? 240 : 30
    seconds.value = id === 'score' ? 30 : 8
    expression.parentElement.hidden = id !== 'clone'
    translate.parentElement.hidden = id !== 'transcribe'
    $('[data-permission]').textContent = id === 'clone'
      ? 'The speaker explicitly agreed to this upload and to having their voice reproduced for this script.'
      : id === 'score'
        ? 'I am requesting an original score and have the rights to use my directions.'
        : 'I have permission to send and use these materials, including any voices.'
    estimate()
  }
  task.onchange = select
  select()
  source.onchange = () => {
    clear()
    rights.checked = false
    const file = source.files[0]
    if (!file) return
    if (!source.accept.split(',').includes(file.type) || !file.size || file.size > 11000000) {
      source.value = ''
      return note('Check the file type and choose a file up to 11 MB.')
    }
    const sample = samples[Number(file.type.startsWith('video/'))]
    sample.hidden = false
    sample.src = sourceURL = URL.createObjectURL(file)
    sample.onloadedmetadata = () => {
      if (task.value === 'soundtrack' && Number.isFinite(sample.duration)) {
        seconds.value = Math.max(1, Math.min(30, Math.round(sample.duration)))
        estimate()
      }
    }
    sample.onerror = () => { if (sample.hasAttribute('src')) note('Cannot preview this format. Choose another recording.') }
  }
  form.oninput = (event) => {
    if (event.target !== rights) rights.checked = false
    estimate()
  }
  $('[data-example]').onclick = () => {
    prompt.value = tasks[task.value].example
    rights.checked = false
    estimate()
  }
  $('[data-pair]').onclick = () => runner.pair('fal')
  const store = (job) => update(storage, (entries = []) =>
    [job, ...entries.filter((entry) => entry.requestId !== job.requestId)].slice(0, 100), db)
  const labels = { IN_QUEUE: 'Queued', IN_PROGRESS: 'Creating', COMPLETED: 'Ready' }
  const inFlight = new Set()
  async function refresh() {
    const entries = await get(storage, db) || []
    if (signal.aborted) return
    const jobs = $('.soundJobs')
    const visible = new Set(entries.map((item) => item.requestId))
    for (const node of jobs.children) if (!visible.has(node.dataset.id)) players.forget(node.dataset.id)
    const nodes = []
    for (const job of entries) {
      if (!isAudioTask(job.task)) continue
      const existing = [...jobs.children].find((el) => el.dataset.id === job.requestId && el.dataset.status === job.status)
      if (existing) { nodes.push(existing); continue }
      const article = document.createElement('article')
      article.className = 'studioPanel'
      article.dataset.id = job.requestId
      article.dataset.status = job.status
      const title = document.createElement('b')
      title.textContent = tasks[job.task].name + ' · ' + (labels[job.status] || job.status)
      const actions = document.createElement('div')
      actions.className = 'row'
      article.append(title, actions)
      const action = (text, run) => {
        const button = document.createElement('button')
        button.textContent = text
        button.onclick = async () => {
          if (inFlight.has(job.requestId)) return
          inFlight.add(job.requestId)
          actions.inert = true
          try { await run() } catch (err) { note(err.message + ' Check your fal history before trying again.') }
          finally { inFlight.delete(job.requestId); actions.inert = false }
        }
        actions.append(button)
      }
      if (job.text) {
        const transcript = document.createElement('textarea')
        transcript.value = job.text
        transcript.rows = 6
        transcript.setAttribute('aria-label','Transcript')
        article.insertBefore(transcript, actions)
        const textFile = () => new Blob([transcript.value], {type:'text/plain'})
        action('Download text', () => save(textFile(), 'transcript.txt'))
        action('Save to Files', async () => {
          await saveRecording(ctx, textFile(), 'Transcript-' + Date.now() + '.txt')
          note('Saved transcript in Files.')
        })
      } else if (job.url) {
        const output = document.createElement('div')
        article.append(output)
        const link = document.createElement('a')
        link.href = job.url
        link.textContent = 'Open provider result ↗'
        link.target = '_blank'
        link.rel = 'noreferrer'
        actions.append(link)
        action('Preview and save', async () => {
          note('Loading the result…')
          const response = await fetch(job.url, {credentials:'omit', signal})
          if (!response.ok) throw Error('The link may have expired.')
          const bytes = await response.arrayBuffer()
          let blob
          if (job.task === 'soundtrack') blob = new Blob([bytes], {type:'video/mp4'})
          else {
            const decoded = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
            blob = wav(decoded, 0, decoded.duration, 1, false)
          }
          if (signal.aborted) return
          players.show(job.requestId, output, blob)
          note('Save to Files or download a copy before the provider link expires.')
        })
      } else {
        for (const op of ['status', 'cancel']) {
          if (op === 'cancel' && job.status === 'Cancellation requested') continue
          action(op === 'status' ? 'Check status' : 'Request cancellation', async () => {
            if (!runner.hostedReady('fal')) return runner.pair('fal')
            note(op === 'status' ? 'Checking…' : 'Requesting cancellation…')
            const result = await runner.media({kind:'audio', task:job.task, requestId:job.requestId, action:op})
            await store({...job, ...result})
            note(labels[result.status] || result.status)
            await refresh()
          })
        }
      }
      nodes.push(article)
    }
    jobs.replaceChildren(...nodes)
  }
  refresh().catch(() => note('Job history is unavailable. Check browser storage.'))
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (!runner.hostedReady('fal')) return runner.pair('fal')
    if (submit.disabled || !rights.checked) return
    const file = source.files[0]
    const config = tasks[task.value]
    if (task.value === 'soundtrack' && (!Number.isFinite(samples[1].duration) || samples[1].duration < 1 || samples[1].duration > 30.05 || seconds.valueAsNumber > Math.round(samples[1].duration)))
      return note('Choose a 1–30 second video and keep the sound within its length.')
    if (config.example && !prompt.value.trim()) return note('Enter a description or script.')
    if (!confirm('Send ' + (file ? file.name + ' and settings' : 'your description') + ' to fal for ' + config.name + '? ' + $('output').textContent + '. Your account will be charged.')) return
    const request = {
      kind:'audio', action:'submit', task:task.value, prompt:prompt.value.trim(),
      seconds:+seconds.value, expression:+expression.value, translate:translate.checked,
      rights:true, confirmed:true,
    }
    form.inert = submit.disabled = true
    try {
      if (file) request.source = await fileUrl(file)
      if (signal.aborted) return
      note('Submitting to fal…')
      const result = await runner.media(request)
      const job = { ...result, task:request.task, status:'Submitted' }
      try { await store(job) }
      catch { return note('Submitted as ' + result.requestId + '. Browser storage failed. Check fal before retrying.') }
      rights.checked = false
      note('Submitted. Use Check status to see progress.')
      await refresh()
    } catch (error) {
      note(error.message + ' Check your fal history before retrying.')
    } finally { form.inert = submit.disabled = false }
  }
  return {pause}
}
