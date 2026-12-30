import { get, set } from 'idb-keyval'
import { zipSync } from 'fflate'
import {
  checkSettings, defaults, formats, frames, outputNames, positions, restoreSettings,
} from './batch-export-model.js'
import { encodePicture, renderPicture } from './batch-export-render.js'
import { folderName, payload } from './file-import.js'
import { loadImage } from './references.js'

const settingsKey = 'batch-export-v1'
const maxBytes = 400_000_000
const options = (items) => items.map(([id, label]) => '<option value="' + id + '">' + label + '</option>').join('')
const size = (bytes) => bytes < 1e6 ? Math.max(1, Math.round(bytes / 1000)) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'
const count = (n) => n + (n === 1 ? ' picture' : ' pictures')

export const canExport = (item) =>
  !item.deletedAt && (!!item.src || /^image\/(avif|gif|jpeg|png|webp)$/i.test(item.mime || ''))

function dataURL(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
}

export async function batchExport(context, items, { folder = '', done }) {
  const { screen, db, signal, save, assets, storeFiles, allFiles } = context
  const settings = restoreSettings(await get(settingsKey, db).catch(() => undefined))
  if (signal.aborted) return
  const dialog = document.createElement('dialog')
  dialog.className = 'batchExport'
  dialog.setAttribute('aria-labelledby', 'batchTitle')
  dialog.innerHTML = `<form>
    <div class="batchHead"><h2 id="batchTitle">Batch export</h2><button type="button" data-close>Close</button></div>
    <div class="batchBody">
      <section class="batchPreview" aria-label="Preview">
        <div class="batchStage"><canvas aria-label="Preview of the result"></canvas></div>
        <p data-info></p>
        <div class="batchPager"><button type="button" data-previous aria-label="Previous picture">←</button>
          <span></span><button type="button" data-next aria-label="Next picture">→</button></div>
      </section>
      <section class="batchFields">
        <fieldset><legend>Size</legend>
          <label class="wide">Size<select name="size">${options([
            ['original', 'Original size'], ['edge', 'Longest edge'],
            ...Object.entries(frames).map(([id, [label]]) => [id, label]), ['custom', 'Custom frame'],
          ])}</select></label>
          <label data-for="edge">Longest edge (px)<input name="edge" type="number" min="16" max="8192"></label>
          <label data-for="custom">Width (px)<input name="width" type="number" min="16" max="8192"></label>
          <label data-for="custom">Height (px)<input name="height" type="number" min="16" max="8192"></label>
          <label data-for="frame">Fit<select name="fit"><option value="crop">Crop to fill</option><option value="contain">Show the whole picture</option></select></label>
          <label data-for="background">Background<input name="background" type="color"></label>
        </fieldset>
        <fieldset><legend>File</legend>
          <label>Format<select name="format">${options(Object.entries(formats).map(([id, [label]]) => [id, label]))}</select></label>
          <label data-for="quality"><span>Quality <b></b></span><input name="quality" type="range" min="30" max="100"></label>
          <label data-for="quality">Largest file (KB, 0 for any)<input name="limit" type="number" min="0" max="50000"></label>
          <label class="wide">File name<input name="name" maxlength="120" autocomplete="off" aria-describedby="batchNames"></label>
          <small class="wide" id="batchNames">Use {name}, {number}, {width}, {height} or {date}.</small>
        </fieldset>
        <fieldset><legend>Watermark</legend>
          <label>Watermark<select name="mark"><option value="none">None</option><option value="text">Text</option><option value="logo">Logo</option></select></label>
          <label data-for="text">Text<input name="text" maxlength="80" autocomplete="off" placeholder="© Your name"></label>
          <label data-for="text">Text color<input name="color" type="color"></label>
          <button type="button" data-for="logo" data-logo>Choose logo</button>
          <label data-for="mark">Position<select name="position">${options(Object.entries(positions))}</select></label>
          <label data-for="mark"><span>Width <b></b></span><input name="scale" type="range" min="5" max="100"></label>
          <label data-for="mark"><span>Opacity <b></b></span><input name="opacity" type="range" min="5" max="100"></label>
        </fieldset>
      </section>
    </div>
    <ul class="batchProblems" hidden></ul>
    <div class="batchFoot"><p role="status"></p><progress max="${items.length}" value="0" hidden></progress>
      <button type="button" data-stop hidden>Stop</button><button type="button" data-reset>Reset</button>
      <button type="button" data-files>Save to Files</button><button type="submit" class="primary">Download ZIP</button></div>
  </form>`
  screen.append(dialog)
  const $ = (selector) => dialog.querySelector(selector)
  const form = $('form')
  const fields = Object.keys(defaults).map((name) => form.elements.namedItem(name))
  const canvas = $('canvas')
  const status = $('[role=status]')
  let index = 0
  let logo, job, timer, drawing = 0
  const note = (text) => (status.textContent = text)

  function fill(values) {
    for (const field of fields) field.value = values[field.name]
  }
  function read() {
    return Object.fromEntries(fields.map((field) =>
      [field.name, typeof defaults[field.name] === 'number' ? field.valueAsNumber : field.value]))
  }
  function sync() {
    const values = read()
    const framed = !['original', 'edge'].includes(values.size)
    const shown = {
      edge: values.size === 'edge',
      custom: values.size === 'custom',
      frame: framed,
      background: values.format === 'jpeg' || (framed && values.fit === 'contain'),
      quality: values.format !== 'png',
      mark: values.mark !== 'none',
      text: values.mark === 'text',
      logo: values.mark === 'logo',
    }
    for (const node of dialog.querySelectorAll('[data-for]')) node.hidden = !shown[node.dataset.for]
    for (const field of dialog.querySelectorAll('[type=range]'))
      field.closest('label').querySelector('b').textContent = field.value + '%'
  }
  function check() {
    const values = read()
    checkSettings(values)
    if (values.mark === 'logo' && !logo) throw Error('Choose a logo for the watermark.')
    return values
  }
  async function preview() {
    const current = ++drawing
    const item = items[index]
    $('.batchPager span').textContent = index + 1 + ' of ' + items.length
    $('[data-previous]').disabled = index === 0
    $('[data-next]').disabled = index === items.length - 1
    let values
    try {
      values = check()
    } catch (error) {
      return note(error.message)
    }
    try {
      const result = await renderPicture(await payload(item, db), values, logo)
      if (current !== drawing || signal.aborted) return
      canvas.width = result.width
      canvas.height = result.height
      canvas.getContext('2d').drawImage(result, 0, 0)
      const dimensions = result.width + ' × ' + result.height
      $('[data-info]').textContent = item.title + ' · ' + dimensions
      const file = await encodePicture(result, values)
      if (current !== drawing || signal.aborted) return
      $('[data-info]').textContent = item.title + ' · ' + dimensions + ' · ' + size(file.size)
      note('')
    } catch (error) {
      if (current !== drawing || signal.aborted) return
      // Do not show the previous picture as the result for this one.
      canvas.width = canvas.height = 1
      $('[data-info]').textContent = item.title
      note(error.message)
    }
  }
  function changed() {
    sync()
    clearTimeout(timer)
    timer = setTimeout(preview, 150)
  }
  function lock(busy) {
    for (const node of dialog.querySelectorAll('.batchBody, [data-reset], [data-files], [type=submit]')) node.inert = busy
    $('[data-stop]').hidden = $('progress').hidden = !busy
  }
  function report(problems) {
    const list = $('.batchProblems')
    list.hidden = !problems.length
    list.replaceChildren(...problems.map(({ title, message }) => {
      const row = document.createElement('li')
      row.textContent = title + ': ' + message
      return row
    }))
  }

  // Render one picture at a time to keep memory low. A picture that cannot be
  // exported is listed at the end and does not stop the others.
  async function run(finish) {
    if (job) return
    let values
    try {
      values = check()
    } catch (error) {
      return note(error.message)
    }
    const task = (job = new AbortController())
    const active = AbortSignal.any([signal, task.signal])
    clearTimeout(timer)
    drawing++
    lock(true)
    report([])
    const results = [], problems = []
    let total = 0
    try {
      set(settingsKey, values, db).catch(() => {})
      for (const [i, item] of items.entries()) {
        note('Preparing ' + (i + 1) + ' of ' + items.length + ' · ' + item.title)
        $('progress').value = i
        try {
          const canvas = await renderPicture(await payload(item, db), values, logo)
          const blob = await encodePicture(canvas, values)
          results.push({ item, blob, title: item.title, width: canvas.width, height: canvas.height })
          total += blob.size
        } catch (error) {
          problems.push({ title: item.title, message: error.message })
        }
        active.throwIfAborted()
        if (total > maxBytes) throw Error('The export is over 400 MB. Choose a smaller size or fewer pictures.')
        await new Promise((resolve) => setTimeout(resolve))
        active.throwIfAborted()
      }
      report(problems)
      if (!results.length) return note('No picture could be exported.')
      const names = outputNames(results, values)
      const message = await finish(results.map((result, i) => ({ ...result, name: names[i] })), active)
      note(message + (problems.length ? ' ' + count(problems.length) + ' could not be exported.' : ''))
    } catch (error) {
      if (!signal.aborted) note(task.signal.aborted ? 'Export stopped. Nothing was saved.' : error.message)
    } finally {
      job = undefined
      if (!signal.aborted) lock(false)
    }
  }
  async function zip(results, active) {
    const entries = {}
    for (const { name, blob } of results) entries[name] = new Uint8Array(await blob.arrayBuffer())
    active.throwIfAborted()
    // Pictures are compressed already.
    const file = new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' })
    await save(file, 'pictures.zip')
    return 'Downloaded ' + count(results.length) + ' · ' + size(file.size) + '.'
  }
  async function keep(results, active) {
    const created = Date.now()
    const collection = folderName([folder, 'Exports'].filter(Boolean).join('/'))
    const rows = []
    for (const { item, name, blob, width, height } of results)
      rows.push({
        id: crypto.randomUUID(), src: await dataURL(blob), title: name, collection, kind: 'upload',
        mime: blob.type, size: blob.size, width, height, created,
        ...(item.tags?.length && { tags: item.tags }),
        generationContext: { refs: [{ id: item.id }] },
      })
    active.throwIfAborted()
    try {
      await storeFiles([...rows, ...allFiles()])
    } catch {
      throw Error('Files could not save these pictures. Download the ZIP or free some browser storage.')
    }
    done?.()
    return 'Saved ' + count(rows.length) + ' in ' + collection + '.'
  }

  form.oninput = changed
  form.onsubmit = (event) => {
    event.preventDefault()
    run(zip)
  }
  form.noValidate = true
  $('[data-files]').onclick = () => run(keep)
  $('[data-stop]').onclick = () => job?.abort()
  $('[data-reset]').onclick = () => {
    fill(defaults)
    changed()
  }
  $('[data-previous]').onclick = () => { index--; preview() }
  $('[data-next]').onclick = () => { index++; preview() }
  $('[data-logo]').onclick = () =>
    assets(async (src) => {
      try {
        logo = await loadImage(src)
        $('[data-logo]').textContent = 'Change logo'
        changed()
      } catch {
        note('Could not open this logo. Choose another picture.')
      }
    })
  $('[data-close]').onclick = () => dialog.close()
  const close = () => {
    clearTimeout(timer)
    drawing++
    job?.abort()
    dialog.remove()
  }
  dialog.onclose = close
  signal.addEventListener('abort', close, { once: true })
  fill(settings)
  sync()
  dialog.showModal()
  await preview()
}
