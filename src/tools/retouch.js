import { editHistory } from './edit-history.js'
import { savePicture } from './file-import.js'
import { photos } from '../photos.js'
import { loadImage, surface } from './references.js'
import { colorSelection } from './color-selection.js'
import { changeRegion } from './region.js'
import './retouch.css'

export async function retouch(ctx) {
  const { screen, $, assets, upload, openAsset, save, toast, signal, src, runner, badge } = ctx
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
  if (signal.aborted) return
  const fit = Math.min(1, 1536 / Math.max(img.width, img.height))
  const width = Math.max(1, Math.round(img.width * fit))
  const height = Math.max(1, Math.round(img.height * fit))
  screen.innerHTML = `
    <div class="regionDesk">
      <section class="regionArt">
        <div class="row">
          <button id="regionUpload">Upload</button><button id="regionAsset">Select asset</button>
          <small>${src ? '' : 'Example · '}${width} × ${height}</small>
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
        <button id="queueRegion">Add selection to list</button>
        <section id="regionBatch" hidden><b>Edits in order</b><ol></ol><button id="runRegions">Apply list</button></section>
        <button id="regionKeep">Save to Files</button>
        <button id="regionDownload">Download PNG</button>
        <div class="regionModes"><button id="regionEnhance">Enhance</button><button id="regionVideo">Animate a photo</button></div>
      </section>
    </div>`
  const stage = $('regionCanvas'),
    view = stage.getContext('2d')
  const mask = surface(width, height),
    brush = mask.getContext('2d', { willReadFrequently: true })
  const versions = []
  let strokes
  const fx = $('regionEffect'),
    info = $('regionInfo'),
    apply = $('applyRegion')
  let current,
    pointer,
    tool = 'Brush',
    busy = false
  const selectColor = colorSelection()
  let hover
  function paint(preview) {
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
    $('maskUndo').disabled = !strokes.hasUndo() || !!pointer
    $('maskRedo').disabled = !strokes.hasRedo() || !!pointer
  }
  function track() {
    strokes.push(brush.getImageData(0, 0, width, height))
  }
  function reset() {
    brush.clearRect(0, 0, width, height)
    strokes = editHistory(8)
    track()
    paint()
  }
  function activate(canvas) {
    current = canvas
    for (const v of versions) v.btn.setAttribute('aria-pressed', String(v.canvas === current))
    reset()
  }
  function revision(canvas, name) {
    if (versions.length >= 8) versions.splice(1, 1)[0].btn.remove()
    const button = document.createElement('button')
    const preview = surface(80, 80)
    preview.getContext('2d').drawImage(canvas, 0, 0, 80, 80)
    button.append(preview, name)
    button.onclick = () => activate(canvas)
    screen.querySelector('.regionVersions').append(button)
    versions.push({ canvas, btn: button })
    activate(canvas)
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }
  const first = surface(width, height)
  first.getContext('2d').drawImage(img, 0, 0, width, height)
  revision(first, 'Original')
  $('regionUpload').onclick = () => upload(choose)
  $('regionAsset').onclick = () => assets(choose)
  const buttons = screen.querySelectorAll('[aria-label="Selection tool"] button')
  for (const button of buttons)
    button.onclick = () => {
      tool = button.textContent
      const wand = tool === 'Wand'
      $('wandSettings').hidden = $('wandTip').hidden = !wand
      $('brushSettings').hidden = wand
      $('maskSize').disabled = tool === 'Rectangle'
      paint()
      for (const b of buttons) b.setAttribute('aria-pressed', String(b === button))
    }
  function travel(direction) {
    if (pointer) return
    strokes[direction]()
    brush.putImageData(strokes.current(), 0, 0)
    paint()
  }
  $('maskUndo').onclick = () => travel('undo')
  $('maskRedo').onclick = () => travel('redo')
  $('maskClear').onclick = () => {
    brush.clearRect(0, 0, width, height)
    track()
    paint()
  }
  brush.fillStyle = brush.strokeStyle = '#ff3088'
  $('maskAll').onclick = () => {
    brush.fillRect(0, 0, width, height)
    track()
    paint()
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
      brush.putImageData(strokes.current(), 0, 0)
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
      paint()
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
    if (pointer?.id !== e.pointerId) return
    pointer = null
    track()
    paint()
  }
  stage.onpointerup = e => {
    stroke(e)
    finish(e)
  }
  stage.onlostpointercapture = stage.onpointercancel = finish
  function settings() {
    const ai = fx.value === 'AI redraw'
    $('regionColorWrap').hidden = fx.value !== 'Tint'
    $('regionMixWrap').hidden = fx.value === 'Heal'
    $('regionPrompt').hidden = !ai
    apply.textContent = ai && runner.mode() !== 'comfyui' ? 'Connect ComfyUI' : 'Apply to selection'
    info.textContent = ai
      ? 'The image and selection go to the local model. Only the marked area changes.'
      : fx.value === 'Heal'
        ? 'Paint over a small object or text on a plain background. Heal uses nearby colors.'
        : 'Mark an area in pink, then apply the effect. Try another revision below the picture.'
  }
  window.addEventListener('enginechange', settings, { signal })
  fx.onchange = settings
  settings()
  const queue = []
  const batch = $('regionBatch')
  const listing = batch.querySelector('ol')
  function readSelection() {
    if (
      !brush.getImageData(0, 0, width, height).data.some((value, index) => index % 4 === 3 && value)
    ) {
      toast('Paint a selection first.')
      return
    }
    const prompt = $('regionPrompt').value.trim()
    if (fx.value === 'AI redraw' && !prompt) {
      toast('Describe the replacement first.')
      return
    }
    const selected = surface(width, height)
    selected.getContext('2d').drawImage(mask, 0, 0)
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
    $('runRegions').textContent = 'Apply list · ' + queue.length
    queue.forEach((entry, index) => {
      const item = document.createElement('li')
      const edit = document.createElement('button')
      const remove = document.createElement('button')
      const thumb = surface(40, 40)
      thumb.getContext('2d').drawImage(entry.selected, 0, 0, 40, 40)
      edit.append(thumb, entry.effect === 'AI redraw' ? entry.prompt : entry.effect)
      edit.title = 'Edit selection ' + (index + 1)
      edit.onclick = () => {
        brush.clearRect(0, 0, width, height)
        brush.drawImage(entry.selected, 0, 0)
        track()
        $('regionPrompt').value = entry.prompt
        $('regionMix').value = entry.amount
        $('regionColor').value = entry.color
        fx.value = entry.effect
        settings()
        paint()
        remove.click()
      }
      remove.textContent = '×'
      remove.setAttribute('aria-label', 'Remove selection ' + (index + 1))
      remove.onclick = () => {
        queue.splice(index, 1)
        showQueue()
      }
      item.append(edit, remove)
      listing.append(item)
    })
  }
  $('queueRegion').onclick = () => {
    const entry = readSelection()
    if (!entry || queue.length >= 6) return
    queue.push(entry)
    reset()
    $('regionPrompt').value = ''
    showQueue()
    info.textContent = 'Selection saved in this list. Mark another area or apply the list.'
  }
  async function renderSelection({ selected, prompt, effect, amount, color }) {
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
        signal,
      })
      signal.throwIfAborted()
    }
    revision(changeRegion(current, selected, effect, amount, color, generated), effect)
  }
  async function applyEdits(entries) {
    if (busy || !entries.length) return
    if (entries.some((entry) => entry.effect === 'AI redraw') && runner.mode() !== 'comfyui')
      return runner.pair('comfyui')
    busy = true
    screen.querySelector('.regionDesk').inert = true
    const total = entries.length
    try {
      while (entries.length) {
        info.textContent =
          'Applying selection ' + (total - entries.length + 1) + ' of ' + total + '…'
        await renderSelection(entries[0])
        entries.shift()
        showQueue()
      }
      settings()
    } catch (error) {
      if (!signal.aborted) {
        toast(error.message)
        info.textContent =
          entries === queue
            ? 'Stopped. Apply the list again to retry the remaining selections.'
            : 'Could not apply this change. Try again.'
      }
    } finally {
      if (!signal.aborted) {
        screen.querySelector('.regionDesk').inert = false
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
  $('regionDownload').onclick = () => current.toBlob((blob) => save(blob, 'region.png'))
  $('regionKeep').onclick = async event => {
    const button = event.currentTarget
    button.disabled = true
    try {
      await savePicture(ctx, current, 'Region edit')
      if (!signal.aborted) toast('Saved revision to Files.')
    } catch (error) {
      toast(error.message)
    } finally {
      button.disabled = false
    }
  }
  $('regionEnhance').onclick = () => openAsset('enhancer', current.toDataURL())
  $('regionVideo').onclick = () => openAsset('animate', current.toDataURL())
}
