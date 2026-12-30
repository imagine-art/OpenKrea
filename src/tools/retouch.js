import { editHistory } from './edit-history.js'
import { studioShortcuts } from './studio-shortcuts.js'
import { savePicture } from './file-import.js'
import { chooseProject, listProjects, readProject, saveProject } from './saved-projects.js'
import { photos } from '../photos.js'
import { loadImage, surface } from './references.js'
import { colorSelection } from './color-selection.js'
import { changeRegion, mapRegionLayers, regionCanvas, regionPng } from './region.js'
import './retouch.css'

const storage = 'region-project-v1'
const fields = ['wandTolerance', 'maskSize', 'regionEffect', 'regionColor', 'regionMix', 'regionPrompt']

export async function retouch(ctx) {
  const { screen, $, assets, upload, openAsset, save, toast, signal, src, runner, badge, db } = ctx
  let example = !src
  const choose = (url) => {
    if (!signal.aborted) openAsset('retouch', url)
  }
  let img
  try {
    img = await loadImage(src || photos[14])
  } catch {
    if (signal.aborted) return
    toast('Could not open the picture. Choose another one.')
    if (src) return retouch({ ...ctx, src: undefined })
    return assets(choose)
  }
  let projectId = crypto.randomUUID()
  const stored = await listProjects(db, storage).catch(() => {
    if (!signal.aborted) toast('Saved edits are unavailable. Check browser storage.')
    return []
  })
  if (signal.aborted) return
  const fit = Math.min(1, 1536 / Math.max(img.width, img.height))
  let width = Math.max(1, Math.round(img.width * fit))
  let height = Math.max(1, Math.round(img.height * fit))
  screen.innerHTML = `
    <div class="regionDesk">
      <section class="regionArt">
        <div class="row">
          <button id="regionUpload">Upload</button><button id="regionAsset">Select asset</button>
          <small id="regionSize"></small>
        </div>
        <div class="regionStage"><canvas id="regionCanvas" width="${width}" height="${height}" aria-label="Draw a selection"></canvas></div>
        <div class="regionVersions" aria-label="Revisions"></div>
      </section>
      <section class="regionDetails">
        <h2>${badge('retouch')} Change region</h2>
        <div class="regionModes" role="group" aria-label="Selection tool">
          <button aria-pressed="true">Brush</button><button>Rectangle</button><button>Eraser</button><button>Wand</button>
        </div>
        <label hidden id="wandSettings">Tolerance <input id="wandTolerance" type="range" min="0" max="100" value="26"></label>
        <small id="wandTip" hidden>Hover to preview. Tap to add connected colors. Lower tolerance for a smaller area.</small>
        <label id="brushSettings">Size <input id="maskSize" type="range" min="1" max="45" value="9"></label>
        <div class="regionModes"><button id="maskUndo">Undo</button><button id="maskRedo">Redo</button><button id="maskAll">All</button><button id="maskClear">Clear</button></div>
        <label>Effect <select id="regionEffect">
          <option>Heal</option><option>Blur</option><option>Pixelate</option>
          <option>Tint</option><option>Monochrome</option><option>AI redraw</option>
        </select></label>
        <label id="regionColorWrap">Color <input type="color" id="regionColor" value="#4285eb"></label>
        <label id="regionMixWrap">Strength <input type="range" id="regionMix" value="70" min="5" max="100"></label>
        <textarea id="regionPrompt" maxlength="2000" placeholder="Describe the replacement" rows="3"></textarea>
        <small id="regionInfo" role="status"></small>
        <button class="primary" id="applyRegion">Apply to selection</button>
        <button hidden id="stopRegion">Stop editing</button>
        <button id="queueRegion">Add selection to list</button>
        <section id="regionBatch" hidden><b>Edits in order</b><ol></ol><button id="runRegions">Apply list</button></section>
        <div class="regionModes"><button id="regionSave">Save edits</button><button id="regionOpen" ${stored.length ? '' : 'hidden'}>Resume edits</button></div>
        <button id="regionKeep">Save to Files</button>
        <button id="regionDownload">Download PNG</button>
        <div class="regionModes"><button id="regionEnhance">Enhance</button><button id="regionVideo">Animate a photo</button></div>
      </section>
    </div>`
  const stage = $('regionCanvas'),
    view = stage.getContext('2d')
  const mask = surface(width, height),
    brush = mask.getContext('2d', { willReadFrequently: true })
  const history = editHistory(8)
  const versions = []
  const queue = []
  const fx = $('regionEffect'),
    info = $('regionInfo'),
    apply = $('applyRegion')
  let current,
    selected,
    pointer,
    tool = 'Brush',
    busy = false
  const selectColor = colorSelection()
  let hover
  function paint(preview) {
    if (signal.aborted) return
    clearTimeout(hover)
    view.clearRect(0, 0, width, height)
    view.drawImage(current, 0, 0)
    view.globalAlpha = 0.56
    view.drawImage(mask, 0, 0)
    if (preview) {
      view.globalAlpha = 0.28
      view.drawImage(preview, 0, 0)
    }
    view.globalAlpha = 1
    $('maskUndo').disabled = !history.hasUndo() || !!pointer
    $('maskRedo').disabled = !history.hasRedo() || !!pointer
    $('regionSave').disabled = $('regionOpen').disabled = !!pointer
  }
  // Completed masks and pictures are immutable. Only the pink overlay is
  // painted into directly, so later strokes cannot alter a queued selection.
  function snapshot() {
    return {
      versions: versions.slice(),
      active: versions.findIndex((version) => version.canvas === current),
      queue: queue.slice(),
      selected,
      tool,
      fields: Object.fromEntries(fields.map((id) => [id, $(id).value])),
    }
  }
  function remember() {
    history.push(snapshot())
    paint()
  }
  function track() {
    selected = surface(width, height)
    selected.getContext('2d').drawImage(mask, 0, 0)
    remember()
  }
  function mark(source) {
    selected = source
    brush.clearRect(0, 0, width, height)
    if (selected) brush.drawImage(selected, 0, 0)
  }
  function showVersions() {
    const strip = screen.querySelector('.regionVersions')
    strip.replaceChildren()
    for (const { canvas, name } of versions) {
      const button = document.createElement('button')
      const preview = surface(80, 80)
      preview.getContext('2d').drawImage(canvas, 0, 0, 80, 80)
      button.append(preview, name)
      button.setAttribute('aria-pressed', String(canvas === current))
      button.onclick = () => {
        if (canvas === current) return
        current = canvas
        mark(null)
        showVersions()
        remember()
      }
      strip.append(button)
    }
    strip.querySelector('[aria-pressed=true]').scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  function revision(canvas, name) {
    if (versions.length >= 8) versions.splice(1, 1)
    versions.push({ canvas, name })
    current = canvas
    showVersions()
    remember()
  }
  $('regionUpload').onclick = () => upload(choose)
  $('regionAsset').onclick = () => assets(choose)
  const buttons = screen.querySelectorAll('[aria-label="Selection tool"] button')
  function selectTool(name) {
    tool = name
    const wand = tool === 'Wand'
    $('wandSettings').hidden = $('wandTip').hidden = !wand
    $('brushSettings').hidden = wand
    $('maskSize').disabled = tool === 'Rectangle'
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.textContent === tool))
    paint()
  }
  for (const button of buttons)
    button.onclick = () => {
      if (pointer) return
      selectTool(button.textContent)
      history.current().tool = tool
    }
  function restore() {
    const state = history.current()
    versions.splice(0, versions.length, ...state.versions)
    current = versions[state.active].canvas
    queue.splice(0, queue.length, ...state.queue)
    for (const id of fields) $(id).value = state.fields[id]
    mark(state.selected)
    selectTool(state.tool)
    settings()
    showVersions()
    showQueue()
  }
  function travel(direction) {
    if (pointer || busy) return
    history[direction]()
    restore()
  }
  $('maskUndo').onclick = () => travel('undo')
  $('maskRedo').onclick = () => travel('redo')
  $('maskClear').onclick = () => {
    if (!selected) return
    mark(null)
    remember()
  }
  function setupCanvas() {
    $('regionSize').textContent = (example ? 'Example · ' : '') + width + ' × ' + height
    brush.fillStyle = brush.strokeStyle = '#ff3088'
  }
  $('maskAll').onclick = () => {
    brush.fillRect(0, 0, width, height)
    track()
  }
  function point(e) {
    const box = stage.getBoundingClientRect()
    return [
      ((e.clientX - box.left) * width) / box.width,
      ((e.clientY - box.top) * height) / box.height,
    ]
  }
  function stroke(e) {
    if (pointer?.id !== e.pointerId) return
    const [x, y] = point(e)
    const [a, b] = pointer.previous
    if (tool === 'Rectangle') {
      mark(selected)
      brush.fillRect(a, b, x - a, y - b)
    } else {
      brush.globalCompositeOperation = tool === 'Eraser' ? 'destination-out' : 'source-over'
      brush.lineCap = 'round'
      brush.lineWidth = Math.max(1, (+$('maskSize').value * Math.min(width, height)) / 100)
      brush.beginPath()
      brush.moveTo(a, b)
      brush.lineTo(x === a ? x + 0.01 : x, y)
      brush.stroke()
      brush.globalCompositeOperation = 'source-over'
      pointer.previous = [x, y]
    }
    paint()
  }
  stage.onpointerdown = (e) => {
    if (pointer || busy || e.button !== 0) return
    if (tool === 'Wand') {
      brush.drawImage(selectColor(current, point(e), +$('wandTolerance').value), 0, 0)
      track()
      return
    }
    pointer = { id: e.pointerId, previous: point(e) }
    stage.setPointerCapture(e.pointerId)
    stroke(e)
  }
  stage.onpointermove = (e) => {
    if (tool !== 'Wand') return stroke(e)
    if (e.pointerType !== 'mouse' || busy || e.buttons) return
    clearTimeout(hover)
    const position = point(e)
    hover = setTimeout(() => paint(selectColor(current, position, +$('wandTolerance').value)), 85)
  }
  stage.onpointerleave = () => {
    if (tool === 'Wand') paint()
  }
  signal.addEventListener('abort', () => clearTimeout(hover), { once: true })
  function finish(e) {
    if (signal.aborted || pointer?.id !== e.pointerId) return
    pointer = null
    track()
  }
  stage.onpointerup = e => {
    stroke(e)
    finish(e)
  }
  stage.onlostpointercapture = stage.onpointercancel = finish
  function needsModel(entries) {
    return runner.mode() !== 'comfyui' && entries.some((entry) => entry.effect === 'AI redraw')
  }
  function listAction() {
    $('runRegions').textContent = needsModel(queue)
      ? 'Set up local redraw to apply list'
      : 'Apply list · ' + queue.length
  }
  function settings() {
    const ai = fx.value === 'AI redraw'
    $('regionColorWrap').hidden = fx.value !== 'Tint'
    $('regionMixWrap').hidden = fx.value === 'Heal'
    $('regionPrompt').hidden = !ai
    apply.textContent = ai && runner.mode() !== 'comfyui' ? 'Set up local redraw' : 'Apply to selection'
    listAction()
    info.textContent = ai
      ? 'The image and selection go to the local model. Only the marked area changes.'
      : fx.value === 'Heal'
        ? 'Paint over a small object or text on a plain background. Heal uses nearby colors.'
        : 'Mark an area in pink, then apply the effect. Try another revision below the picture.'
  }
  window.addEventListener('enginechange', settings, { signal })
  for (const id of fields)
    $(id).onchange = () => {
      if (id === 'regionEffect') settings()
      remember()
    }
  settings()
  const batch = $('regionBatch')
  const listing = batch.querySelector('ol')
  function readSelection() {
    if (
      !selected || !brush.getImageData(0, 0, width, height).data.some((v, i) => i % 4 === 3 && v)
    ) {
      toast('Paint a selection first.')
      return
    }
    const prompt = $('regionPrompt').value.trim()
    if (fx.value === 'AI redraw' && !prompt) {
      toast('Describe the replacement first.')
      return
    }
    return {
      selected,
      prompt,
      effect: fx.value,
      amount: +$('regionMix').value,
      color: $('regionColor').value,
    }
  }
  function showQueue() {
    batch.hidden = !queue.length
    listing.replaceChildren()
    $('queueRegion').disabled = queue.length >= 6
    listAction()
    queue.forEach((entry, index) => {
      const item = document.createElement('li')
      const edit = document.createElement('button')
      const remove = document.createElement('button')
      const thumb = surface(40, 40)
      thumb.getContext('2d').drawImage(entry.selected, 0, 0, 40, 40)
      edit.append(thumb, entry.effect === 'AI redraw' ? entry.prompt : entry.effect)
      edit.title = 'Edit selection ' + (index + 1)
      edit.onclick = () => {
        mark(entry.selected)
        $('regionPrompt').value = entry.prompt
        $('regionMix').value = entry.amount
        $('regionColor').value = entry.color
        fx.value = entry.effect
        settings()
        remove.click()
      }
      remove.textContent = '×'
      remove.setAttribute('aria-label', 'Remove selection ' + (index + 1))
      remove.onclick = () => {
        queue.splice(index, 1)
        showQueue()
        remember()
      }
      item.append(edit, remove)
      listing.append(item)
    })
  }
  $('queueRegion').onclick = () => {
    const entry = readSelection()
    if (!entry || queue.length >= 6) return
    queue.push(entry)
    mark(null)
    $('regionPrompt').value = ''
    showQueue()
    remember()
    info.textContent = 'Selection saved in this list. Mark another area or apply the list.'
  }
  async function renderSelection({ selected, prompt, effect, amount, color }, request) {
    let generated
    if (effect === 'AI redraw') {
      const size = runner.localDimensions(width + ':' + height)
      const input = surface(size.width, size.height)
      input.getContext('2d').drawImage(current, 0, 0, input.width, input.height)
      const stencil = surface(size.width, size.height)
      const g = stencil.getContext('2d')
      g.drawImage(selected, 0, 0, size.width, size.height)
      g.globalCompositeOperation = 'source-in'
      g.fillStyle = 'white'
      g.fillRect(0, 0, size.width, size.height)
      g.globalCompositeOperation = 'destination-over'
      g.fillStyle = 'black'
      g.fillRect(0, 0, size.width, size.height)
      const mask = stencil.toDataURL('image/png')
      if (mask.length > Math.ceil((4 * 1024 * 1024) / 3) * 4 + 22)
        throw Error('The selection is too large. Choose a smaller picture.')
      generated = await runner.local({
        prompt,
        image: input.toDataURL(),
        mask,
        width: input.width,
        height: input.height,
        strength: amount / 100,
        signal: request,
      })
      request.throwIfAborted()
    }
    return changeRegion(current, selected, effect, amount, color, generated)
  }
  async function applyEdits(entries) {
    if (pointer || busy || !entries.length) return
    if (needsModel(entries)) return runner.pair('comfyui')
    busy = true
    const controller = new AbortController()
    const request = AbortSignal.any([controller.signal, signal])
    const stop = $('stopRegion')
    const frozen = [...screen.querySelectorAll('.regionArt, .regionDetails > *')].filter(
      (node) => node !== stop && node !== info,
    )
    for (const node of frozen) node.inert = true
    stop.hidden = false
    stop.onclick = () => controller.abort()
    const total = entries.length
    try {
      while (entries.length) {
        info.textContent =
          'Applying selection ' + (total - entries.length + 1) + ' of ' + total + '…'
        if (total > 1) await new Promise((resolve) => setTimeout(resolve, 0))
        request.throwIfAborted()
        const image = await renderSelection(entries[0], request)
        request.throwIfAborted()
        const { effect } = entries.shift()
        if (entries !== queue) mark(null)
        revision(image, effect)
        showQueue()
      }
      settings()
    } catch (error) {
      if (!signal.aborted) {
        if (!controller.signal.aborted) toast(error.message)
        info.textContent = controller.signal.aborted
          ? 'Stopped. Earlier revisions are still available. A local model may finish in the background.'
          : entries === queue
            ? 'Stopped. Apply the list again to retry the remaining selections.'
            : 'Could not apply this change. Try again.'
      }
    } finally {
      if (!signal.aborted) {
        for (const node of frozen) node.inert = false
        stop.hidden = true
        stop.onclick = null
        busy = false
      }
    }
  }
  $('runRegions').onclick = () => applyEdits(queue)
  apply.onclick = () => {
    if (fx.value === 'AI redraw' && runner.mode() !== 'comfyui') return runner.pair('comfyui')
    const entry = readSelection()
    if (entry) applyEdits([entry])
  }
  $('regionDownload').onclick = async () => {
    try {
      const blob = await regionPng(current)
      if (!signal.aborted) save(blob, 'region.png')
    } catch {
      if (!signal.aborted) toast('Could not download this picture. Try a smaller one.')
    }
  }
  $('regionKeep').onclick = async event => {
    const button = event.currentTarget
    button.disabled = true
    try {
      const title = current === versions[0].canvas && example ? 'Example picture' : 'Region edit'
      await savePicture(ctx, current, title)
      if (!signal.aborted) toast('Saved revision to Files.')
    } catch (error) {
      if (!signal.aborted) toast(error.message)
    } finally {
      button.disabled = false
    }
  }
  $('regionEnhance').onclick = () => openAsset('enhancer', current.toDataURL())
  $('regionVideo').onclick = () => openAsset('animate', current.toDataURL())
  const desk = screen.querySelector('.regionDesk')
  $('regionSave').onclick = async () => {
    if (pointer || busy) return
    desk.inert = true
    info.textContent = 'Saving edits…'
    try {
      const stack = history.snapshot()
      stack.states[stack.index] = snapshot()
      const saved = { ...(await mapRegionLayers(stack, regionPng)), example }
      await saveProject(db, storage, { id: projectId, name: 'Region edit', canvas: current }, saved)
      if (signal.aborted) return
      $('regionOpen').hidden = false
      info.textContent = 'Edits saved in this browser. Resume edits to reopen this project.'
    } catch {
      if (!signal.aborted) info.textContent = 'Could not save edits. Free browser storage or download a PNG.'
    } finally {
      desk.inert = false
    }
  }
  async function reopen(id) {
    if (pointer || busy) return
    desk.inert = true
    info.textContent = 'Opening saved edits…'
    try {
      const stored = await readProject(db, storage, id)
      const stack = await mapRegionLayers(stored, async (blob) => {
        signal.throwIfAborted()
        return regionCanvas(blob)
      })
      if (signal.aborted) return
      const source = stack.states[stack.index].versions[0].canvas
      history.resume(stack)
      width = mask.width = stage.width = source.width
      height = mask.height = stage.height = source.height
      example = stored.example
      projectId = id
      setupCanvas()
      restore()
      info.textContent = 'Saved picture, selections and history restored.'
    } catch {
      if (!signal.aborted) info.textContent = 'Could not open the saved edits. Choose the source picture again.'
    } finally {
      desk.inert = false
    }
  }
  $('regionOpen').onclick = () => {
    if (pointer || busy) return
    chooseProject({
      screen,
      signal,
      db,
      tool: storage,
      title: 'Saved region edits',
      open: reopen,
      note: toast,
    }).catch((error) => {
      if (!signal.aborted) toast(error.message)
    })
  }
  studioShortcuts({ signal, undo: $('maskUndo'), redo: $('maskRedo'), save: $('regionSave') })
  setupCanvas()
  const first = surface(width, height)
  first.getContext('2d').drawImage(img, 0, 0, width, height)
  revision(first, 'Original')
}
