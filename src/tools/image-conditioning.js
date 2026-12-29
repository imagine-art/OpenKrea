import { get, set } from 'idb-keyval'
import { photos } from '../photos.js'
import { privateInputs } from './image-actions.js'
import { surface } from './references.js'
import { dataURL } from './media.js'
import { directedJobs } from './directed-jobs.js'
import { regionLayout } from './region-layout.js'
import { sceneHistory } from './scene-history.js'
import './image-conditioning.css'

const draftKey = 'image-guides-v1'
const mixKeys = Array.from({ length: 10 }, (_, i) => 'picture' + (i + 1))
const names = {
  appearance: 'Style picture', identity: 'Portrait', source: 'Picture to edit',
  ...Object.fromEntries(mixKeys.map((key, i) => [key, 'Style picture ' + (i + 1)])),
}
const controls = { intensity: 'Intensity', complexity: 'Complexity', movement: 'Movement' }
const ratios = ['1:1', '4:3', '3:2', '16:9', '2.35:1', '4:5', '3:4', '2:3', '9:16']
const shapes = { '1:1': 'square_hd', '16:9': 'landscape_16_9', '9:16': 'portrait_16_9' }
const weight = (key, title, value, max = 100, min = 5) =>
  `<label>${title}<input type="range" min="${min}" max="${max}" value="${value}" name="${key}"><output></output></label>`
function updateOutput(input) {
  input.nextElementSibling.value = input.value + (Object.hasOwn(controls, input.name) ? '' : '%')
}
function picker(key) {
  return `<div class="guidePicture" data-picture="${key}">
    <strong>${names[key]}</strong>
    <img alt="${names[key]}" hidden>
    <div class="row">
      <button type="button" data-library>Files</button>
      <button type="button" data-upload>Upload</button>
      <button type="button" data-clear>Remove</button>
    </div>
    ${key === 'source' ? '' : weight(key + 'Weight', 'Influence', key === 'identity' ? 75 : 50,
      100, mixKeys.includes(key) ? -100 : 5)}
  </div>`
}

// Draw the same orientation the user marked, without sending the original
// metadata. Normalized boxes stay fixed when a large photograph is reduced.
function pixels(image, edge) {
  if (!image.complete || !image.naturalWidth) throw Error('Wait for the picture to load or choose another one.')
  const ratio = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = surface(Math.max(1, Math.round(image.naturalWidth * ratio)),
    Math.max(1, Math.round(image.naturalHeight * ratio)))
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/webp', 0.96)
}

export function imageGuides(ctx, { refs = [], ids, kind = 'references', prompt = '', aspect, seed = '', board, guideFile }) {
  const { screen, db, runner, listFiles, assets, upload } = ctx
  const saved = guideFile && listFiles().find(item => item.id === guideFile)?.generationContext?.guide
  if (guideFile && !saved) throw Error('Restore the guided image in Files before reopening it.')
  const initial = privateInputs(runner, refs, listFiles(), ids).refs
  const panel = document.createElement('dialog')
  panel.className = 'imageGuides'
  panel.setAttribute('aria-labelledby', 'imageGuidesTitle')
  panel.innerHTML = `
    <div class="row"><h2 id="imageGuidesTitle">Guide an image</h2><button data-close>Close</button></div>
    <p>Blend styles, match a portrait or move objects in a picture. Generating uses your paid fal account.</p>
    <form class="studioPanel">
      <div class="row">
        <button type="button" data-undo>Undo</button><button type="button" data-redo>Redo</button>
        <button type="button" data-save>Save draft</button><button type="button" data-load>Reopen draft</button>
        <button type="button" data-example>Try example</button>
      </div>
      <label>Guide with<select name="kind">
        <option value="references">Style and identity · SDXL</option>
        <option value="mix">Style mix and movement · Krea 2</option>
        <option value="layout">Regions and movement · FLUX.3 Klein</option>
      </select></label>
      <fieldset data-mode="references">
        <div class="guidePair">${picker('appearance')}${picker('identity')}</div>
        <div class="row"><button type="button" data-swap>Swap pictures</button>
          <small>For identity, use a close portrait of one person. Likeness can vary.</small></div>
        <div class="row">
          <label>Trained style<select name="style">
            <option value="">None</option><option value="watercolor">Watercolor</option>
            <option value="crayon">Crayon</option><option value="embroidery">Embroidery</option>
          </select></label>
          ${weight('scale', 'Style strength', 100, 150)}
        </div>
        <small>These styles work with SDXL. <a href="#style">Use my trained FLUX styles separately ↗</a></small>
        <label>Shape<select name="shape">
          <option value="square_hd">Square</option><option value="square">Small square</option>
          <option value="landscape_4_3">4:3</option><option value="portrait_4_3">3:4</option>
          <option value="landscape_16_9">16:9</option><option value="portrait_16_9">9:16</option>
        </select></label>
      </fieldset>
      <fieldset data-mode="mix">
        <div class="row">
          <label>Model<select name="variant">
            <option value="krea2-turbo">Krea 2 Medium Turbo</option>
            <option value="krea2-medium">Krea 2 Medium</option>
            <option value="krea2-large">Krea 2 Large</option>
          </select></label>
          <label>Shape<select name="ratio">${ratios.map(ratio => '<option>' + ratio + '</option>').join('')}</select></label>
          <label>Creativity<select name="creativity">
            <option value="raw">Raw</option><option value="low">Low</option>
            <option value="medium" selected>Medium</option><option value="high">High</option>
          </select></label>
        </div>
        <small>Use lower creativity to follow your prompt closely. Set movement above zero for a more dynamic still picture.</small>
        <div class="guideSliders">${Object.entries(controls).map(([key, title]) => weight(key, title, 0, 100, -100)).join('')}</div>
        <small>Blend up to ten style pictures. Negative influence steers away from that look. Krea 2 chooses the file format.</small>
        <div class="guidePair">${mixKeys.map(picker).join('')}</div>
      </fieldset>
      <fieldset data-mode="layout">
        ${picker('source')}
        <div data-regions></div>
      </fieldset>
      <label>Describe the finished picture<textarea name="prompt" rows="3" maxlength="2000" required
        placeholder="A red sailboat on a still lake in early morning light"></textarea></label>
      <label>Save as<select name="format"><option value="png">PNG</option><option value="jpeg">JPEG</option></select></label>
      <details><summary>Advanced</summary>
        <label>Seed<input type="number" name="seed" min="0" max="2147483647" placeholder="Random"></label>
        <small>SDXL uses IP-Adapter Plus for style and Plus Face for identity. The optional LoRAs are trained on SDXL Base 1.0. Region edits use FLUX.3 Klein with object boxes.</small>
      </details>
      <small>Only the pictures shown in this mode, your directions and settings go to fal after review. Images fit within 2,048 pixels per side, or 1,024 for style mixes. Drafts stay in this browser.</small>
      <label class="guideRights"><input type="checkbox" name="rights" required>
        I have permission to upload and edit these pictures, including consent from anyone shown.</label>
      <div class="row"><button data-pair type="button" class="primary">Set up fal to generate</button>
        <button type="submit" class="primary" hidden>Review paid request</button></div>
    </form>
    <p role="status" data-note></p>
    <section class="jobList"><h2>Guided images</h2><div data-jobs></div></section>`
  screen.append(panel)
  const controller = new AbortController()
  const signal = AbortSignal.any([ctx.signal, controller.signal])
  panel.onclose = () => controller.abort()
  signal.addEventListener('abort', () => panel.remove(), { once: true })
  const find = selector => panel.querySelector(selector)
  const form = find('form')
  const field = name => form.elements.namedItem(name)
  const note = find('[data-note]')
  const say = message => { note.textContent = message }
  const send = directedJobs({ ...ctx, signal, id: 'references', dataURL, toast: say }, find('[data-jobs]'), {
    review(row, blob, entry) {
      const guide = entry.generationContext?.guide
      if (!guide) return
      const button = document.createElement('button')
      button.textContent = 'Reopen directions'
      button.onclick = () => {
        if (form.inert) return
        restore(guide)
        history.remember()
        panel.scrollTop = 0
        say('Directions reopened. Review your pictures and permissions.')
      }
      row.querySelector('.row').append(button)
    },
  })
  const inputs = [...form.querySelectorAll('[name]:not([type=checkbox])')]
  const pictures = Object.fromEntries(Object.keys(names).map(key =>
    [key, find('[data-picture="' + key + '"]')]))
  const image = key => pictures[key].querySelector('img')
  let links = { appearance: initial[0], identity: initial[1], source: initial[0] }
  const mix = board || initial
  mix.forEach((ref, i) => {
    links[mixKeys[i]] = ref
    if (mix.length > 2) field(mixKeys[i] + 'Weight').value = Math.round(100 / mix.length)
  })
  const regions = regionLayout({ root: find('[data-regions]'), image: image('source'), signal, changed })
  function source(ref) {
    if (ref?.id) return listFiles().find(item => item.id === ref.id && !item.deletedAt)?.src
    if (photos.includes(ref?.sample)) return ref.sample
    if (/^data:image\/(?:png|jpeg|webp);base64,/i.test(ref?.snapshot)) return ref.snapshot
  }
  function show() {
    const mode = field('kind').value
    for (const box of form.querySelectorAll('fieldset'))
      box.hidden = box.disabled = box.dataset.mode !== mode
    field('format').parentElement.hidden = mode === 'mix'
    const available = mixKeys.find(key => !links[key])
    for (const [key, holder] of Object.entries(pictures)) {
      if (mixKeys.includes(key)) holder.hidden = !links[key] && key !== available
      if (holder.closest('fieldset').hidden) continue
      const src = source(links[key])
      const preview = image(key)
      if (src && preview.getAttribute('src') !== src) preview.src = src
      if (!src) preview.removeAttribute('src')
      preview.hidden = !src
      holder.querySelector('[data-clear]').hidden = !links[key]
      holder.querySelector('strong').textContent = names[key] + (links[key] && !src ? ' · Restore in Files' : '')
      if (key !== 'source') field(key + 'Weight').parentElement.hidden = !src
    }
    find('[data-swap]').disabled = !links.appearance && !links.identity
    field('scale').parentElement.hidden = !field('style').value
    for (const input of inputs) if (input.type === 'range') updateOutput(input)
  }
  const defaults = Object.fromEntries(inputs.map(input => [input.name, input.value]))
  function read() {
    return {
      fields: Object.fromEntries(inputs.map(el => [el.name, el.value])),
      links: { ...links }, regions: regions.value(),
    }
  }
  function restore(value) {
    for (const input of inputs) input.value = value.fields[input.name] ?? defaults[input.name]
    field('rights').checked = false
    links = { ...value.links }
    show()
    regions.restore(value.regions)
  }
  function changed() {
    field('rights').checked = false
    show()
    history.remember()
  }
  field('kind').value = kind
  field('prompt').value = prompt
  field('shape').value = shapes[aspect] || 'square_hd'
  field('ratio').value = ratios.includes(aspect) ? aspect : '1:1'
  field('seed').value = seed
  if (saved) restore(saved)
  else show()
  const history = sceneHistory({ read, restore, signal, undo: find('[data-undo]'), redo: find('[data-redo]') })
  for (const input of inputs) {
    input.oninput = () => {
      field('rights').checked = false
      if (input.type === 'range') updateOutput(input)
    }
    input.onchange = changed
  }
  for (const [key, holder] of Object.entries(pictures)) {
    const choose = (src, id) => {
      if (signal.aborted || form.inert) return
      try {
        links[key] = src ? privateInputs(runner, [src], listFiles(), [id]).refs[0] : undefined
        if (key === 'source') regions.restore()
        changed()
      } catch (error) { say(error.message) }
    }
    holder.querySelector('[data-clear]').onclick = () => choose()
    holder.querySelector('[data-library]').onclick = () => assets(choose, true)
    holder.querySelector('[data-upload]').onclick = () => upload(choose, undefined, true)
  }
  find('[data-swap]').onclick = () => {
    links = { ...links, appearance: links.identity, identity: links.appearance }
    changed()
  }
  find('[data-example]').onclick = () => {
    if (field('kind').value === 'references') {
      links.appearance = { sample: photos[1] }
      links.identity = undefined
      field('style').value = 'watercolor'
      field('prompt').value = 'A red sailboat on a still lake in early morning light'
    } else if (field('kind').value === 'mix') {
      for (const key of mixKeys) delete links[key]
      links.picture1 = { sample: photos[1] }
      links.picture2 = { sample: photos[7] }
      field('picture1Weight').value = 60
      field('picture2Weight').value = 40
      field('movement').value = 65
      field('prompt').value = 'A sailboat races along a moonlit lake, leaving a bright wake.'
    } else {
      links.source = { sample: photos[1] }
      field('prompt').value = 'A tiny <boat> floats on the lake between the mountains.'
      regions.restore({ selected: 0, side: 'to', items: [{
        action: 'add', label: 'boat', description: 'A small boat with a bright red sail',
        from: { x_min: 0.1, y_min: 0.55, x_max: 0.3, y_max: 0.8 },
        to: { x_min: 0.48, y_min: 0.55, x_max: 0.64, y_max: 0.8 },
      }] })
    }
    changed()
  }
  find('[data-save]').onclick = async () => {
    try {
      await set(draftKey, read(), db)
      say('Draft saved. Keep linked pictures in Files.')
    } catch { say('Could not save the draft. Free space in this browser.') }
  }
  find('[data-load]').onclick = async () => {
    try {
      const value = await get(draftKey, db)
      if (!value) return say('Save a draft first.')
      if (signal.aborted || form.inert) return
      restore(value)
      history.remember()
      say('Draft reopened. Review your pictures and permissions.')
    } catch { say('Could not reopen this draft. Check browser storage.') }
  }
  function connection() {
    const ready = runner.hostedReady('fal')
    const pair = find('[data-pair]')
    pair.classList.toggle('primary', !ready)
    pair.textContent = ready ? 'fal settings' : 'Set up fal to generate'
    find('button[type=submit]').hidden = !ready
    field('rights').checked = false
  }
  connection()
  window.addEventListener('enginechange', connection, { signal })
  ctx.$('settings')?.addEventListener('close', connection, { signal })
  find('[data-pair]').onclick = () => runner.pair('fal')
  find('[data-close]').onclick = () => panel.close()
  panel.onkeydown = event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.isComposing || form.inert) return
    const key = event.key.toLowerCase()
    if (key !== 's' && event.target.matches('input, textarea, select')) return
    const action = key === 's' ? 'save' : key === 'y' || (key === 'z' && event.shiftKey)
      ? 'redo' : key === 'z' ? 'undo' : null
    if (!action) return
    event.preventDefault()
    find('[data-' + action + ']').click()
  }
  form.onsubmit = async event => {
    event.preventDefault()
    if (form.inert || signal.aborted) return
    if (!runner.hostedReady('fal')) return runner.pair('fal')
    form.inert = true
    say('Preparing review…')
    try {
      const mode = field('kind').value
      const layout = mode === 'layout'
      const mixing = mode === 'mix'
      const kind = mixing ? field('variant').value : mode
      const prompt = field('prompt').value.trim()
      if (!prompt) throw Error('Describe the finished picture first.')
      const body = { kind, prompt, rights: field('rights').checked }
      if (field('seed').value !== '') body.seed = +field('seed').value
      const conditioning = { seed: body.seed }
      if (mixing) body.pictures = []
      else body.format = conditioning.format = field('format').value
      const guide = read()
      // Retain only the inputs of this request, never the other mode's private pictures.
      const keys = (mixing ? mixKeys : layout ? ['source'] : ['appearance', 'identity']).filter(key => links[key])
      guide.links = Object.fromEntries(keys.map(key => [key, links[key]]))
      if (!layout) delete guide.regions
      const details = {
        model: mixing ? field('variant').selectedOptions[0].text :
          layout ? 'FLUX.3 Klein · Region edit' : 'SDXL Base · Guided image',
        recipe: { draft: prompt, provider: 'fal', referenceCount: keys.length },
        conditioning, generationContext: { refs: Object.values(guide.links), guide },
      }
      const summary = [prompt]
      for (const key of keys) {
        const src = source(links[key])
        if (!src || image(key).getAttribute('src') !== src)
          throw Error('Restore the picture in Files or choose another one.')
        const bytes = pixels(image(key), mixing ? 1024 : 2048)
        if (!mixing) body[key] = bytes
        if (!layout) {
          const name = key + 'Weight'
          const strength = +field(name).value / 100
          if (mixing) body.pictures.push({ image: bytes, strength })
          else body[name] = strength
          conditioning[name] = strength
          summary.push(names[key] + ' · ' + field(name).value + '%')
        }
      }
      if (mixing) {
        body.ratio = conditioning.shape = field('ratio').value
        body.creativity = conditioning.creativity = field('creativity').value
        summary.push(body.ratio + ' · ' + body.creativity + ' creativity')
        for (const [key, title] of Object.entries(controls)) {
          body[key] = conditioning[key] = +field(key).value
          summary.push(title + ' · ' + body[key])
        }
        if (keys.length) summary.push('Style references can raise the price above the base rate.')
      } else if (layout) {
        body.boxes = regions.boxes()
        if (!body.source || !body.boxes.length) throw Error('Choose a picture and mark a region first.')
        conditioning.regions = body.boxes.length
        summary.push('One picture to edit', ...body.boxes.map(box => box.label + ' · ' + box.description))
      } else {
        body.shape = field('shape').value
        conditioning.shape = field('shape').selectedOptions[0].text
        summary.push(conditioning.shape)
        if (field('style').value) {
          body.style = field('style').value
          conditioning.style = field('style').selectedOptions[0].text
          body.scale = conditioning.scale = +field('scale').value / 100
          summary.push(conditioning.style + ' · ' + field('scale').value + '%')
        }
        if (!body.appearance && !body.identity && !body.style)
          throw Error('Choose a style picture, a portrait or a trained style.')
      }
      if (new Blob([JSON.stringify(body)]).size > 16 * 1024 * 1024 - 1024)
        throw Error('The pictures are too large to send together. Choose smaller pictures.')
      if (body.format) summary.push(body.format.toUpperCase())
      if (body.seed != null) summary.push('Seed ' + body.seed)
      const receipt = await send(body, details, summary.join('\n'))
      if (receipt) field('rights').checked = false
      if (!receipt) say('Cancelled before sending.')
      else if (note.textContent === 'Preparing review…') say('Sent to fal. Check the job below.')
    } catch (error) {
      say(error.message)
    } finally {
      form.inert = false
    }
  }
  panel.showModal()
}
