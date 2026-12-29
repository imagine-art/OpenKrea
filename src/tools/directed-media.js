import { get, set } from 'idb-keyval'
import { sceneHistory } from './scene-history.js'
import { directedJobs } from './directed-jobs.js'
import { transferFields, bindTransfer } from './video-transfer.js'
import { resolveStyle } from './style-access.js'
import exampleSpeech from '../../docs/runs/speech/output.wav?url'
import './directed-media.css'

const introductions = {
  lipsync: ['Sync speech', 'Make a portrait speak from a script or recording, or match a video to new speech.'],
  recast: ['Replace a subject', 'Use up to four pictures to change a person, outfit, object or setting in a video.'],
  style: ['Create with a style', 'Use a trained look to make a new picture from a description.'],
}

function pictureFields() {
  return `<fieldset data-mode="style">
    <label>Trained style<select name="trained"><option value="">Choose a style or add a link below</option></select></label>
    <div class="row"><a href="#train">Train a new style ↗</a><a href="#workspace?tab=styles">Style library ↗</a></div>
    <output data-release hidden></output>
    <label>Style strength<input name="scale" type="range" min="1" max="200" value="100"><output></output></label>
    <details data-link><summary>Advanced · Custom FLUX weights</summary>
      <label>LoRA weights<input name="path" type="url" placeholder="https://fal.media/…"></label>
      <small>Only use a matching FLUX adapter from fal. Other model families are incompatible.</small>
    </details>
    </fieldset>
    <label>Describe the result<textarea name="description" aria-label="Prompt" required maxlength="2000" rows="3" placeholder="A blue porcelain teapot beside a sunlit lemon tree"></textarea></label>
    <div class="row" data-shape>
      <label>Shape<select name="shape"><option value="landscape_4_3">4:3</option><option value="portrait_4_3">3:4</option>
      <option value="square_hd">Square</option><option value="landscape_16_9">16:9</option><option value="portrait_16_9">9:16</option></select></label>
      <label>Format<select name="format"><option value="png">PNG</option><option value="jpeg">JPEG</option></select></label>
    </div>
    <details><summary>Advanced · Repeatability</summary><label>Seed<input type="number" name="seed" min="0" max="2147483647" placeholder="Random"></label></details>`
}

export async function directedMedia(ctx) {
  const { id, screen, db, runner, signal, routeData } = ctx
  const picture = id === 'style'
  const lip = id === 'lipsync'
  const [title, intro] = introductions[id]
  const key = 'directed-draft-' + id
  screen.innerHTML = `<div class="mediaStudio directed">
    <div class="directHeader"><nav><a href="#${picture ? 'image' : 'video'}">← ${picture ? 'Image' : 'Video'}</a>
      ${picture ? '<a href="#train">Training</a>' : '<a href="#lipsync">Sync speech</a><a href="#recast">Replace a person</a>'}
      <a href="#files">Files</a></nav>
      <h1>${title}</h1><p>${intro}</p>
    </div>
    <form class="studioPanel">
      <div class="row"><button type="button" data-undo>Undo</button><button type="button" data-redo>Redo</button>
        <button type="button" data-save>Save draft</button><button type="button" data-load>Reopen draft</button>
        <button type="button" data-example>${lip ? 'Try sample speech' : 'Use example directions'}</button>
      </div>
      ${picture ? pictureFields() : transferFields(id)}
      <small>Drafts stay in this browser. Rendering uses your paid fal account. Review the files and settings before uploading.</small>
      <div class="row"><button type="button" id="pairMedia">Set up fal</button>
        <button type="submit" class="primary">Review paid request →</button></div>
    </form><output data-note role="status"></output>
    <section class="jobList"><h2>Recent jobs</h2><div id="mediaJobs"></div></section></div>`
  const find = selector => screen.querySelector(selector)
  const form = find('form')
  const field = name => form.elements.namedItem(name)
  const note = find('[data-note]')
  const transfer = picture ? null : bindTransfer({ ...ctx, form })
  const submit = directedJobs(ctx, find('#mediaJobs'), transfer)
  const fail = error => { if (!signal.aborted) note.textContent = error.message || 'Try another file.' }
  const guard = fn => async () => {
    if (form.inert) return
    form.inert = true
    try { await fn() } catch (error) { fail(error) } finally { form.inert = false }
  }
  let jobs = []
  let workspaceStyle = routeData?.workspaceStyle
  let restoring = false
  const rights = input => /rights/i.test(input.name)
  function draw() {
    transfer?.draw()
    if (lip) find('[data-example]').textContent = field('speechMode').value === 'portrait-script'
      ? 'Use sample script' : 'Try sample speech'
    if (!picture) return
    field('scale').nextElementSibling.value = field('scale').value + '%'
    const release = find('[data-release]')
    release.hidden = !workspaceStyle
    release.textContent = workspaceStyle ? workspaceStyle.name + ' · Version ' + workspaceStyle.version : ''
  }
  // The UI repeats a fieldset for every reference. Store each picture and
  // description by position. Neither upload consent nor a shared URL is saved.
  function fields() {
    const counts = new Map()
    return [...form.querySelectorAll('input[name],select[name],textarea[name]')].map(input => {
      const count = counts.get(input.name) || 0
      counts.set(input.name, count + 1)
      return [input.name + (count || ''), input]
    })
  }
  function read() {
    const values = {}, files = {}
    for (const [key, input] of fields()) {
      if (rights(input)) continue
      if (input.type === 'file') files[key] = input.files[0]
      else if (key === 'path' && workspaceStyle) values.path = ''
      else values[key] = input.type === 'checkbox' ? input.checked : input.value
    }
    return {
      values, files, workspaceStyle, people: form.querySelectorAll('[data-reference]').length,
      details: [...form.querySelectorAll('details')].map(el => el.open),
    }
  }
  function restore(saved, current) {
    restoring = true
    try {
      workspaceStyle = saved.workspaceStyle
      transfer?.resize(Math.max(1, Math.min(4, saved.people || 1)))
      for (const [key, input] of fields()) {
        if (rights(input)) input.checked = false
        else if (input.type === 'file') transfer.setFile(input, saved.files[key])
        else {
          const legacy = { syncMode: 'sync', keepSound: 'keepAudio' }
          const value = saved.values[key] ?? saved.values[legacy[key]]
          if (value !== undefined) input[input.type === 'checkbox' ? 'checked' : 'value'] = value
        }
      }
      if (current) field('path').value = current.weights
      form.querySelectorAll('details').forEach((el, i) => { el.open = !!saved.details?.[i] })
      draw()
    } finally { restoring = false }
  }
  form.inert = true
  if (picture) {
    jobs = (await get('jobs-train', db).catch(() => []) || [])
      .filter(job => job.url && (!job.kind || job.kind === 'train'))
    if (signal.aborted) return
    jobs.forEach(job => field('trained').add(new Option(job.trigger || job.title || job.requestId, job.requestId)))
    field('trained').onchange = () => {
      workspaceStyle = null
      const job = jobs.find(item => item.requestId === field('trained').value)
      field('path').value = job?.url || ''
      if (job?.trigger && !field('description').value.includes(job.trigger))
        field('description').value = job.trigger + ' ' + field('description').value
      find('[data-link]').open = !job
      draw()
    }
    field('path').oninput = () => {
      field('trained').value = ''
      workspaceStyle = null
    }
    if (routeData?.weights) {
      field('path').value = routeData.weights
      if (!workspaceStyle)
        field('trained').value = jobs.find(job => job.url === routeData.weights &&
          (!routeData.styleJob || job.requestId === routeData.styleJob))?.requestId || ''
    }
    field('description').value = routeData?.prompt || (routeData?.trigger ? routeData.trigger + ' ' : '')
    field('path').oninvalid = () => { find('[data-link]').open = true }
  }
  draw()
  const history = sceneHistory({ undo: find('[data-undo]'), redo: find('[data-redo]'), read, restore, signal })
  form.inert = false
  form.oninput = draw
  form.onchange = event => {
    if (!restoring && !rights(event.target)) history.remember()
  }
  form.addEventListener('click', event => {
    if (event.target.matches('[data-add],[data-remove]')) history.remember()
  })
  find('[data-example]').onclick = guard(async () => {
    if (lip && field('speechMode').value !== 'portrait-script') {
      const response = await fetch(exampleSpeech, { signal })
      if (!response.ok) throw Error('Could not open the narration. Choose your own recording.')
      transfer.setFile(field('audio'), new File([await response.blob()], 'Example narration.wav', { type: 'audio/wav' }))
      note.textContent = 'Sample narration added. Choose a portrait or video you have permission to edit.'
      return
    }
    if (lip) {
      field('script').value = 'Welcome to my pottery studio. Today I’ll show you how to shape a bowl.'
      field('voiceDescription').value = 'Warm, clear and conversational'
    } else if (picture) {
      const job = jobs.find(item => item.requestId === field('trained').value)
      const trigger = workspaceStyle ? (await resolveStyle(workspaceStyle, signal)).trigger : job?.trigger
      field('description').value = (trigger ? trigger + ' ' : '') +
        'A blue porcelain teapot beside a sunlit lemon tree, glazed ceramic and soft shadows'
    } else {
      find('[name=target]').value = 'The speaker in the blue jacket on the left'
      field('extra').value = 'Keep the camera movement, the window light and the room unchanged.'
    }
    if (!picture) field('rights').checked = false
    history.remember()
  })
  find('[data-save]').onclick = guard(async () => {
    await set(key, read(), db)
    note.textContent = 'Draft saved on this device, including selected files.'
  })
  find('[data-load]').onclick = guard(async () => {
    const saved = await get(key, db)
    if (!saved) throw Error('Save a draft on this device first.')
    const current = saved.workspaceStyle && await resolveStyle(saved.workspaceStyle, signal)
    signal.throwIfAborted()
    restore(saved, current)
    history.remember()
    note.textContent = picture ? 'Style draft reopened.' : 'Draft reopened. Check permissions again before uploading.'
  })
  find('#pairMedia').onclick = () => runner.pair('fal')
  async function submitStyle() {
    const prompt = field('description').value.trim()
    const path = field('path').value
    if (!prompt) throw Error('Describe the picture first.')
    if (!workspaceStyle && !/^https:\/\/(?:[\w-]+\.)*fal\.media\//.test(path)) {
      find('[data-link]').open = true
      throw Error('Select a trained FLUX style or add its fal.media link in Advanced.')
    }
    const job = jobs.find(item => item.requestId === field('trained').value && item.url === path)
    const payload = {
      kind: id, path, scale: +field('scale').value / 100, prompt,
      shape: field('shape').value, format: field('format').value,
      seed: field('seed').value === '' ? undefined : +field('seed').value,
    }
    const model = 'FLUX · Trained style'
    const recipe = { draft: prompt, model, provider: 'fal', aspect: field('shape').selectedOptions[0].text,
      format: payload.format, seed: payload.seed }
    const info = { model, workspaceStyle, recipe, styleJob: job?.requestId, trigger: job?.trigger, scale: payload.scale }
    const summary = [prompt, workspaceStyle ? workspaceStyle.name + ' v' + workspaceStyle.version : job?.trigger || 'Custom weights',
      field('scale').value + '%', recipe.aspect, payload.format, 'Seed ' + (payload.seed ?? 'random')].join(' · ')
    return submit(payload, info, summary, undefined, workspaceStyle && (async body => {
      const current = await resolveStyle(workspaceStyle, signal)
      body.path = current.weights
      info.trigger = current.trigger
    }))
  }
  async function submitClip() {
    const request = await transfer.read()
    const selected = [...form.querySelectorAll('[type=file]:enabled')].map(input => input.files[0].name)
    const summary = [selected.join(', ')]
    let model, seconds
    if (request.kind.startsWith('portrait-')) {
      model = 'VEED Fabric · ' + request.resolution
      if (request.text) summary.push(request.text, request.voiceDescription)
      else seconds = find('#faceAudio').duration
    } else if (lip) {
      model = field('lipModel').selectedOptions[0].text
      summary.push(field('syncMode').selectedOptions[0].text)
    } else {
      model = field('editModel').selectedOptions[0].text
      seconds = find('#faceVideo').duration
      summary.push(...request.people.map((person, i) => (i + 1) + '. ' + person.target),
        request.prompt, request.keepSound ? 'Keep sound' : 'Mute original sound')
    }
    return submit(request, { model, keepSound: request.keepSound }, summary.filter(Boolean).join('\n'), seconds)
  }
  form.onsubmit = event => {
    event.preventDefault()
    if (!runner.hostedReady('fal')) return runner.pair('fal')
    note.textContent = 'Preparing your review…'
    guard(async () => {
      const requestId = await (picture ? submitStyle() : submitClip())
      note.textContent = requestId ? 'Submitted. Check progress in Recent jobs.' : 'Cancelled before sending.'
    })()
  }
}
