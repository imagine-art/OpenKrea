import { studioShortcuts } from './studio-shortcuts.js'
import { saveView } from './save-view.js'
import { get, set } from 'idb-keyval'
import { palette } from './color-samples.js'
import { surface, loadImage, openImageGuides } from './references.js'
import { colorPreview, editLayer, frameKey, framePicture, fillFrame } from './edit-render.js'
import { photos } from '../photos.js'
import './photo-editor.css'

const slider = (id, label, initial, min = 0, max = 100) =>
  `<div class="photoSlider"><label for="${id}">${label}</label><button data-zero="${id}" aria-label="Reset ${label}" title="Reset ${label}">↶</button><input id="${id}" aria-label="${label}" type="range" min="${min}" max="${max}" value="${initial}" data-edit><output for="${id}"></output></div>`
const paint = (id, label, color) =>
  `<label>${label}<input id="${id}" type="color" value="${color}" data-edit></label>`
const lights = (id, label) => `<section class="lamp" data-lamp="${id}">
 <button data-place="${id}" aria-pressed="false">Place ${label.toLowerCase()} on image</button>
 ${paint(id + 'Color', label + ' color', id === 'key' ? '#ffe2b6' : '#609cff')}
 ${slider(id + 'Power', label + ' intensity', 0, -100, 100)}
 ${slider(id + 'Radius', 'Spread', 42, 5, 150)}
 ${slider(id + 'X', 'Across', id === 'key' ? 25 : 75)}
 ${slider(id + 'Y', 'Down', 35)}
 </section>`
const storage = 'photo-editor-project-v1'

export async function photoEditor(context) {
  const {
    screen, $, assets, upload, signal, src, openAsset, openTool, routeData,
    runner, go, place, save, toast, db, label, ...library
  } = context
  const project = routeData?.project
  const original = project?.source || src || photos[5]
  const img = await loadImage(original)
  let stored = await get(storage, db).catch(() => {
    if (!signal.aborted) toast('Saved edits are unavailable. Check browser storage.')
  })
  if (signal.aborted) return
  screen.innerHTML = `<div class="editDesk photoLab">
    <section class="photoStage">
      <div class="row">
        <button id="uploadPhoto">Upload</button><button id="savedAsset">Select asset</button>
        <button id="resumePhoto" ${stored ? '' : 'hidden'}>Resume edits</button>
        <small id="resolutionInfo"></small>
      </div>
      <div id="picture"><canvas id="result" aria-label="Editable preview"></canvas><canvas id="before" aria-hidden="true"></canvas></div>
      <div class="row photoCompare">
        <button id="photoUndo">Undo</button><button id="photoRedo">Redo</button>
        <label>Compare<input type="range" id="compare" value="0" aria-label="Compare with source"></label>
        <button id="resetPhoto">Reset</button>
      </div>
    </section>
    <section class="properties photoPanel">
      <div class="row"><h2>Edit</h2><span class="space"></span><button id="keep" class="primary">Save to Files</button></div>
      <label>Crop<select id="aspect" data-edit>${['Original', '1:1', '4:5', '3:2', '2:3', '9:16', '16:9'].map((v) => '<option>' + v + '</option>').join('')}</select></label>
      <details id="adjustments" open><summary>Adjustments</summary>
        ${slider('light', 'Brightness', 100, 20, 180)}${slider('contrast', 'Contrast', 100, 20, 180)}
        ${slider('color', 'Saturation', 100, 0, 200)}${slider('temperature', 'Temperature', 0, -100, 100)}
        ${slider('hue', 'Hue', 0, -180, 180)}
        <button id="resetColors">Reset adjustments</button>
      </details>
      <details id="expandPanel"><summary>Crop and extend</summary>
        ${slider('zoom', 'Zoom', 100, 100, 300)}${slider('pan', 'Horizontal focus', 50)}${slider('rise', 'Vertical focus', 50)}
        <p>Extend edges by a percentage of the crop. Use the mirror preview as it is, or generate a new border below.</p>
        ${['left', 'right', 'top', 'bottom'].map((id) => slider(id, id[0].toUpperCase() + id.slice(1), 0)).join('')}
      </details>
      <details id="lighting"><summary>Lights</summary><p>Select a light and drag on the picture. Negative intensity darkens the area.</p>
        ${lights('key', 'Key')}${lights('fill', 'Fill')}
      </details>
      <details id="cameraPanel"><summary>Camera framing</summary>
        <p>Change the perspective of the flat image. Empty corners stay transparent.</p>
        ${slider('turn', 'Turn', 0, -60, 60)}${slider('tilt', 'Tilt', 0, -60, 60)}${slider('roll', 'Roll', 0, -45, 45)}
      </details>
      <details id="palettePanel"><summary>Color palette</summary>
        <div id="sampledColors"></div>
        <button id="samplePalette">Sample another picture</button>
        ${paint('tone', 'Tint', '#8796ce')}${slider('photoMix', 'Tint mix', 0)}
      </details>
      <details id="photoAI"><summary>Redraw locally</summary>
        <p id="redrawHint"></p>
        <textarea id="editPrompt" aria-label="Edit instruction" placeholder="Describe the new content" maxlength="1900" data-edit></textarea>
        ${slider('editStrength', 'Strength', 70, 5, 100)}
        <button id="redrawPhoto">Redraw</button>
        <button id="cancelPhoto" hidden>Stop</button>
      </details>
      <small id="editStatus" role="status">Make adjustments without changing the original. Save edits to reopen this project.</small>
      <div class="row"><button id="savePhoto">Save edits</button><button id="exportArt">Download PNG</button></div>
      <div class="row" id="photoLinks"><button id="send">Send to Realtime</button>
        <button id="photoRegions">Move objects · paid fal</button></div>
    </section>
  </div>`
  const canvas = $('result'),
    before = $('before'),
    status = $('editStatus')
  const fields = [...screen.querySelectorAll('[data-edit]')]
  const values = () =>
    Object.fromEntries(fields.map((el) => [el.id, el.type === 'range' ? +el.value : el.value]))
  const initial = values()
  let layer, key, frame, lastKey, active, selected, pointer
  let swatches = project?.swatches || palette(img)
  const layers = surface(1, 1)
  function write(input) {
    for (const el of fields) if (input[el.id] !== undefined) el.value = input[el.id]
  }
  function samples() {
    $('sampledColors').replaceChildren(
      ...swatches.map((color) => {
        const button = document.createElement('button')
        button.title = 'Tint ' + color
        button.style.background = color
        button.onclick = () => {
          $('tone').value = color
          if (+$('photoMix').value === 0) $('photoMix').value = '60'
          revise()
        }
        return button
      }),
    )
  }
  const snapshot = () => ({ fields: values(), layer, key, swatches })
  let revisions = [snapshot()],
    index = 0
  if (project) {
    // Earlier saves held one frame. Decode each distinct redraw once, even if
    // many revisions adjust the same layer.
    const images = new Map()
    const saved = project.revisions || [
      { ...project, fields: { ...project.fields, editPrompt: project.prompt || '' } },
    ]
    revisions = await Promise.all(
      saved.map(async ({ fields, layer, swatches }) => {
        if (layer && !images.has(layer)) images.set(layer, loadImage(layer))
        return { fields, layer: await images.get(layer), key: frameKey(fields), swatches }
      }),
    )
    if (signal.aborted) return
    index = project.index ?? 0
    ;({ layer, key, swatches } = revisions[index])
    write(revisions[index].fields)
    if (project.panels)
      for (const panel of screen.querySelectorAll('.photoPanel details'))
        panel.open = project.panels.includes(panel.id)
    $('compare').value = project.compare ?? 0
    status.textContent = 'Saved controls restored. You can keep editing.'
  }
  function redrawLabel() {
    const setup = runner.mode() !== 'comfyui'
    $('redrawHint').textContent =
      (setup ? 'Connect a local model first. ' : '') +
      (frame.expanded
        ? 'Redraw the added border. The inner crop stays protected.'
        : 'Use the current picture as a reference. The entire photo can change.')
    $('redrawPhoto').textContent = setup
      ? 'Set up local redraw'
      : frame.expanded ? 'Generate border' : 'Redraw picture'
  }
  window.addEventListener('enginechange', redrawLabel, { signal })
  function preview() {
    const p = values(),
      geometry = frameKey(p)
    if (geometry !== lastKey) {
      lastKey = geometry
      frame = framePicture(img, p)
      if (key !== geometry) layer = undefined
      before.width = frame.canvas.width
      before.height = frame.canvas.height
      before.getContext('2d').drawImage(frame.canvas, 0, 0)
    }
    if (layer) fillFrame(frame, layers, layer)
    colorPreview(layer ? layers : frame.canvas, canvas, p)
    for (const field of fields)
      if (field.type === 'range') field.nextElementSibling.value = field.value
    $('resolutionInfo').textContent =
      (!src && !project ? 'Example · ' : '') + canvas.width + ' × ' + canvas.height
    redrawLabel()
    $('photoUndo').disabled = index === 0
    $('photoRedo').disabled = index === revisions.length - 1
  }
  function revise() {
    if (active) return
    preview()
    const next = snapshot(),
      previous = revisions[index]
    if (
      previous.layer === next.layer &&
      previous.swatches === next.swatches &&
      JSON.stringify(previous.fields) === JSON.stringify(next.fields)
    )
      return
    revisions.splice(index + 1)
    revisions.push(next)
    if (revisions.length > 16) revisions.shift()
    index = revisions.length - 1
    $('photoUndo').disabled = false
    $('photoRedo').disabled = true
  }
  function restore(i) {
    if (i < 0 || i >= revisions.length || active) return
    index = i
    const item = revisions[i]
    layer = item.layer
    key = item.key
    swatches = item.swatches
    write(item.fields)
    samples()
    preview()
  }
  $('photoUndo').onclick = () => restore(index - 1)
  $('photoRedo').onclick = () => restore(index + 1)
  studioShortcuts({ signal, undo: $('photoUndo'), redo: $('photoRedo'), save: $('savePhoto') })
  for (const reset of screen.querySelectorAll('[data-zero]')) {
    const id = reset.dataset.zero
    reset.onclick = () => {
      $(id).value = initial[id]
      revise()
    }
  }
  $('resetColors').onclick = () => {
    const { light, contrast, color, temperature, hue } = initial
    write({ light, contrast, color, temperature, hue })
    revise()
  }
  $('resetPhoto').onclick = () => {
    write(initial)
    layer = undefined
    swatches = palette(img)
    samples()
    revise()
  }
  for (const field of fields) {
    if (field.id !== 'editPrompt') field.oninput = preview
    field.onchange = revise
  }
  $('compare').oninput = () => {
    before.style.clipPath = 'inset(0 ' + (100 - +$('compare').value) + '% 0 0)'
  }
  $('compare').oninput()
  function activate(id) {
    selected = id
    canvas.classList.toggle('placing', !!selected)
    for (const button of screen.querySelectorAll('[data-place]'))
      button.setAttribute('aria-pressed', String(button.dataset.place === id))
  }
  for (const button of screen.querySelectorAll('[data-place]'))
    button.onclick = () => activate(selected === button.dataset.place ? null : button.dataset.place)
  if (project?.selected && $('lighting').open) activate(project.selected)
  $('lighting').ontoggle = () => {
    if (!$('lighting').open) activate(null)
  }
  function drag(e) {
    if (!selected || e.pointerId !== pointer) return
    const box = canvas.getBoundingClientRect(),
      scale = Math.min(box.width / canvas.width, box.height / canvas.height)
    const pos = (v, center, size) => Math.round(50 + (100 * (v - center)) / (size * scale))
    $(selected + 'X').value = pos(e.clientX, box.x + box.width / 2, canvas.width)
    $(selected + 'Y').value = pos(e.clientY, box.y + box.height / 2, canvas.height)
    if (+$(selected + 'Power').value === 0) $(selected + 'Power').value = '60'
    preview()
  }
  canvas.onpointerdown = (e) => {
    if (!selected || active || pointer !== undefined) return
    pointer = e.pointerId
    canvas.setPointerCapture(pointer)
    drag(e)
  }
  canvas.onpointermove = drag
  canvas.onlostpointercapture = () => {
    pointer = undefined
    revise()
  }
  $('samplePalette').onclick = () =>
    assets(async (url) => {
      try {
        const other = await loadImage(url)
        if (signal.aborted) return
        swatches = palette(other)
        samples()
        revise()
      } catch {
        toast('Choose another picture.')
      }
    })
  $('cancelPhoto').onclick = () => active?.abort()
  $('redrawPhoto').onclick = async () => {
    if (active) return
    if (runner.mode() !== 'comfyui') return runner.pair('comfyui')
    const prompt = $('editPrompt').value.trim()
    if (!prompt) return (status.textContent = 'Describe the new content first.')
    active = new AbortController()
    const abort = AbortSignal.any([signal, active.signal])
    const controls = [
      ...screen.querySelectorAll('.photoLab :is(input,select,button,textarea)'),
    ].filter((el) => el !== $('cancelPhoto') && !el.disabled)
    controls.forEach((el) => (el.disabled = true))
    $('cancelPhoto').hidden = false
    status.textContent = 'Rendering on the local computer…'
    try {
      const result = await editLayer(
        runner,
        frame,
        frame.expanded ? frame.canvas : canvas,
        prompt,
        +$('editStrength').value,
        abort,
      )
      if (!frame.expanded) {
        const { light, contrast, color, temperature, hue, photoMix, keyPower, fillPower } = initial
        write({ light, contrast, color, temperature, hue, photoMix, keyPower, fillPower })
      }
      layer = result
      key = lastKey
      status.textContent = 'Redraw ready. Changing the frame clears this layer. Use Undo to return.'
    } catch (e) {
      if (!signal.aborted)
        status.textContent = abort.aborted
          ? 'Stopped. The local service may finish in the background.'
          : e.message
    } finally {
      active = undefined
      if (!signal.aborted) {
        controls.forEach((el) => (el.disabled = false))
        $('cancelPhoto').hidden = true
        revise()
      }
    }
  }
  $('savePhoto').onclick = async () => {
    try {
      revise()
      const latest = {
        source: original,
        index,
        revisions: revisions.map(({ fields, swatches, layer }) => ({ fields, swatches, layer: layer?.src })),
        compare: $('compare').value,
        selected,
        panels: Array.from(screen.querySelectorAll('.photoPanel details[open]'), (panel) => panel.id),
      }
      await set(storage, latest, db)
      if (!signal.aborted) {
        stored = latest
        $('resumePhoto').hidden = false
        status.textContent = 'Edits saved in this browser.'
        toast('Edits saved.')
      }
    } catch {
      toast('Storage is full. Download a PNG instead.')
    }
  }
  $('resumePhoto').onclick = () => openTool('edit', { project: stored })
  $('savedAsset').onclick = () => assets((url) => openAsset('edit', url))
  $('uploadPhoto').onclick = () => upload((url) => openAsset('edit', url))
  $('exportArt').onclick = () => canvas.toBlob((blob) => save(blob, 'edit.png'))
  $('photoRegions').onclick = () => openImageGuides(context, {
    kind: 'layout', refs: [canvas.toDataURL()], prompt: $('editPrompt').value,
  })
  saveView({ ...library, signal, go, toast }, $('keep'), canvas, () => 'Edit · ' + new Date().toLocaleTimeString())
  $('send').onclick = async () => {
    try {
      await place(canvas.toDataURL())
      if (!signal.aborted) go('realtime')
    } catch {
      if (!signal.aborted) toast('Could not add the picture. Download a PNG and open it in Realtime.')
    }
  }
  for (const tool of ['retouch', 'image', 'enhancer', 'animate']) {
    const button = document.createElement('button')
    button.textContent = tool === 'image' ? 'Make variations' : label(tool)
    button.onclick = () => openAsset(tool, canvas.toDataURL())
    $('photoLinks').append(button)
  }
  samples()
  preview()
}
