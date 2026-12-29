import { assetEntry } from './asset-entry.js'
import { loadImage, surface } from './references.js'
import './vector.css'

const controls = `<div class="vectorOptions">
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
</div>`

export async function vector(ctx) {
  const { screen, $, src, flatten, save, signal, keep, go, openAsset, upload, assets, id, toast } =
    ctx
  if (signal.aborted) return
  const original = src || flatten().toDataURL()
  let image
  try {
    image = await loadImage(original)
  } catch {
    if (!signal.aborted) toast('Could not open this image. Choose another one.')
    if (src) return vector({ ...ctx, src: undefined })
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
  if (src) {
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
  let file, url, worker
  function release() {
    worker?.terminate()
    worker = undefined
    URL.revokeObjectURL(url)
  }
  signal.addEventListener('abort', release, { once: true })
  const info = $('vectorInfo'),
    download = $('svgSave'),
    raster = $('vectorRaster'),
    edit = $('vectorEdit')
  function enable(ready) {
    download.disabled = raster.disabled = edit.disabled = !ready
  }
  function trace() {
    release()
    enable(false)
    info.textContent = 'Tracing…'
    const mode = $('traceMode').value
    const ink = mode === 'ink'
    $('colors').parentElement.hidden = ink
    $('inkThreshold').parentElement.hidden = $('clearPaper').parentElement.hidden = !ink
    const job = new Worker(new URL('./vector-trace.js', import.meta.url), { type: 'module' })
    worker = job
    const fail = () => {
      if (job !== worker) return
      release()
      preview.removeAttribute('src')
      info.textContent = 'Could not trace this image. Try fewer colors or a simpler picture.'
    }
    job.onerror = fail
    job.onmessage = async ({ data: svg }) => {
      if (job !== worker) return
      job.terminate()
      if (!svg) return fail()
      file = new Blob([svg], { type: 'image/svg+xml' })
      url = URL.createObjectURL(file)
      preview.src = url
      try {
        await preview.decode()
      } catch {
        return fail()
      }
      if (job !== worker) return
      info.textContent =
        (svg.match(/<path/g) || []).length + ' paths · ' + Math.ceil(file.size / 1024) + ' KB'
      enable(true)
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
  for (const name of ['colors', 'detail', 'traceMode', 'inkThreshold', 'clearPaper'])
    $(name).onchange = trace
  download.onclick = () => save(file, 'trace.svg')
  function png() {
    const scale = +$('rasterScale').value
    const out = surface(canvas.width * scale, canvas.height * scale)
    out.getContext('2d').drawImage(preview, 0, 0, out.width, out.height)
    return out.toDataURL()
  }
  raster.onclick = () => {
    keep(png(), 'Vector preview')
    go('files')
  }
  edit.onclick = () => openAsset('edit', png())
  trace()
}
