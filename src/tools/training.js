import './training.css'
import { del, get, set, update } from 'idb-keyval'
import { sceneHistory } from './scene-history.js'
import { datasetZip, freshSet, localTrainer, validateSet, videoTrainer } from './training-data.js'
import { checkClip, uploadClips } from './training-video.js'
import { trainingJobs } from './training-jobs.js'
import { localTraining } from './training-local.js'

const versionsKey = 'training-versions-v1'
const versionKey = (id) => 'training-project-' + id

export function training(ctx) {
  const { $, form, open, db, runner, toast, save, signal, dataURL } = ctx
  form.classList.add('trainingEditor')
  form.innerHTML = `<fieldset>
    <div class="row"><label>Train<select name="model">
      <optgroup label="On this computer"><option value="zimage">Picture · Z-Image</option>
        <option value="wan">Video · Wan 2.1</option></optgroup>
      <optgroup label="Paid · fal"><option value="flux">Picture · FLUX</option>
        <option value="ltx">Video · LTX 2.3</option></optgroup></select></label><span class="space"></span>
      <button type="button" id="undoTraining">Undo</button><button type="button" id="redoTraining">Redo</button></div>
    <section id="localTrainingSetup" hidden></section>
    <label>Style name<input name="title" required maxlength="64"></label>
    <label>Trigger word<input required name="trigger" pattern="[a-zA-Z0-9_]{2,32}" maxlength="32"></label>
    <small>Choose a short, unique word to bring this style into future prompts.</small>
    <button type="button" id="trainingExample">Try an ink wash example</button>
    <b>Training files</b>
    <small id="trainingLimits"></small>
    <input type="file" name="dataset" aria-label="Choose training pictures" accept="image/png,image/jpeg,image/webp" multiple>
    <output id="trainingCount"></output><div class="trainingSet"></div>
    <details><summary>Advanced</summary>
      <label>Training steps<select name="steps"><option>500</option><option>1000</option><option>1500</option><option id="videoSteps">2000</option></select></label>
      <div id="localTrainingOptions" hidden>
        <label>Learning rate<select name="localRate"><option>0.00005</option><option>0.0001</option><option>0.0002</option></select></label>
        <label>Rank<select name="localRank"><option>8</option><option>16</option><option>32</option></select></label>
        <label>Batch size<select name="batch"><option>1</option><option>2</option><option>4</option></select></label>
        <small>Use a batch size of one to save memory. Checkpoints are saved every 100 steps.</small>
      </div>
      <div id="videoTrainingOptions" hidden>
        <label>Shape<select name="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select></label>
        <label>Resolution<select name="resolution"><option>low</option><option>medium</option><option>high</option></select></label>
        <label>Learning rate<select name="learningRate"><option>0.0001</option><option>0.0002</option><option>0.0004</option></select></label>
        <label>Rank<select name="rank"><option>8</option><option>16</option><option>32</option><option>64</option><option>128</option></select></label>
        <small>Clips fit 89 frames at 24 fps. Original audio is uploaded but excluded from training.</small>
      </div>
      <small>More steps take longer. Leave captions empty to teach the style with the trigger word alone.</small>
    </details>
    <div class="row"><button type="button" id="saveTraining">Save version</button>
      <button type="button" id="zipDataset">Export dataset ZIP</button>
      <button type="button" id="clearTraining">New set</button></div>
    <small>Versions include all media and captions in this browser. Training also saves a version.</small>
    <label><input type="checkbox" name="rights" required> <span id="trainingConsent"></span></label>
    <small id="trainingTerms"></small>
    <button class="primary" type="submit">Review paid training →</button>
    <button type="button" id="pairMedia">Set up fal</button>
    </fieldset><button type="button" id="stopTrainingUpload" hidden>Stop upload</button><output role="status" id="trainingStatus"></output>`
  const field = (name) => form.elements.namedItem(name)
  const grid = form.querySelector('.trainingSet')
  const status = $('trainingStatus')
  const versions = document.createElement('section')
  versions.className = 'jobList'
  form.after(versions)
  let items = []
  const urls = []
  const clearPreviews = () => urls.splice(0).forEach((url) => URL.revokeObjectURL(url))
  signal.addEventListener('abort', clearPreviews, { once: true })
  const video = () => videoTrainer(field('model').value)
  const local = () => localTrainer(field('model').value)
  const trainer = localTraining(ctx, reopenJob)
  let lastModel
  const videoSettings = ['ratio', 'resolution', 'rank', 'learningRate']
  function read() {
    return {
      model: field('model').value,
      ...(local() ? {
        rank: +field('localRank').value, learningRate: +field('localRate').value, batch: +field('batch').value,
      } : video() && {
        ratio: field('ratio').value, resolution: field('resolution').value,
        rank: +field('rank').value, learningRate: +field('learningRate').value,
      }),
      title: field('title').value,
      trigger: field('trigger').value,
      steps: +field('steps').value,
      items,
    }
  }
  function restore(project) {
    lastModel = field('model').value = project.model
    $('videoTrainingOptions').hidden = project.model !== 'ltx'
    $('videoSteps').hidden = $('videoSteps').disabled = !video()
    $('localTrainingOptions').hidden = !local()
    $('pairMedia').hidden = local()
    $('trainingConsent').textContent = local() ? 'I have permission to train on all these files.'
      : 'I have permission to upload and train on all these files.'
    $('trainingTerms').textContent = local()
      ? 'The files and captions stay in the local app with your checkpoints. Delete the job to remove them.'
      : 'Training needs your paid fal account. The files and captions leave this device only after confirmation.'
    if (local()) {
      field('localRate').value = project.learningRate
      field('localRank').value = project.rank
      field('batch').value = project.batch
    }
    trainer.select(project.model)
    field('dataset').accept = video() ? 'video/mp4,video/quicktime' : 'image/png,image/jpeg,image/webp'
    field('dataset').setAttribute('aria-label', video() ? 'Choose training clips' : 'Choose training pictures')
    $('trainingLimits').textContent = (video()
      ? '3–30 MP4 or MOV clips · 125 MB total. ' + (local() ? 'Use clips at least two seconds long. Sound is ignored.' : 'Aim for at least ten clips. Sound will also be uploaded.')
      : '3–30 PNG, JPEG or WebP pictures · 10 MB total.') + ' Each new selection replaces the set.'
    for (const key of ['title', 'trigger', 'steps', ...videoSettings])
      if (key in project) field(key).value = project[key]
    items = project.items
    field('dataset').value = ''
    field('rights').checked = false
    status.textContent = ''
    render()
  }
  function render() {
    clearPreviews()
    grid.replaceChildren()
    const bytes = items.reduce((n, { file }) => n + file.size, 0)
    $('trainingCount').textContent = items.length + ' files · ' + (bytes / 1e6).toFixed(2) + ' MB'
    items.forEach(({ file, caption }, index) => {
      const figure = document.createElement('figure')
      const preview = document.createElement(video() ? 'video' : 'img')
      if (video()) {
        preview.controls = true
        preview.playsInline = true
        preview.preload = 'metadata'
        preview.setAttribute('aria-label', 'Training clip ' + (index + 1))
      } else preview.alt = 'Training picture ' + (index + 1)
      preview.src = URL.createObjectURL(file)
      urls.push(preview.src)
      const label = document.createElement('figcaption')
      label.textContent = file.name
      const input = document.createElement('textarea')
      input.setAttribute('aria-label', 'Caption ' + (index + 1))
      input.maxLength = 500
      input.placeholder = 'Describe the subject, e.g. a blue teapot by a window.'
      input.value = caption
      input.oninput = () => {
        items = items.map((item, i) => i === index ? { ...item, caption: input.value } : item)
      }
      input.onchange = () => history.remember()
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.textContent = 'Remove'
      remove.onclick = () => replace({ ...read(), items: items.filter((_, i) => i !== index) })
      figure.append(preview, label, input, remove)
      grid.append(figure)
    })
  }
  restore(freshSet(runner.launched() && !runner.hostedReady('fal') ? 'zimage' : 'flux'))
  const history = sceneHistory({ read, restore, signal, undo: $('undoTraining'), redo: $('redoTraining') })
  const replace = (project) => {
    restore(project)
    history.remember()
  }
  field('model').onchange = () => {
    const next = freshSet(field('model').value)
    const { title, trigger, steps } = read()
    replace({ ...next, title, trigger, steps: !video() && steps === 2000 ? 1500 : steps,
      items: videoTrainer(lastModel) === video() ? items : [] })
  }
  for (const name of ['title', 'trigger', 'steps', 'localRank', 'localRate', 'batch', ...videoSettings])
    field(name).onchange = () => history.remember()
  $('trainingExample').onclick = () => {
    replace({ ...read(), title: 'Indigo ink wash', trigger: 'INDIGO_WASH' })
    status.textContent = 'Choose three or more ' + (video() ? 'ink animations' : 'ink paintings') +
      ' of different subjects. Try a caption like “A crane by a pond”.'
  }
  $('clearTraining').onclick = () => replace(freshSet(field('model').value))
  $('pairMedia').onclick = () => runner.pair('fal')

  function guard(fn) {
    return async (event) => {
      event.preventDefault()
      const controls = form.querySelector('fieldset')
      if (controls.disabled) return
      controls.disabled = true
      try {
        await fn()
      } catch (error) {
        if (!signal.aborted) toast(status.textContent = error.message)
      } finally {
        controls.disabled = false
      }
    }
  }
  field('dataset').onchange = guard(async () => {
    field('rights').checked = false
    const files = Array.from(field('dataset').files)
    field('dataset').value = ''
    if (!files.length) return
    const next = { ...read(), items: files.map((file) => ({ file, caption: '' })) }
    validateSet(next, true)
    status.textContent = video() ? 'Checking clips…' : 'Checking pictures…'
    for (const file of files) {
      signal.throwIfAborted()
      if (video()) {
        await checkClip(file, signal)
        continue
      }
      const bitmap = await createImageBitmap(file).catch(() => {
        throw Error('Cannot read ' + file.name + '. Choose another file.')
      })
      bitmap.close()
    }
    if (!signal.aborted) replace(next)
  })

  async function showVersions() {
    const saved = await get(versionsKey, db) || []
    if (signal.aborted) return
    versions.replaceChildren()
    if (!saved.length) return
    const panel = document.createElement('div')
    panel.className = 'studioPanel trainingVersion'
    panel.innerHTML = '<h3>Saved versions</h3>'
    for (const entry of saved) {
      const row = document.createElement('div')
      row.className = 'row'
      const title = document.createElement('small')
      title.textContent = [entry.title, videoTrainer(entry.model) ? 'Video' : 'Image',
        localTrainer(entry.model) ? 'Local' : 'fal', entry.count + ' files', new Date(entry.created).toLocaleString()].join(' · ')
      const load = document.createElement('button')
      load.textContent = 'Reopen'
      load.onclick = guard(() => reopen(entry.id))
      const remove = document.createElement('button')
      remove.textContent = 'Delete version'
      remove.onclick = guard(async () => {
        if (!confirm('Remove this saved version and its files? Jobs remain in history.')) return
        await del(versionKey(entry.id), db)
        await update(versionsKey, (all) => all.filter((v) => v.id !== entry.id), db)
        await Promise.all([showVersions(), jobs.refresh(), trainer.refresh()])
      })
      row.append(title, load, remove)
      panel.append(row)
    }
    versions.append(panel)
  }
  async function reopen(id) {
    const project = await get(versionKey(id), db)
    if (!project) throw Error('This version has been removed. Choose the files again.')
    if (signal.aborted) return
    open()
    replace(project)
    form.scrollIntoView({ block: 'start' })
    status.textContent = 'Version restored. Review it before starting a new job.'
  }
  async function saveVersion(project) {
    const id = crypto.randomUUID()
    const entry = { id, model: project.model, title: project.title, count: project.items.length, created: Date.now() }
    try {
      await set(versionKey(id), project, db)
      await update(versionsKey, (all = []) => [entry, ...all], db)
    } catch {
      await del(versionKey(id), db).catch(() => {})
      throw Error('Could not save a version. Free browser storage or export a ZIP.')
    }
    await showVersions()
    return id
  }
  function reopenJob(id) {
    if (form.querySelector('fieldset').disabled) throw Error('Wait for your current operation to finish.')
    return reopen(id)
  }
  const jobs = trainingJobs(ctx, reopenJob)
  $('saveTraining').onclick = guard(async () => {
    const project = read()
    validateSet(project, true)
    await saveVersion(project)
    status.textContent = 'Version saved in this browser.'
  })
  const pack = (project, exporting, transfer = signal) => datasetZip(project, {
    signal: transfer, exporting,
    progress: (index, total) => status.textContent = 'Packing file ' + index + ' of ' + total,
  })
  $('zipDataset').onclick = guard(async () => {
    const { blob } = await pack(read(), true)
    save(blob, 'training.zip')
    status.textContent = 'ZIP ready with original files, captions and settings.'
  })
  form.onsubmit = guard(async () => {
    const project = read()
    validateSet(project)
    if (!field('rights').checked) throw Error('Confirm permission to train on this set.')
    if (local()) {
      await trainer.submit(project, saveVersion)
      field('rights').checked = false
      return
    }
    if (!runner.hostedReady('fal')) return runner.pair('fal')
    const clips = project.model === 'ltx'
    const { trigger, steps, title } = project
    const format = clips ? ' clips including their audio' : ' pictures'
    const details = clips ? 'LTX 2.3 · ' + project.ratio + ' · ' + project.resolution +
      ' · rank ' + project.rank + ' · learning rate ' + project.learningRate : 'FLUX'
    if (!confirm('Send ' + project.items.length + format + ', captions and trigger “' + trigger +
        '” to fal for ' + steps + ' training steps with ' + details +
        '? This is a paid request. Check fal for the current cost.')) return
    const version = await saveVersion(project)
    let receipt
    if (clips) {
      const controller = new AbortController()
      const stop = $('stopTrainingUpload')
      stop.hidden = false
      stop.onclick = () => {
        controller.abort(Error('Stopped. Training did not start.'))
        stop.hidden = true
        status.textContent = 'Stopping before training starts…'
      }
      const transfer = AbortSignal.any([controller.signal, signal])
      let upload
      try {
        const { blob } = await pack(project, false, transfer)
        upload = await uploadClips(ctx, blob, transfer, (step) => status.textContent = step)
      } finally {
        stop.hidden = true
        stop.onclick = null
      }
      transfer.throwIfAborted()
      status.textContent = 'Submitting training to fal…'
      const { ratio, rank, learningRate, resolution } = project
      receipt = await jobs.submit({
        kind: 'train-video', upload, trigger, steps, rights: true, ratio, rank, learningRate, resolution,
      }, { version, title, trigger, steps, ratio })
    } else {
      const { blob, captions } = await pack(project, false)
      const source = await dataURL(blob)
      signal.throwIfAborted()
      status.textContent = 'Sending this set to fal…'
      receipt = await jobs.submit({ kind: 'train', source, captions, trigger, steps, rights: true },
        { version, title, trigger, steps })
    }
    status.textContent = 'Submitted · ' + receipt.requestId
    field('rights').checked = false
  })
  return Promise.all([jobs.refresh(), showVersions()]).then(async () => {
    if (!signal.aborted && ctx.routeData?.version) {
      try { await reopen(ctx.routeData.version) }
      catch (error) { if (!signal.aborted) toast(error.message) }
    }
  })
}
