import { editHistory } from './edit-history.js'
import { studioShortcuts } from './studio-shortcuts.js'
import { savePicture } from './file-import.js'
import { chooseProject, listProjects, readProject, saveProject } from './saved-projects.js'
import { assetEntry } from './asset-entry.js'
import { loadImage, surface } from './references.js'
import './vector.css'

const storage = 'vector-project-v1'
const controls = `<div class="vectorOptions">
  <div class="row"><button id="vectorUndo" disabled>Undo</button><button id="vectorRedo" disabled>Redo</button></div>
  <label>Style<select id="traceMode">
    <option value="color">Color</option><option value="smooth">Smooth curves</option>
    <option value="ink">Black and white</option>
  </select></label>
  <label>Colors<select id="colors"><option>4</option><option selected>8</option><option>16</option><option>32</option></select></label>
  <label hidden>Ink threshold<input type="range" id="inkThreshold" min="1" max="254" value="128"></label>
  <label hidden><input type="checkbox" id="clearPaper"> Remove white paper</label>
  <label>Detail<input type="range" min="0" max="24" value="15" id="detail"></label>
  <small role="status" id="vectorInfo"></small>
  <button class="primary" id="svgSave" disabled>Download SVG</button>
  <label>PNG size<select id="rasterScale"><option value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select></label>
  <button id="vectorRaster" disabled>Save PNG to Files</button>
  <button id="vectorEdit" disabled>Open PNG in Edit</button>
  <button id="vectorSave" disabled>Save project</button>
  <button id="vectorOpen" hidden>Reopen saved project</button>
</div>`

export async function vector(ctx) {
  const { screen, $, src, flatten, save, signal, go, openAsset, upload, assets, id, toast } =
    ctx
  if (signal.aborted) return
  const project = ctx.routeData?.project
  const projectId = ctx.routeData?.projectId || crypto.randomUUID()
  const original = project?.source || src || flatten().toDataURL()
  let image
  try {
    image = await loadImage(original)
  } catch {
    if (!signal.aborted) toast('Could not open this image. Choose another one.')
    if (project || src) return vector({ ...ctx, src: undefined, routeData: undefined })
    return
  }
  if (signal.aborted) return
  const scale = Math.min(1, 768 / Math.max(image.width, image.height))
  const canvas = surface(
    Math.max(1, Math.round(image.width * scale)),
    Math.max(1, Math.round(image.height * scale)),
  )
  const painter = canvas.getContext('2d', { willReadFrequently: true })
  painter.drawImage(image, 0, 0, canvas.width, canvas.height)
  const preview = new Image()
  preview.id = 'svgPreview'
  preview.alt = 'Vector preview'
  if (src || project?.editing) {
    screen.innerHTML = `<div class="editDesk vectorDesk"><div class="meshWindow"></div>
    <div class="properties"><h2>Vectorize</h2><div class="row"><button id="vecUpload">Upload</button><button id="vecPick">Select asset</button></div>
    <button id="vecCompare" aria-pressed="false">Show original</button>${controls}</div></div>`
    screen.querySelector('.meshWindow').append(image, preview)
    image.hidden = true
    $('vecCompare').onclick = () => {
      preview.hidden = !preview.hidden
      image.hidden = !preview.hidden
      $('vecCompare').setAttribute('aria-pressed', String(preview.hidden))
      $('vecCompare').textContent = preview.hidden ? 'Show vector' : 'Show original'
    }
    function choose(source) {
      if (!signal.aborted) openAsset(id, source)
    }
    $('vecUpload').onclick = () => upload(choose)
    $('vecPick').onclick = () => assets(choose)
    if (project?.compare) $('vecCompare').click()
  } else {
    assetEntry(ctx, {
      title: 'Image to SVG',
      subtitle:
        'Convert PNG, JPEG or WebP images up to 25 MB into editable paths that scale cleanly.',
      before: canvas,
      after: preview,
      afterLabel: 'Vector',
      example: original,
      tip: 'Start with a logo, illustration or drawing. Adjust colors and detail, compare the result and download your SVG.',
      controls,
    })
    screen.querySelector('.assetEntry').classList.add('vectorEntry')
  }
  const divider = screen.querySelector('.entryDemo input')
  if (divider && project) {
    divider.value = project.compare
    divider.oninput()
  }
  const history = editHistory(16)
  const undo = $('vectorUndo'), redo = $('vectorRedo'), store = $('vectorSave'), open = $('vectorOpen')
  const fields = [...screen.querySelectorAll('.vectorOptions input, .vectorOptions select')]
  const values = () => Object.fromEntries(fields.map(el =>
    [el.id, el.type === 'checkbox' ? el.checked : el.value],
  ))
  if (project) history.resume(project.history)
  else history.push({ fields: values() })
  let file, url, worker, saving = false
  function release() {
    worker?.terminate()
    worker = undefined
    if (url) URL.revokeObjectURL(url)
    url = file = undefined
  }
  signal.addEventListener('abort', release, { once: true })
  const info = $('vectorInfo'),
    download = $('svgSave'),
    raster = $('vectorRaster'),
    edit = $('vectorEdit')
  function enable(ready) {
    download.disabled = raster.disabled = edit.disabled = !ready
    store.disabled = !ready || saving
  }
  function trace() {
    const state = history.current()
    for (const el of fields) {
      if (el.type === 'checkbox') el.checked = state.fields[el.id]
      else el.value = state.fields[el.id]
    }
    undo.disabled = !history.hasUndo()
    redo.disabled = !history.hasRedo()
    release()
    enable(false)
    info.textContent = 'Tracing…'
    const mode = $('traceMode').value
    const ink = mode === 'ink'
    $('colors').parentElement.hidden = ink
    $('inkThreshold').parentElement.hidden = $('clearPaper').parentElement.hidden = !ink
    const active = () => !signal.aborted && state === history.current()
    const fail = () => {
      if (!active()) return
      release()
      preview.removeAttribute('src')
      info.textContent = 'Could not trace this image. Try fewer colors or a simpler picture.'
    }
    async function display() {
      file = state.svg
      const current = URL.createObjectURL(file)
      url = current
      preview.src = url
      try {
        await preview.decode()
      } catch {
        if (current === url) fail()
        return
      }
      if (!active() || current !== url) return
      info.textContent = state.paths + ' paths · ' + Math.ceil(file.size / 1024) + ' KB'
      enable(true)
    }
    // Reuse the exact paths, even if the quantizer would pick another palette.
    if (state.svg) return display()
    let job
    try {
      job = new Worker(new URL('./vector-trace.js', import.meta.url), { type: 'module' })
    } catch {
      info.textContent = 'Tracing could not start. Reload the tool or try another browser.'
      preview.removeAttribute('src')
      return
    }
    worker = job
    job.onerror = job.onmessageerror = () => { if (job === worker) fail() }
    job.onmessage = ({ data: svg }) => {
      if (job !== worker) return
      job.terminate()
      worker = undefined
      if (!svg) return fail()
      const paths = (svg.match(/<path\b/g) || []).length
      if (!paths) {
        fail()
        info.textContent = 'No shapes found. Increase detail, adjust the ink threshold or choose another picture.'
        return
      }
      state.svg = new Blob([svg], { type: 'image/svg+xml' })
      state.paths = paths
      display()
    }
    const pixels = painter.getImageData(0, 0, canvas.width, canvas.height)
    job.postMessage(
      {
        pixels,
        mode,
        colors: +$('colors').value,
        detail: +$('detail').value,
        threshold: +$('inkThreshold').value,
        clear: $('clearPaper').checked,
      },
      [pixels.data.buffer],
    )
  }
  for (const el of fields) el.onchange = () => {
    const previous = el.id === 'rasterScale' ? history.current() : {}
    history.push({ ...previous, fields: values() })
    trace()
  }
  undo.onclick = () => {
    history.undo()
    trace()
  }
  redo.onclick = () => {
    history.redo()
    trace()
  }
  studioShortcuts({ signal, undo, redo, save: store })
  listProjects(ctx.db, storage).then(saved => {
    if (saved.length && !signal.aborted) open.hidden = false
  }).catch(() => {
    if (!signal.aborted) toast('Saved projects are unavailable. You can still download your SVG.')
  })
  store.onclick = async () => {
    saving = store.disabled = true
    try {
      await saveProject(ctx.db, storage, { id: projectId, name: 'Vector project', canvas }, {
        source: original,
        editing: !divider,
        compare: divider ? divider.value : preview.hidden,
        history: history.snapshot(),
      })
      if (!signal.aborted) {
        open.hidden = false
        toast('Vector project saved in this browser.')
      }
    } catch {
      if (!signal.aborted) toast('Could not save the project. Download the SVG or free browser storage.')
    } finally {
      saving = false
      store.disabled = download.disabled
    }
  }
  open.onclick = () =>
    chooseProject({
      screen,
      signal,
      db: ctx.db,
      tool: storage,
      title: 'Saved vector projects',
      open: async (projectId) => {
        const project = await readProject(ctx.db, storage, projectId)
        if (!signal.aborted) ctx.openTool(id, { project, projectId })
      },
      note: toast,
    }).catch((error) => {
      if (!signal.aborted) toast(error.message)
    })
  download.onclick = () => save(file, 'trace.svg')
  function png() {
    const scale = +$('rasterScale').value
    const out = surface(canvas.width * scale, canvas.height * scale)
    out.getContext('2d').drawImage(preview, 0, 0, out.width, out.height)
    return out.toDataURL()
  }
  raster.onclick = async () => {
    const saved = url
    raster.disabled = true
    try {
      await savePicture(ctx, png(), 'Vector preview')
      if (!signal.aborted && saved === url) go('files')
    } catch (error) {
      if (!signal.aborted) toast(error.message)
    } finally {
      if (saved === url) raster.disabled = false
    }
  }
  edit.onclick = () => openAsset('edit', png())
  trace()
}
