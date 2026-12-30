import { ArrowDown, ArrowUp, Images, Plus, X } from 'lucide'
import { del, set } from 'idb-keyval'
import { examples } from './gallery.js'
import { grids, maxPictures, pageSize, paper, planPages, qualities } from './lookbook-model.js'
import { drawPage, makePdf, measure, openPicture } from './lookbook-render.js'
import { surface } from './references.js'
import './lookbook.css'

const maxPicture = 25 * 1024 * 1024
const readable = (bytes) => bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'
const plain = (name) => name.replace(/\.(avif|jpe?g|png|webp)$/i, '')
const choices = (items, chosen) =>
  items.map(([id, text]) => `<option value="${id}"${String(id) === chosen ? ' selected' : ''}>${text}</option>`).join('')

export async function lookbook(ctx) {
  const { screen, signal, db, save, toast, ico, badge, listFiles, allFiles, storeFiles, filesReady, routeData } = ctx
  screen.innerHTML = `<div class="bookDesk">
    <div class="bookHead"><h1>${badge('lookbook')}PDF Lookbook</h1><p>Lay out pictures on pages to print, present or send as one file.</p></div>
    <div class="bookMain">
      <section class="bookWork" aria-label="Pages">
        <div class="bookStage">
          <div class="bookEmpty"><p>Drop pictures here.</p><button type="button" data-example>Use example pictures</button></div>
          <canvas hidden aria-label="Page preview"></canvas>
        </div>
        <div class="bookPager" hidden><button type="button" data-previous aria-label="Previous page">←</button><span></span><button type="button" data-next aria-label="Next page">→</button></div>
        <div class="bookSources">
          <button type="button" data-upload>${ico(Plus)} Upload</button>
          <button type="button" data-files>${ico(Images)} Add from Files</button>
          <input hidden type="file" multiple accept="image/png,image/jpeg,image/webp" aria-label="Lookbook pictures">
        </div>
        <ol class="bookList" aria-label="Pictures" hidden></ol>
      </section>
      <form class="bookOptions">
        <fieldset disabled>
          <label class="wide">Title<input name="title" maxlength="120" autocomplete="off" placeholder="Spring collection"></label>
          <label class="wide">Second line<input name="subtitle" maxlength="160" autocomplete="off" placeholder="Name, date or contact"></label>
          <label class="bookCheck wide"><input name="cover" type="checkbox" checked> Cover page with the first picture</label>
          <label>Page size<select name="paper">${choices(Object.entries(paper).map(([id, [text]]) => [id, text]), 'a4')}</select></label>
          <label>Direction<select name="direction"><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></label>
          <label>Pictures per page<select name="perPage">${choices(Object.keys(grids).map((n) => [n, n]), '2')}</select></label>
          <label>Fit<select name="fit"><option value="whole">Whole picture</option><option value="crop">Crop to fill</option></select></label>
          <label>Margins<select name="margin"><option value="none">None</option><option value="small">Small</option><option value="medium" selected>Medium</option><option value="large">Large</option></select></label>
          <label>Page color<input name="background" type="color" value="#ffffff"></label>
          <label class="wide">Picture quality<select name="quality">${choices(Object.entries(qualities).map(([id, [text, dpi]]) => [id, text + ' · ' + dpi + ' dpi']), 'standard')}</select></label>
          <label class="bookCheck"><input name="captions" type="checkbox" checked> Captions</label>
          <label class="bookCheck"><input name="numbers" type="checkbox" checked> Page numbers</label>
          <button class="primary wide">Make PDF</button>
        </fieldset>
        <button type="button" data-stop hidden>Stop</button>
        <progress max="1" value="0" hidden></progress>
        <p role="status"></p>
        <div class="bookResult" hidden><button type="button" data-download>Download PDF</button><button type="button" data-keep>Save to Files</button></div>
      </form>
    </div>
    <dialog class="bookPicker" aria-label="Pictures in Files"><div><b>Pictures in Files</b><button type="button" data-close>Close</button></div>
      <section></section><button type="button" class="primary" data-add disabled>Add pictures</button></dialog>
  </div>`
  const $ = (selector) => screen.querySelector(selector)
  const form = $('.bookOptions'), options = $('fieldset'), canvas = $('canvas'), list = $('.bookList')
  const input = $('[type=file]'), dialog = $('.bookPicker'), fields = form.elements
  const note = (text) => { if (!signal.aborted) $('[role=status]').textContent = text }
  const empty = 'Choose up to ' + maxPictures + ' pictures.'
  let pictures = [], pages = [], shown = 0, drawing = 0, adding = Promise.resolve(), timer, rendering, result

  function settings() {
    const values = Object.fromEntries(new FormData(form))
    for (const name of ['cover', 'captions', 'numbers']) values[name] = fields.namedItem(name).checked
    return values
  }
  function clearResult() {
    result = undefined
    $('.bookResult').hidden = true
  }
  async function preview() {
    const current = ++drawing
    clearResult()
    const values = settings()
    pages = planPages(pictures, values, measure)
    shown = Math.max(0, Math.min(shown, pages.length - 1))
    $('.bookPager').hidden = canvas.hidden = !pages.length
    if (!pages.length) return note(empty)
    $('.bookPager span').textContent = 'Page ' + (shown + 1) + ' of ' + pages.length
    $('[data-previous]').disabled = shown === 0
    $('[data-next]').disabled = shown === pages.length - 1
    note(pages.length + (pages.length === 1 ? ' page · ' : ' pages · ') + pictures.length + (pictures.length === 1 ? ' picture' : ' pictures'))
    const { width, height } = pageSize(values)
    const scale = 1200 / Math.max(width, height)
    const page = surface(Math.round(width * scale), Math.round(height * scale))
    try {
      if (!await drawPage(page, pages[shown], pictures, () => current !== drawing || signal.aborted)) return
      canvas.width = page.width
      canvas.height = page.height
      canvas.getContext('2d').drawImage(page, 0, 0)
    } catch {
      if (current === drawing) note('Could not show this page. Remove the picture and add it again.')
    }
  }
  function changed() {
    clearResult()
    clearTimeout(timer)
    timer = setTimeout(preview, 120)
  }
  function refresh() {
    options.disabled = list.hidden = !pictures.length
    $('.bookEmpty').hidden = pictures.length > 0
    list.replaceChildren(...pictures.map((item, i) => {
      const row = document.createElement('li')
      row.innerHTML = `<img alt=""><input maxlength="200" autocomplete="off" placeholder="No caption">
        <button type="button" data-move="-1">${ico(ArrowUp)}</button><button type="button" data-move="1">${ico(ArrowDown)}</button>
        <button type="button" data-remove>${ico(X)}</button>`
      row.querySelector('img').src = item.thumb
      const caption = row.querySelector('input'), remove = row.querySelector('[data-remove]')
      caption.value = item.caption
      caption.setAttribute('aria-label', 'Caption ' + (i + 1))
      caption.oninput = () => {
        item.caption = caption.value
        changed()
      }
      for (const button of row.querySelectorAll('[data-move]')) {
        const to = i + Number(button.dataset.move)
        button.setAttribute('aria-label', 'Move picture ' + (i + 1) + (to < i ? ' earlier' : ' later'))
        button.disabled = to < 0 || to >= pictures.length
        button.onclick = () => {
          pictures.splice(to, 0, ...pictures.splice(i, 1))
          refresh()
          list.children[to].querySelector('input').focus()
        }
      }
      remove.setAttribute('aria-label', 'Remove picture ' + (i + 1))
      remove.onclick = () => {
        pictures.splice(i, 1)
        refresh()
        ;(list.children[Math.min(i, pictures.length - 1)]?.querySelector('input') || $('[data-upload]')).focus()
      }
      return row
    }))
    clearTimeout(timer)
    preview()
  }

  // Read the size of each picture and make a small copy for the list. Full pictures
  // are opened only while a page needs them.
  async function add(items) {
    let failed = 0
    for (const [i, item] of items.entries()) {
      if (pictures.length >= maxPictures) {
        toast('A lookbook can have up to ' + maxPictures + ' pictures.')
        break
      }
      note('Opening picture ' + (i + 1) + ' of ' + items.length + '…')
      try {
        if (item.file?.size > maxPicture) throw Error()
        const image = await openPicture(item)
        if (signal.aborted) return
        const thumb = surface(Math.max(1, Math.round((56 * image.width) / Math.max(image.width, image.height))),
          Math.max(1, Math.round((56 * image.height) / Math.max(image.width, image.height))))
        const small = thumb.getContext('2d')
        small.imageSmoothingQuality = 'high'
        small.drawImage(image, 0, 0, thumb.width, thumb.height)
        pictures.push({ ...item, width: image.width, height: image.height, thumb: thumb.toDataURL() })
      } catch {
        failed++
      }
      if (signal.aborted) return
    }
    if (failed) toast(failed === 1 ? 'One picture could not be opened.' : failed + ' pictures could not be opened.')
    refresh()
  }
  // Uploads that overlap are added in the order they were chosen.
  const queue = (items) => (adding = adding.then(() => add(items)))
  function open(files) {
    if (rendering) return
    const images = [...files].filter((file) => ['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    if (images.length) queue(images.map((file) => ({ file, caption: plain(file.name) })))
    else if (files.length) note('Choose PNG, JPEG or WebP pictures up to 25 MB.')
  }
  async function pickFiles() {
    await filesReady
    if (signal.aborted) return
    const chosen = new Set(), section = dialog.querySelector('section'), confirm = $('[data-add]')
    const rows = listFiles()
    const update = () => {
      confirm.disabled = !chosen.size
      confirm.textContent = chosen.size ? 'Add ' + chosen.size + (chosen.size === 1 ? ' picture' : ' pictures') : 'Add pictures'
    }
    section.replaceChildren(...rows.map((row) => {
      const label = document.createElement('label')
      label.innerHTML = '<input type="checkbox"><img loading="lazy" alt=""><span></span>'
      label.querySelector('img').src = row.src
      label.querySelector('span').textContent = row.title
      label.querySelector('input').onchange = (event) => {
        // A set keeps the order in which pictures were ticked.
        if (event.target.checked) chosen.add(row)
        else chosen.delete(row)
        update()
      }
      return label
    }))
    if (!rows.length) section.textContent = 'No pictures in Files yet. Upload some or save a result first.'
    confirm.onclick = () => {
      dialog.close()
      queue([...chosen].map(({ src, title }) => ({ src, caption: plain(title) })))
    }
    update()
    dialog.showModal()
  }

  async function render() {
    if (rendering || !pictures.length) return
    clearTimeout(timer)
    await adding
    await preview()
    if (rendering || !pages.length) return
    const values = settings()
    const job = (rendering = new AbortController())
    const progress = $('progress')
    const lock = (busy) => {
      options.disabled = busy
      $('.bookWork').inert = busy
      $('[data-stop]').hidden = progress.hidden = !busy
    }
    lock(true)
    $('[data-stop]').focus()
    try {
      const title = values.title.trim() || 'Lookbook'
      const blob = await makePdf(pages, pictures, {
        title, quality: values.quality, signal: AbortSignal.any([signal, job.signal]),
        progress(part) {
          progress.value = part
          note('Making PDF · ' + Math.floor(part * 100) + '%')
        },
      })
      result = { blob, name: title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').slice(0, 80) + '.pdf' }
      $('.bookResult').hidden = false
      $('[data-keep]').disabled = false
      note('Ready · ' + pages.length + (pages.length === 1 ? ' page · ' : ' pages · ') + readable(blob.size))
    } catch (error) {
      if (!signal.aborted) note(job.signal.aborted ? 'Stopped. Your pages are still here.' : error.message)
    } finally {
      rendering = undefined
      if (!signal.aborted) {
        lock(false)
        form.querySelector(result ? '[data-download]' : '.primary').focus()
      }
    }
  }
  async function keep(event) {
    const button = event.currentTarget, { blob, name } = result
    button.disabled = true
    const id = crypto.randomUUID()
    const blobKey = 'attachment-' + id
    try {
      await filesReady
      await set(blobKey, blob, db)
      await storeFiles([{
        id, blobKey, title: name, kind: 'attachment', mime: blob.type, size: blob.size, created: Date.now(),
      }, ...allFiles()])
      toast('PDF saved to Files.')
    } catch {
      del(blobKey, db).catch(() => {})
      button.disabled = false
      note('Files could not save this PDF. Download it or free some browser storage.')
    }
  }

  form.noValidate = true
  form.oninput = changed
  form.onsubmit = (event) => {
    event.preventDefault()
    render()
  }
  input.onchange = () => {
    open(input.files)
    input.value = ''
  }
  $('[data-upload]').onclick = () => input.click()
  $('[data-files]').onclick = pickFiles
  $('[data-example]').onclick = () => queue([0, 4, 6, 10, 12].map((i) => ({ src: examples[i].src, caption: examples[i].title })))
  $('[data-close]').onclick = () => dialog.close()
  $('[data-stop]').onclick = () => rendering?.abort()
  $('[data-download]').onclick = () => save(result.blob, result.name)
  $('[data-keep]').onclick = keep
  $('[data-previous]').onclick = () => {
    shown--
    preview()
  }
  $('[data-next]').onclick = () => {
    shown++
    preview()
  }
  const desk = $('.bookDesk')
  desk.ondragover = (event) => event.preventDefault()
  desk.ondrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    open(event.dataTransfer.files)
  }
  signal.addEventListener('abort', () => {
    drawing++
    clearTimeout(timer)
  }, { once: true })
  note(empty)
  if (routeData?.pictures) {
    fields.namedItem('title').value = routeData.name || ''
    await queue(routeData.pictures.map(({ src, title }) => ({ src, caption: plain(title) })))
  }
}
