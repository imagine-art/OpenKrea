import { get, set } from 'idb-keyval'
import { zipSync, strToU8 } from 'fflate'
import './brand.css'
import UndoManager from '../local/vendor/ads/history.js'
import { campaign } from './brand-campaign.js'
import { examplePhoto } from './brand-catalog.js'
import { brandImporter } from './brand-import.js'

import { teapot } from '../photos.js'
import { drawLines, fitLines } from './text-lines.js'
import { palette } from './color-samples.js'
export { palette } from './color-samples.js'

async function load(src) {
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}

export async function brand({
  screen,
  runner,
  assets,
  upload,
  filesReady,
  allFiles,
  storeFiles,
  go,
  openTool,
  routeData,
  save,
  db,
  signal,
  src,
  toast,
}) {
  // Load the saved kit and images before exposing interactive controls. An
  // early click must never disappear while the first product is decoding.
  screen.innerHTML = '<p role="status" class="brandPending">Opening your brand kit…</p>'
  let kit, image, logo
  try {
    kit = (await get('brand-v1', db)) || {}
    image = await load(src || (kit.example ? teapot : kit.image) || teapot)
    logo = kit.logo ? await load(kit.logo) : null
  } catch {
    if (signal.aborted) return
    screen.innerHTML = '<p role="alert" class="brandPending">Could not reopen the saved brand kit. Check browser storage and try again.</p><button>Try again</button>'
    screen.querySelector('button').onclick = () => openTool('ad-studio', routeData)
    return
  }
  if (signal.aborted) return
  screen.innerHTML = `<div class="kitDesk">
 <div class="kitHead"><a href="#ads">Ad layouts</a><span aria-hidden="true">›</span><span>Brand kit</span><button data-import-brand>Import from website</button><a href="#ads" data-single>Single image editor ↗</a></div>
 <div class="kitHistory row"><button data-catalog>Product catalog &amp; batches ↓</button><button data-undo disabled>Undo</button><button data-redo disabled>Redo</button></div>
 <div class="kitGrid">
 <section class="kitForm">
 <div class="kitIntro"><h1>Build your brand kit</h1><p>Turn your logo, product photos and approved wording into ads for social media.</p></div>
 <section class="kitLogo"><b>Logo</b>
 <button data-logo><img hidden alt="Current brand logo"><span>Choose logo</span></button>
 <div class="row"><button data-add>Upload logo</button><button data-clear>Clear</button></div>
 </section>
 <section class="kitName"><label>Name<input maxlength="44" name="brand" placeholder="Your brand"></label>
 <label>Website<input type="url" name="website" placeholder="https://example.org" maxlength="180"></label></section>
 <label class="kitTitle">Campaign headline<textarea name="title" maxlength="56" rows="3">Meet the new collection</textarea></label>
 <label>About this brand<textarea name="description" maxlength="700" rows="7" placeholder="What do you make? What makes it different?"></textarea></label>
 <section><b>Palette</b><div class="kitPalette"></div>
 <div class="row"><label>Accent<input name="accent" type="color" value="#ff572e"></label>
 <label>Text<input name="ink" type="color" value="#ffffff"></label></div></section>
 <section><label>Typeface<select name="font"><option>Inter Variable</option><option>Georgia</option><option>Arial</option><option>Courier New</option></select></label>
 <label>Call to action<input name="cta" maxlength="28" value="Shop now"></label></section>
 <label>Audience<textarea name="audience" maxlength="260" placeholder="Who is this for?" rows="3"></textarea></label>
 <label>Voice<textarea name="voice" maxlength="260" placeholder="How should the brand sound?" rows="3"></textarea></label>
 <label class="kitClaims">Approved claims<textarea name="claims" rows="4" maxlength="1200" placeholder="One verified statement per line"></textarea></label>
 <div class="kitFoot"><small role="status">Brand notes stay in this browser. Save your changes before leaving.</small>
 <div class="row"><button data-store>Save brand kit</button><button data-preview class="primary">Campaign ↓</button></div></div>
 </section>
 <div class="kitResults" tabindex="-1">
 <h2>One campaign, three formats.</h2><small data-example>Example product · Teapot</small>
 <div class="row"><button data-asset>Select asset</button><button data-upload>Upload product</button><button data-back>Brand details ↑</button></div>
 <div class="kitFrames"></div>
 <div class="row"><label>Shade<input type="range" min="0" max="100" name="shade" value="80"></label>
 <label>Focus<input type="range" min="0" max="100" name="focus" value="50"></label></div>
 <div class="row"><button data-all class="primary">Save all to Files</button><button data-zip>Download campaign ZIP</button></div>
 </div>
 <section class="adCampaign" tabindex="-1"></section></div></div>`
  const $ = (s) => screen.querySelector(s)
  const value = (name) => $('[name="' + name + '"]').value
  const note = (text) => ($('[role=status]').textContent = text)
  const profile = ['description', 'website', 'audience', 'voice', 'claims']
  const fields = ['brand', 'accent', 'ink', 'font', 'title', 'cta', 'shade', 'focus', ...profile]
  const example = () => image.src === teapot
  for (const name of fields)
    if (kit[name] != null) $('[name="' + name + '"]').value = kit[name]
  const frames = [
    [1080, 1080, 'Post'],
    [1080, 1920, 'Story'],
    [1920, 1080, 'Landscape'],
  ].map(([w, h, name]) => {
    const frame = document.createElement('div')
    frame.innerHTML = '<canvas></canvas><b></b><small></small>'
    const canvas = frame.querySelector('canvas')
    canvas.width = w
    canvas.height = h
    frame.querySelector('b').textContent = name
    frame.querySelector('small').textContent = w + ' × ' + h
    $('.kitFrames').append(frame)
    return { canvas, name }
  })
  function draw() {
    const label = $('[data-example]')
    label.hidden = !examplePhoto(image.getAttribute('src'))
    label.textContent = example() ? 'Example product · Teapot' : 'Example photo'
    $('[data-clear]').disabled = !logo
    const preview = $('[data-logo] img')
    if (logo && preview.src !== logo.src) preview.src = logo.src
    preview.hidden = !logo
    $('[data-logo] span').textContent = logo ? 'Change logo' : 'Choose logo'
    for (const { canvas } of frames) {
      const { width: w, height: h } = canvas,
        ctx = canvas.getContext('2d')
      const size = Math.min(w, h),
        pad = size * 0.065,
        zoom = Math.max(w / image.width, h / image.height)
      ctx.save()
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(
        image,
        ((w - image.width * zoom) * value('focus')) / 100,
        ((h - image.height * zoom) * value('focus')) / 100,
        image.width * zoom,
        image.height * zoom,
      )
      const gradient = ctx.createLinearGradient(0, h * 0.25, 0, h)
      gradient.addColorStop(0, 'transparent')
      gradient.addColorStop(1, 'rgba(0,0,0,' + value('shade') / 100 + ')')
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = value('ink')
      let x = pad
      if (logo) {
        const s = (size * 0.13) / Math.max(logo.width, logo.height)
        ctx.drawImage(logo, pad, pad, logo.width * s, logo.height * s)
        x += logo.width * s + pad * 0.35
      }
      ctx.font = '600 ' + size * 0.04 + 'px "' + value('font') + '"'
      ctx.fillText(value('brand'), x, pad + size * 0.07, w - x - pad)
      const title = fitLines(ctx, value('title'), {
        width: w - 2 * pad, size: size * 0.073, font: (px) => '650 ' + px + 'px "' + value('font') + '"',
      })
      drawLines(ctx, title, pad, h - pad - size * 0.14 - title.height)
      if (value('cta')) {
        ctx.font = '600 ' + size * 0.033 + 'px "' + value('font') + '"'
        const bw = Math.min(w - 2 * pad, ctx.measureText(value('cta')).width + pad)
        ctx.fillStyle = value('accent')
        ctx.beginPath()
        ctx.roundRect(pad, h - pad - size * 0.087, bw, size * 0.087, size * 0.045)
        ctx.fill()
        ctx.fillStyle = value('ink')
        ctx.fillText(value('cta'), pad * 1.5, h - pad - size * 0.032, bw - pad)
      }
      ctx.restore()
    }
  }
  let colors = []
  function swatches(photo, samples) {
    colors = samples?.length ? samples : palette(photo)
    const box = $('.kitPalette')
    box.replaceChildren()
    for (const color of colors) {
      const btn = document.createElement('button')
      btn.title = color
      btn.setAttribute('aria-label', 'Use ' + color)
      btn.style.background = color
      btn.onclick = () => {
        $('[name=accent]').value = color
        draw()
        changed()
      }
      box.append(btn)
    }
  }
  const pick = async (src, isLogo) => {
    try {
      const next = await load(src)
      if (signal.aborted) return
      if (isLogo) logo = next
      else image = next
      swatches(next)
      draw()
      changed()
    } catch (e) {
      toast(e.message)
    }
  }
  $('[data-logo]').onclick = () => assets((src) => pick(src, true))
  $('[data-add]').onclick = () => upload((src) => pick(src, true))
  $('[data-clear]').onclick = () => {
    logo = null
    swatches(image)
    draw()
    changed()
  }
  $('[data-asset]').onclick = () => assets((src) => pick(src, false))
  $('[data-upload]').onclick = () => upload((src) => pick(src, false))
  $('.kitGrid').oninput = (event) => {
    if (!fields.includes(event.target.name)) return
    if (!profile.includes(event.target.name)) draw()
    if (event.target.closest('.kitForm')) note('Save this kit to keep your changes.')
  }
  $('.kitGrid').onchange = (event) => {
    if (fields.includes(event.target.name)) changed()
  }
  $('[data-catalog]').onclick = () => {
    $('.adCampaign').focus({ preventScroll: true })
    $('.adCampaign').scrollIntoView({ block: 'start' })
  }
  $('[data-preview]').onclick = () => {
    $('.kitResults').focus({ preventScroll: true })
    $('.kitResults').scrollIntoView({ block: 'start' })
  }
  $('[data-back]').onclick = () => {
    $('[name=brand]').focus({ preventScroll: true })
    $('.kitDesk').scrollIntoView({ block: 'start' })
  }
  const record = () =>
    Object.fromEntries(['brand', 'accent', 'ink', 'font', 'title', 'cta', 'shade', 'focus'].map((k) => [k, value(k)]))
  // Share decoded media between undo entries. Only persist portable URLs and blobs.
  const portable = (photo) => photo?.getAttribute('src')
  const form = () => Object.fromEntries(fields.map((name) => [name, value(name)]))
  const project = () => ({
    ...form(), colors, image: portable(image), logo: portable(logo), example: example(),
  })
  const history = new UndoManager()
  history.setLimit(24)
  history.setCallback(() => {
    $('[data-undo]').disabled = !history.hasUndo()
    $('[data-redo]').disabled = !history.hasRedo()
  })
  $('[data-undo]').onclick = () => history.undo()
  $('[data-redo]').onclick = () => history.redo()
  window.addEventListener('keydown', (event) => {
    if ($('.kitHistory').inert || event.defaultPrevented || !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'z' || event.target.matches('input,textarea,select') ||
        document.querySelector('dialog[open]')) return
    event.preventDefault()
    event.shiftKey ? history.redo() : history.undo()
  }, { signal })
  const snapshot = () => ({ form: form(), colors, image, logo, catalog: panel.read() })
  let last
  function restore(entry) {
    last = entry
    for (const key of fields) $('[name=' + key + ']').value = entry.form[key]
    image = entry.image
    logo = entry.logo
    swatches(logo || image, entry.colors)
    draw()
    panel.restore(entry.catalog)
    note('Save this kit to keep your changes.')
  }
  function changed() {
    const before = last
    const after = snapshot()
    if (before.catalog === after.catalog) panel.refresh()
    last = after
    history.add({ undo: () => restore(before), redo: () => restore(after) })
    note('Save this kit to keep your changes.')
  }
  async function persist() {
    try {
      const current = last
      await set('brand-v1', { ...project(), catalog: panel.read() }, db)
      if (!signal.aborted && last === current) note('Brand kit and project saved in this browser.')
      return last === current
    } catch {
      if (!signal.aborted) toast('Could not save. Free space or download your campaign before leaving.')
      return false
    }
  }
  $('[data-store]').onclick = persist
  $('[data-all]').onclick = async (event) => {
    const button = event.currentTarget
    button.disabled = true
    try {
      const items = frames.map(({ canvas, name }) => ({
        src: canvas.toDataURL(), title: (value('brand') || 'Campaign') + ' · ' + name +
          (examplePhoto(portable(image)) ? ' · Example photo' : ''),
        kind: 'image', id: crypto.randomUUID(), created: Date.now(),
      }))
      if (items.some(item => !item.src.startsWith('data:image/png;base64,'))) throw Error('Missing image')
      await filesReady
      await storeFiles([...items, ...allFiles()])
      if (!signal.aborted) go('files')
    } catch {
      if (!signal.aborted) toast('Could not save the campaign. Free up browser storage or download the ZIP.')
    } finally {
      button.disabled = false
    }
  }
  $('[data-zip]').onclick = async () => {
    try {
      const entries = {
        'campaign.json': strToU8(JSON.stringify({ ...record(), colors }, null, 2)),
      }
      const images = await Promise.all(
        frames.map(({ canvas }) => new Promise((resolve) => canvas.toBlob(resolve))),
      )
      for (const [i, blob] of images.entries())
        entries[frames[i].name + '.png'] = new Uint8Array(await blob.arrayBuffer())
      if (!signal.aborted)
        save(
          new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' }),
          'campaign.zip',
        )
    } catch (e) {
      toast(e.message)
    }
  }
  const importer = brandImporter({
    screen,
    signal,
    apply: async (draft, session) => {
      const importedLogo = draft.logo && await load(draft.logo)
      if (signal.aborted || session.aborted) return
      if (importedLogo) logo = importedLogo
      for (const name of ['brand', 'title', 'cta', 'accent', 'website', 'description'])
        if (draft[name]) $('[name=' + name + ']').value = draft[name]
      swatches(logo || image, draft.colors)
      draw()
      changed()
      note('Brand details applied. Save the brand kit to keep this draft.')
    },
  })
  $('[data-import-brand]').onclick = importer
  $('[data-single]').onclick = (e) => {
    e.preventDefault()
    openTool('ads', { kit: { ...record(), image: image.src, logo: logo?.src } })
  }
  swatches(logo || image, kit.colors)
  draw()
  const panel = campaign({
    root: $('.adCampaign'), signal, runner, assets, upload, save,
    kit: project, changed, persist, initial: kit.catalog,
  })
  last = snapshot()
  if (routeData?.importBrand) importer()
}
