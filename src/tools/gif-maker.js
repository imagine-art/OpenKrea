import { ArrowLeft, ArrowRight, Film, Images, Plus, X } from 'lucide'
import { del, get, set } from 'idb-keyval'
import { photos } from '../photos.js'
import { checkClip, checkPlan, clipPlan, frameSize, maxPictures, maxSeconds, picturePlan } from './gif-model.js'
import { drawFrame, makeGif } from './gif-render.js'
import { readMovie } from './movie-reader.js'
import { loadImage, surface } from './references.js'
import './gif-maker.css'

const maxClip = 250 * 1024 * 1024
const maxPicture = 25 * 1024 * 1024
const readable = (bytes) => bytes < 1e6 ? Math.ceil(bytes / 1000) + ' KB' : (bytes / 1e6).toFixed(1) + ' MB'

export async function gifMaker(ctx) {
  const { screen, signal, db, save, toast, ico, badge, assets, storeFiles, allFiles, filesReady, routeData } = ctx
  screen.innerHTML = `<div class="gifDesk">
    <div class="gifHead"><h1>${badge('gif')}GIF Maker</h1><p>Turn a clip or a set of pictures into a GIF on this device.</p></div>
    <div class="gifMain">
      <section class="gifWork" aria-label="Preview">
        <div class="gifStage">
          <div class="gifEmpty"><p>Drop a video or several pictures here.</p><button type="button" data-example>Try example pictures</button></div>
          <canvas hidden aria-label="Preview frame"></canvas><img hidden alt="Finished GIF">
        </div>
        <div class="gifSources">
          <button type="button" data-upload>${ico(Plus)} Upload</button>
          <button type="button" data-clips>${ico(Film)} Saved videos</button>
          <button type="button" data-assets>${ico(Images)} Add from Files</button>
          <input hidden type="file" multiple accept="video/mp4,video/webm,video/quicktime,image/png,image/jpeg,image/webp" aria-label="Clip or pictures">
        </div>
        <div class="gifRange" hidden>
          <label><span>Start <b></b></span><input name="start" type="range" min="0" step=".01" value="0"></label>
          <label><span>End <b></b></span><input name="end" type="range" min="0" step=".01" value="0"></label>
        </div>
        <ol class="gifStrip" aria-label="Pictures" hidden></ol>
      </section>
      <form class="gifOptions">
        <fieldset disabled>
          <label data-clip>Frames per second<select name="rate">${[5, 8, 10, 12, 15, 20, 25].map((n) => `<option ${n === 12 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
          <label data-clip>Speed<select name="speed"><option value="0.5">Half</option><option value="1" selected>Normal</option><option value="1.5">1.5×</option><option value="2">2×</option><option value="4">4×</option></select></label>
          <label data-pictures>Time per picture (s)<input name="seconds" type="number" min="0.05" max="10" step="0.05" value="0.6"></label>
          <label>Direction<select name="direction"><option value="forward">Forward</option><option value="reverse">Reverse</option><option value="bounce">Back and forth</option></select></label>
          <label>Shape<select name="ratio"><option value="source">Original</option><option value="1">Square · 1:1</option><option value="1.777777778">Landscape · 16:9</option><option value="0.8">Portrait · 4:5</option><option value="0.5625">Story · 9:16</option></select></label>
          <label>Largest width<select name="width"><option value="240">240 px</option><option value="320">320 px</option><option value="480" selected>480 px</option><option value="640">640 px</option><option value="800">800 px</option><option value="1080">1080 px</option></select></label>
          <label>Colors<select name="colors"><option>16</option><option>32</option><option>64</option><option>128</option><option selected>256</option></select></label>
          <label>Color blending<select name="dither"><option value="pattern">Pattern · smaller file</option><option value="smooth">Smooth · larger file</option><option value="none">Off · flat colors</option></select></label>
          <label>Largest file (MB, 0 for any)<input name="limit" type="number" min="0" max="100" step="0.1" value="0"></label>
          <label>Caption<input name="caption" maxlength="100" autocomplete="off" placeholder="Optional"></label>
          <label>Caption position<select name="place"><option value="bottom">Bottom</option><option value="top">Top</option></select></label>
          <label class="gifCheck"><input name="loop" type="checkbox" checked> Repeat forever</label>
          <button class="primary">Make GIF</button>
        </fieldset>
        <button type="button" data-stop hidden>Stop</button>
        <progress max="1" value="0" hidden></progress>
        <p role="status">Choose a clip up to 250 MB or up to ${maxPictures} pictures.</p>
        <div class="gifResult" hidden><button type="button" data-download>Download GIF</button><button type="button" data-keep>Save to Files</button></div>
      </form>
    </div>
    <dialog class="gifClips" aria-label="Saved videos"><div><b>Saved videos</b><button type="button" data-close>Close</button></div><section></section></dialog>
  </div>`
  const $ = (selector) => screen.querySelector(selector)
  const form = $('.gifOptions'), options = $('fieldset'), canvas = $('canvas'), output = $('.gifStage img')
  const input = $('[type=file]'), range = $('.gifRange'), strip = $('.gifStrip'), dialog = $('.gifClips')
  const [start, end] = range.querySelectorAll('input')
  const note = (text) => { if (!signal.aborted) $('[role=status]').textContent = text }
  let movie, pictures = [], name = 'animation'
  let seeking = Promise.resolve(), turn = 0, drawing = 0, rendering, result, resultURL, shown = 0

  function clearResult() {
    if (resultURL) URL.revokeObjectURL(resultURL)
    resultURL = result = undefined
    output.hidden = $('.gifResult').hidden = true
    output.removeAttribute('src')
    canvas.hidden = !movie && !pictures.length
  }
  function values() {
    const data = Object.fromEntries(new FormData(form))
    for (const key of ['rate', 'speed', 'width', 'colors']) data[key] = +data[key]
    data.seconds = form.elements.seconds.valueAsNumber
    data.limit = form.elements.limit.valueAsNumber
    return { ...data, loop: form.elements.loop.checked, start: +start.value, end: +end.value }
  }
  function planned(settings) {
    if (!(settings.limit === 0 || (settings.limit >= 0.1 && settings.limit <= 100)))
      throw Error('Enter a largest file from 0.1 to 100 MB, or 0 for any size.')
    let plan
    if (movie) {
      checkClip(settings, movie.duration)
      plan = clipPlan(settings)
    } else {
      if (!(settings.seconds >= 0.05 && settings.seconds <= 10)) throw Error('Enter a time per picture from 0.05 to 10 seconds.')
      plan = picturePlan(pictures.length, settings)
    }
    checkPlan(plan)
    return plan
  }
  const source = () => movie
    ? {
        width: movie.video.videoWidth, height: movie.video.videoHeight, noisy: true,
        // The last frame ends at the duration, where some browsers show nothing.
        // Seeks wait for each other, so that a frame always belongs to its time.
        at({ time, stale }) {
          const seek = () => stale?.() ? undefined : movie.seek(Math.max(0, Math.min(time, movie.duration - 0.01)))
          return (seeking = seeking.then(seek, seek))
        },
      }
    : { width: pictures[0].image.width, height: pictures[0].image.height, at: ({ picture }) => pictures[picture].image }

  // Draw one frame with the current settings. A newer request replaces an older one.
  async function preview() {
    const current = ++drawing
    clearResult()
    if (canvas.hidden || rendering) return
    try {
      const settings = values()
      const from = source()
      const stale = () => current !== drawing || signal.aborted || !!rendering
      const picture = await from.at({ time: shown, picture: Math.min(shown, pictures.length - 1), stale })
      if (stale()) return
      Object.assign(canvas, frameSize(from, settings.ratio, settings.width))
      drawFrame(canvas, picture, settings)
      const plan = planned(settings)
      const seconds = plan.reduce((sum, { delay }) => sum + delay, 0) / 100
      note(canvas.width + ' × ' + canvas.height + ' · ' + plan.length + (plan.length === 1 ? ' frame · ' : ' frames · ') + seconds.toFixed(1) + ' s')
    } catch (error) {
      if (current === drawing) note(error.message)
    }
  }
  function refresh() {
    const ready = !!movie || pictures.length > 0
    options.disabled = !ready
    $('.gifEmpty').hidden = ready
    range.hidden = !movie
    strip.hidden = !pictures.length
    for (const field of form.querySelectorAll('[data-clip]')) field.hidden = !movie
    for (const field of form.querySelectorAll('[data-pictures]')) field.hidden = !!movie
    range.querySelectorAll('b').forEach((label, i) => { label.textContent = (+[start, end][i].value).toFixed(2) + ' s' })
    strip.replaceChildren(...pictures.map((item, i) => {
      const row = document.createElement('li')
      row.innerHTML = `<button type="button" data-show><img alt=""></button><div>
        <button type="button" data-move="-1">${ico(ArrowLeft)}</button><button type="button" data-move="1">${ico(ArrowRight)}</button>
        <button type="button" data-remove>${ico(X)}</button></div>`
      row.querySelector('img').src = item.thumb
      const show = row.querySelector('[data-show]'), [earlier, later] = row.querySelectorAll('[data-move]')
      const remove = row.querySelector('[data-remove]')
      show.setAttribute('aria-label', 'Show picture ' + (i + 1))
      earlier.setAttribute('aria-label', 'Move picture ' + (i + 1) + ' earlier')
      later.setAttribute('aria-label', 'Move picture ' + (i + 1) + ' later')
      remove.setAttribute('aria-label', 'Remove picture ' + (i + 1))
      earlier.disabled = i === 0
      later.disabled = i === pictures.length - 1
      show.onclick = () => {
        shown = i
        preview()
      }
      for (const button of [earlier, later]) button.onclick = () => {
        const to = i + Number(button.dataset.move)
        pictures.splice(to, 0, ...pictures.splice(i, 1))
        shown = to
        refresh()
        strip.children[to].querySelector('[data-show]').focus()
      }
      remove.onclick = () => {
        pictures.splice(i, 1)
        shown = Math.max(0, Math.min(shown, pictures.length - 1))
        refresh()
        ;(strip.children[shown]?.querySelector('[data-show]') || $('[data-upload]')).focus()
        if (!pictures.length) note('Choose a clip or some pictures.')
      }
      return row
    }))
    preview()
  }

  async function openClip(blob, title) {
    const current = ++turn
    note('Reading video…')
    try {
      if (blob.size > maxClip) throw Error('Choose a video under 250 MB.')
      const next = await readMovie(blob, signal)
      if (signal.aborted || current !== turn || rendering) return next.close()
      movie?.close()
      movie = next
      pictures = []
      shown = 0
      name = title.replace(/\.[^.]*$/, '') || 'animation'
      start.max = end.max = String(next.duration)
      start.value = '0'
      end.value = String(Math.min(5, next.duration))
      refresh()
    } catch (error) {
      if (current === turn) note(error.message)
    }
  }
  async function addPictures(items) {
    const current = ++turn
    let failed = 0
    const loaded = []
    for (const { src, file } of items) {
      if (pictures.length + loaded.length >= maxPictures) {
        toast('A GIF can have up to ' + maxPictures + ' pictures.')
        break
      }
      const url = file && URL.createObjectURL(file)
      try {
        if (file?.size > maxPicture) throw Error()
        const image = await loadImage(url || src)
        // Keep only the pixels a GIF can use. Many full photos would fill the memory.
        const scale = Math.min(1, 1920 / Math.max(image.width, image.height))
        const copy = surface(Math.max(1, Math.round(image.width * scale)), Math.max(1, Math.round(image.height * scale)))
        copy.getContext('2d').drawImage(image, 0, 0, copy.width, copy.height)
        const small = surface(96, 72)
        drawFrame(small, copy, { caption: '' })
        loaded.push({ image: copy, thumb: small.toDataURL('image/jpeg', 0.8) })
      } catch {
        failed++
      } finally {
        if (url) URL.revokeObjectURL(url)
      }
      if (signal.aborted || current !== turn || rendering) return
    }
    if (failed) toast(failed === 1 ? 'One picture could not be opened.' : failed + ' pictures could not be opened.')
    if (!loaded.length) return
    movie?.close()
    movie = undefined
    if (!pictures.length) name = 'animation'
    shown = pictures.length
    pictures.push(...loaded)
    refresh()
  }
  function open(files) {
    if (rendering) return
    const list = [...files]
    const clip = list.find((file) => file.type.startsWith('video/'))
    if (clip) return openClip(clip, clip.name)
    const images = list.filter((file) => ['image/png', 'image/jpeg', 'image/webp'].includes(file.type))
    if (images.length) return addPictures(images.map((file) => ({ file })))
    if (list.length) note('Choose an MP4, MOV or WebM clip, or PNG, JPEG or WebP pictures.')
  }

  async function render() {
    if (rendering) return
    const settings = values()
    let plan
    try {
      plan = planned(settings)
    } catch (error) {
      return note(error.message)
    }
    const job = (rendering = new AbortController())
    drawing++
    clearResult()
    const progress = $('progress')
    const lock = (busy) => {
      options.disabled = busy
      $('.gifWork').inert = busy
      $('[data-stop]').hidden = progress.hidden = !busy
    }
    lock(true)
    $('[data-stop]').focus()
    try {
      result = await makeGif(source(), plan, settings, {
        signal: AbortSignal.any([signal, job.signal]),
        progress({ done, total, attempt }) {
          progress.value = done / total
          note((attempt > 1 ? 'Trying a smaller size · ' : 'Making GIF · ') + Math.floor((done / total) * 100) + '%')
        },
      })
      resultURL = URL.createObjectURL(result.blob)
      output.src = resultURL
      output.hidden = $('.gifResult').hidden = false
      canvas.hidden = true
      $('[data-keep]').disabled = false
      note('Ready · ' + result.width + ' × ' + result.height + ' · ' + readable(result.blob.size))
    } catch (error) {
      if (!signal.aborted) note(job.signal.aborted ? 'Stopped. Your settings are still here.' : error.message)
    } finally {
      rendering = undefined
      if (!signal.aborted) {
        lock(false)
        form.querySelector(result ? '[data-download]' : '.primary').focus({ preventScroll: true })
        // On a phone the settings are below the preview.
        if (result) $('.gifStage').scrollIntoView({ block: 'nearest' })
      }
    }
  }
  async function keep(event) {
    const button = event.currentTarget, { blob, width, height } = result
    button.disabled = true
    const id = crypto.randomUUID()
    const blobKey = 'attachment-' + id
    try {
      await filesReady
      await set(blobKey, blob, db)
      await storeFiles([{
        id, blobKey, title: name + '.gif', kind: 'attachment', mime: 'image/gif', size: blob.size, width, height, created: Date.now(),
      }, ...allFiles()])
      toast('GIF saved to Files.')
    } catch {
      del(blobKey, db).catch(() => {})
      button.disabled = false
      note('Files could not save this GIF. Download it or free some browser storage.')
    }
  }
  async function listClips() {
    const list = dialog.querySelector('section')
    list.textContent = 'Loading…'
    dialog.showModal()
    try {
      const clips = ((await get('video-library-v1', db)) || []).filter((clip) => !clip.deletedAt)
      if (signal.aborted) return
      list.replaceChildren(...clips.map((clip) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.textContent = clip.name + ' · ' + readable(clip.blob.size)
        button.onclick = () => {
          dialog.close()
          openClip(clip.blob, clip.name)
        }
        return button
      }))
      if (!clips.length) list.textContent = 'No saved videos yet. Render one in Video or Video Editor and save it.'
    } catch {
      list.textContent = 'Could not open your saved videos. Allow browser storage and try again.'
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault()
    render()
  }
  form.noValidate = true
  form.oninput = preview
  // Keep a selection of at least one step and at most the longest GIF.
  range.oninput = ({ target }) => {
    if (target === start) {
      if (+start.value > +end.value - 0.05) end.value = String(+start.value + 0.05)
      if (+start.value > +end.value - 0.05) start.value = String(+end.value - 0.05)
      if (+end.value - +start.value > maxSeconds) end.value = String(+start.value + maxSeconds)
    } else {
      if (+end.value < +start.value + 0.05) start.value = String(+end.value - 0.05)
      if (+end.value < +start.value + 0.05) end.value = String(+start.value + 0.05)
      if (+end.value - +start.value > maxSeconds) start.value = String(+end.value - maxSeconds)
    }
    shown = +target.value
    range.querySelectorAll('b').forEach((label, i) => { label.textContent = (+[start, end][i].value).toFixed(2) + ' s' })
    preview()
  }
  input.onchange = () => {
    open(input.files)
    input.value = ''
  }
  $('[data-upload]').onclick = () => input.click()
  $('[data-clips]').onclick = listClips
  $('[data-assets]').onclick = () => assets((src) => addPictures([{ src }]))
  $('[data-example]').onclick = () => addPictures([4, 6, 0].map((i) => ({ src: photos[i] })))
  $('[data-close]').onclick = () => dialog.close()
  $('[data-stop]').onclick = () => rendering?.abort()
  $('[data-download]').onclick = () => save(result.blob, name + '.gif')
  $('[data-keep]').onclick = keep
  const stage = $('.gifDesk')
  stage.ondragover = (event) => event.preventDefault()
  stage.ondrop = (event) => {
    event.preventDefault()
    event.stopPropagation()
    open(event.dataTransfer.files)
  }
  signal.addEventListener('abort', () => {
    turn++
    drawing++
    movie?.close()
    if (resultURL) URL.revokeObjectURL(resultURL)
  }, { once: true })
  refresh()
  note('Choose a clip up to 250 MB or up to ' + maxPictures + ' pictures.')
  if (routeData?.clip) await openClip(routeData.clip, routeData.name || 'animation')
}
