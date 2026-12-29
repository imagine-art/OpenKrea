import { get } from 'idb-keyval'
import { localTrainer } from './training-data.js'

const names = { zimage: 'Z-Image', wan: 'Wan 2.1' }
const remembered = 'openkrea-local-training'
const running = (entry) => ['running', 'stopping'].includes(entry.status)

export function localTraining(ctx, reopen) {
  const { $, runner, signal, form, db, toast, save, filesReady, storeFiles, allFiles, dataURL } = ctx
  const send = (action, data, transfer = signal) => runner.training({ action, ...data }, transfer)
  const setup = $('localTrainingSetup')
  const submit = form.querySelector('[type=submit]')
  const list = document.createElement('div')
  list.className = 'trainingLocalJobs'
  $('mediaJobs').before(list)
  setup.innerHTML = `<b>Train on this computer</b><small data-size></small>
    <small>Setup downloads the trainer and model once. Training runs offline. Keep the local app open.</small>
    <output role="status"></output>
    <div class="row"><button type="button" data-connect>Connect local app</button>
    <button type="button" data-check>Check again</button>
    <button type="button" data-install hidden>Install trainer and model</button></div>`
  const install = setup.querySelector('[data-install]')
  const pair = setup.querySelector('[data-connect]')
  const status = setup.querySelector('output')
  const check = setup.querySelector('[data-check]')
  const previews = new Map()
  let selected, timer, revision = 0, checked, seen = false
  try { seen = localStorage.getItem(remembered) === '1' } catch { /* Pair again to find saved jobs. */ }
  const remember = () => {
    seen = true
    try { localStorage.setItem(remembered, '1') } catch { /* Job receipts stay on the computer. */ }
  }

  function guard(fn) {
    return async ({ currentTarget: button }) => {
      button.disabled = true
      try {
        await fn()
      } catch (error) {
        if (!signal.aborted) toast(error.message)
      } finally {
        button.disabled = false
      }
    }
  }

  async function readResult(job, button) {
    const parts = []
    let offset = 0
    const label = button.textContent
    try {
      do {
        const { part, size } = await send('result', { requestId: job.requestId, offset })
        const bytes = Uint8Array.from(atob(part), (c) => c.charCodeAt(0))
        if (!bytes.length || offset + bytes.length > size) throw Error('This result is incomplete. Try again.')
        parts.push(bytes)
        offset += bytes.length
        button.textContent = 'Reading · ' + Math.floor(100 * offset / size) + '%'
        if (offset === size) break
      } while (true)
    } finally {
      button.textContent = label
    }
    return new Blob(parts, { type: job.mime })
  }

  function jobPanel(job, versions) {
    const { requestId, model, trigger, version, steps, trainer } = job
    const training = job.operation === 'train'
    const row = document.createElement('section')
    row.className = 'studioPanel trainingVersion'
    row.innerHTML = '<h3></h3><output></output><progress hidden></progress><div class="row"></div>'
    row.querySelector('h3').textContent = [job.title, names[model], trigger, steps && steps + ' steps', job.prompt]
      .filter(Boolean).join(' · ')
    row.querySelector('output').textContent = job.message
    if (running(job) && job.total) {
      const meter = row.querySelector('progress')
      meter.setAttribute('aria-label', job.message)
      meter.hidden = false
      meter.max = job.total
      meter.value = job.done
    }
    function button(label, fn, target = row.querySelector('.row')) {
      const element = document.createElement('button')
      element.type = 'button'
      element.textContent = label
      element.onclick = guard(() => fn(element))
      target.append(element)
    }
    async function act(action, options) {
      await send(action, { requestId, ...options })
      await refresh()
    }
    if (running(job)) {
      if (job.status === 'running') button('Stop', () => act('cancel'))
      return row
    }
    if (training && versions.has(version)) button('Edit and retrain', () => reopen(version))
    if (training && job.status !== 'completed')
      button('Resume training', () => act('resume', { confirmed: true }))
    if (job.status === 'completed' && job.extension) {
      const title = trigger + '.' + job.extension
      button('Download ' + job.extension, async (control) => save(await readResult(job, control), title))
      button('Save to Files', async (control) => {
        const file = await readResult(job, control)
        await filesReady
        signal.throwIfAborted()
        const id = crypto.randomUUID()
        const record = {
          id, title, blobKey: 'attachment-' + id, kind: 'attachment', size: file.size,
          mime: file.type, created: Date.now(), collection: 'Trained styles',
          provenance: { origin: 'local', model: names[model], trigger, requestId, trainer, version, steps,
            prompt: job.prompt, styleStrength: job.scale,
            kind: training ? 'local-train' : 'local-preview' },
        }
        await storeFiles([record, ...allFiles()], [[record.blobKey, file]])
        toast('Saved to Files.')
      })
      if (training) {
        const field = document.createElement('div')
        field.className = 'trainingVideoPrompt'
        field.innerHTML = `<label>Describe a ${model === 'wan' ? 'clip' : 'picture'}<textarea maxlength="1000"
          placeholder="A heron takes flight over a mountain lake"></textarea></label>
          <label>Style strength<input type="number" min="0.1" max="2" step="0.1" value="1" required></label>
          <small>The trigger is added automatically. Creates a ${model === 'wan'
            ? 'two-second animated WebP' : '768 × 768 PNG'} on this computer.</small>`
        button('Generate with this style', async () => {
          const prompt = field.querySelector('textarea').value.trim()
          const strength = field.querySelector('input')
          if (!prompt || !strength.checkValidity()) throw Error('Enter a prompt and a strength from 0.1 to 2.')
          await act('generate', { prompt, scale: +strength.value, confirmed: true })
        }, field)
        row.append(field)
      } else {
        button('Preview', async (control) => {
          if (row.querySelector('video,img')) return
          const file = await readResult(job, control)
          if (signal.aborted || !row.isConnected) return
          const player = document.createElement(job.mime.startsWith('video/') ? 'video' : 'img')
          player.controls = player.playsInline = true
          player.alt = job.prompt
          player.src = URL.createObjectURL(file)
          previews.set(requestId, player.src)
          row.append(player)
          control.remove()
        })
      }
    }
    const setupJob = job.operation === 'install'
    button(setupJob ? 'Remove setup history' : 'Delete job', async () => {
      if (confirm(setupJob ? 'Remove this entry? Installed files and partial downloads stay on this computer.'
        : 'Remove this local job, its training files and result? Saved browser versions and Files stay.'))
        await act('delete', { confirmed: true })
    })
    return row
  }

  async function refresh(inspect = false) {
    const stamp = ++revision
    clearTimeout(timer)
    if (signal.aborted || (!localTrainer(selected) && !seen)) return
    const local = localTrainer(selected)
    if (!runner.connected() && !runner.launched()) {
      pair.hidden = false
      install.hidden = true
      status.textContent = 'Connect to your local app to check this computer and see saved jobs.'
      if (local) submit.disabled = true
      return
    }
    try {
      const [{ jobs }, saved = []] = await Promise.all([send('list'), get('training-versions-v1', db)])
      if (signal.aborted || revision !== stamp) return
      const versions = new Set(saved.map(({ id }) => id))
      const active = jobs.find(running)
      const rows = new Map(Array.from(list.children, (row) => [row.dataset.id, row]))
      for (const job of jobs.toReversed()) {
        const old = rows.get(job.requestId)
        rows.delete(job.requestId)
        const key = JSON.stringify([job, versions.has(job.version)])
        if (old?.dataset.key === key) continue
        const panel = jobPanel(job, versions)
        panel.dataset.id = job.requestId
        panel.dataset.key = key
        if (old) old.replaceWith(panel)
        else list.prepend(panel)
      }
      for (const [id, row] of rows) {
        if (previews.has(id)) URL.revokeObjectURL(previews.get(id))
        previews.delete(id)
        row.remove()
      }
      if (active) timer = setTimeout(() => refresh(), 2000)
      if (!local) return
      pair.hidden = true
      if (inspect || checked?.model !== selected || (checked?.installing && !active)) {
        const details = await send('inspect', { model: selected })
        if (signal.aborted || revision !== stamp) return
        checked = details
      }
      status.textContent = active ? active.message : checked.message
      install.hidden = !!active || checked.installed || !checked.supported
      install.textContent = checked.environment ? 'Install ' + names[selected] : 'Install trainer and ' + names[selected]
      submit.disabled = !!active || !checked.installed || !checked.supported
    } catch (error) {
      if (signal.aborted || stamp !== revision) return
      if (local) {
        pair.hidden = false
        install.hidden = true
        submit.disabled = true
        status.textContent = error.message + ' Reconnect the local app and check again.'
      } else if (list.children.length) toast(error.message)
    }
  }
  pair.onclick = () => runner.pair('comfyui')
  check.onclick = () => refresh(true)
  install.onclick = guard(async () => {
    await send('install', { model: selected, confirmed: true })
    remember()
    checked = undefined
    await refresh()
  })
  window.addEventListener('enginechange', () => refresh(true), { signal })
  $('settings').addEventListener('close', () => refresh(true), { signal })
  signal.addEventListener('abort', () => {
    clearTimeout(timer)
    for (const url of previews.values()) URL.revokeObjectURL(url)
  }, { once: true })

  function select(model) {
    if (model === selected) return
    selected = model
    const local = localTrainer(model)
    setup.hidden = !local
    submit.hidden = false
    submit.disabled = local
    submit.textContent = local ? 'Train on this computer' : 'Review paid training →'
    if (local) {
      const video = model === 'wan'
      setup.querySelector('[data-size]').textContent = names[model] + ' · Apache 2.0 · ' +
        (video ? '29 GB model' : '20.6 GB model') + ' plus the Python environment. ' +
        'Plan for ' + (video ? '50' : '42') + ' GB free disk and ' + (video ? '16' : '24') +
        ' GB NVIDIA graphics memory, or 32 GB on Apple silicon (experimental). Python 3 and Git required.'
      install.hidden = pair.hidden = true
      status.textContent = 'Checking the local app…'
    }
    refresh(true)
  }

  async function start(project, saveVersion) {
    const { items, ...recipe } = project
    const version = await saveVersion(project)
    const status = $('trainingStatus')
    const stop = $('stopTrainingUpload')
    const controller = new AbortController()
    const transfer = AbortSignal.any([controller.signal, signal])
    stop.hidden = false
    stop.textContent = 'Stop copying'
    stop.onclick = () => controller.abort(Error('Stopped before training started.'))
    let upload
    try {
      const files = items.map(({ file, caption }) => ({ bytes: file.size, mime: file.type, caption }))
      const begin = await send('begin', { ...recipe, files, version, rights: true }, transfer)
      upload = begin.upload
      for (const [index, { file }] of items.entries()) {
        let offset = 0
        while (offset < file.size) {
          transfer.throwIfAborted()
          const chunk = file.slice(offset, offset + 4 * 1024 ** 2)
          const part = (await dataURL(chunk)).split(',')[1]
          const result = await send('write', { upload, index, offset, part }, transfer)
          if (result.received !== offset + chunk.size) throw Error('Could not copy the training files. Try again.')
          offset = result.received
          status.textContent = 'Copying file ' + (index + 1) + ' of ' + items.length +
            ' · ' + Math.floor(100 * offset / file.size) + '%'
        }
      }
      transfer.throwIfAborted()
      stop.hidden = true
      remember()
      await send('submit', { upload, confirmed: true })
      upload = undefined
      status.textContent = 'Training started. Follow progress under Recent jobs.'
      await refresh()
    } finally {
      stop.hidden = true
      stop.textContent = 'Stop upload'
      stop.onclick = null
      if (upload) {
        try { await runner.training({ action: 'discard', upload }) }
        catch { /* Unfinished copies expire in the local app. */ }
      }
    }
  }
  return { select, submit: start, refresh }
}
