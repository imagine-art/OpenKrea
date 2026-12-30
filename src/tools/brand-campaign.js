import { adJobs, claimsFor, examplePhoto, maxProducts, placements, product, shopifyCSV } from './brand-catalog.js'
import { readResource, logoPng } from './brand-source.js'
import { AD_LAYOUTS, renderCreative } from './brand-render.js'
import { agentFeedback, backgroundOptions, batchZip, makeBatch, setupNeeded } from './brand-batch.js'
import { writerApproval } from '../local/writer/draft.js'
import './brand-campaign.css'

export function campaign({ root, signal, runner, upload, assets, kit, changed, persist, save, initial }) {
  let state = initial || {
    products: [], ratios: ['1:1'], layout: 'overlay', engine: 'photo',
    brief: '', question: '', results: [],
  }
  root.innerHTML = `
  <h2>Product catalog</h2>
  <p>Add products and choose a placement to turn your brand kit into a set of ads.</p>
  <fieldset>
    <div class="row">
      <button data-current>Add current photo</button><button data-new>Upload a product</button>
      <button data-shop>Import Shopify CSV</button>
      <input type="file" accept=".csv,text/csv" data-csv hidden>
    </div>
    <small>Shopify product export · Up to 100 products and 2 MB. Photos load only when you ask.</small>
    <div class="adShelf" data-shelf></div>
    <div class="adWorkspace" hidden>
      <div class="adOptions">
        <label><input type="checkbox" data-prop="enabled"> Include this product</label>
        <label>Product name<input data-prop="name" maxlength="160"></label>
        <label>SKU<input data-prop="sku" maxlength="80"></label>
        <div class="adSources" hidden>
          <label>Store photo address<select data-source></select></label>
          <small>Loading contacts this address without cookies. Use only photos you may use.</small>
          <button data-fetch>Fetch this photo</button>
        </div>
        <div class="row"><button data-change>Upload photo</button><button data-files>Choose from Files</button><button data-remove>Remove product</button></div>
        <label>Product headline<input data-prop="headline" maxlength="56" placeholder="Use the campaign headline"></label>
        <label>Approved claim<select data-prop="claim"></select></label>
        <small>Use the approved claims field in your brand kit to add or remove statements.</small>
        <label>Designs per placement<select data-prop="count"><option>1</option><option>2</option><option>3</option><option>4</option></select></label>
      </div>
      <section class="adSocial">
        <b>Social preview</b><small data-preview-source></small>
        <select aria-label="Preview placement" data-view></select>
        <div class="adPost">
          <strong data-author></strong>
          <div data-visual></div>
          <small data-caption></small>
        </div>
      </section>
    </div>
    <div class="adPlacements"><b>Placements</b></div>
    <div class="adWorkspace">
      <div class="adOptions">
        <label>Start with<select data-setting="layout"></select></label>
        <small>Extra designs rotate through the four layouts.</small>
        <label>Background<select data-setting="engine">
          <option value="photo">Original photo · free</option>
          <option value="local">New background · local image model</option>
        </select></label>
        <label data-brief hidden>Background direction
          <textarea data-setting="brief" maxlength="450" placeholder="Warm paper with soft, diagonal sunlight"></textarea></label>
        <small data-cost></small>
        <output data-total></output>
        <button data-make class="primary"></button>
      </div>
      <aside class="adOptions">
        <b>Ask the writing agent</b>
        <label>Feedback on the selected product<textarea data-setting="question" maxlength="400" placeholder="How can I make this headline clearer?"></textarea></label>
        <small>Reviews your text locally. The first use may download 367 MB. Review suggestions before changing your copy.</small>
        <button data-ask>Get feedback</button>
        <div data-answer></div>
      </aside>
    </div>
  </fieldset>
  <div class="row"><p data-batch-message aria-live="polite"></p><button data-stop hidden>Stop</button></div>
  <dialog data-writing-consent aria-label="Start the writing agent">
    <form method="dialog">
      <h2>Review this ad locally</h2>
      <p>Your copy stays on this device. The first review may download a 367 MB writing model.</p>
      <div class="row"><button value="cancel" autofocus>Cancel</button><button class="primary" value="start">Review this ad</button></div>
    </form>
  </dialog>
  <div data-gallery></div>
  <div class="row"><button data-save-campaign>Save project</button><button data-batch-zip hidden>Download batch ZIP</button></div>`
  const $ = (q) => root.querySelector(q)
  const button = (id) => $('[data-' + id + ']')
  const say = (text) => (button('batch-message').textContent = text)
  const active = () => state.products.find((item) => item.id === state.selected)
  const controls = [...root.querySelectorAll('[data-prop]')]
  const settings = [...root.querySelectorAll('[data-setting]')]
  const claim = $('[data-prop=claim]')
  const engine = $('[data-setting=engine]')
  const view = button('view')
  const gallery = button('gallery')
  const urls = []
  let working, version = 0, writerReady = false
  const release = () => {
    for (const url of urls.splice(0)) URL.revokeObjectURL(url)
  }
  signal.addEventListener('abort', release, { once: true })

  const options = []
  for (const [ratio, title] of Object.entries(placements)) {
    const label = document.createElement('label')
    const check = document.createElement('input')
    check.type = 'checkbox'
    check.value = ratio
    options.push(check)
    check.onchange = () => {
      const ratios = options.filter((c) => c.checked).map((c) => c.value)
      change({ ratios, view: ratios.includes(state.view) ? state.view : ratios[0] })
    }
    label.append(check, ' ' + title + ' · ' + ratio)
    $('.adPlacements').append(label)
  }
  for (const { id, name } of AD_LAYOUTS) $('[data-setting=layout]').add(new Option(name, id))
  for (const [id, label] of backgroundOptions) engine.add(new Option(label + ' · paid', id))
  view.onchange = () => change({ view: view.value })
  const selectedJob = () => ({
    item: active(),
    ratio: view.value || '1:1',
    variant: 0,
  })
  async function preview() {
    const current = ++version
    const item = active()
    if (!item) {
      button('visual').replaceChildren()
      return
    }
    const info = kit()
    const valid = !item.claim || claimsFor(info).includes(item.claim)
    const visual = button('visual')
    button('preview-source').textContent = !item.image ? 'First design' :
      'First design · ' + (examplePhoto(item.image) ? 'Example photo' : 'Original photo')
    button('author').textContent = (info.brand || 'Brand') + ' · Sponsored preview'
    button('caption').textContent = item.name
    if (!valid) return (visual.textContent = 'Review this claim in your brand kit.')
    if (!item.image) return (visual.textContent = 'Choose a product photo to preview this ad.')
    try {
      const canvas = await renderCreative(selectedJob(), info, state.layout, signal)
      if (!signal.aborted && current === version) visual.replaceChildren(canvas)
    } catch (error) {
      if (!signal.aborted && current === version) visual.textContent = error.message
    }
  }
  function summary() {
    const info = kit()
    const approved = claimsFor(info)
    const item = active()
    const select = [new Option('No claim', ''), ...approved.map((c) => new Option(c, c))]
    if (item?.claim && !approved.includes(item.claim))
      select.push(new Option('Removed · choose again', item.claim))
    claim.replaceChildren(...select)
    claim.value = item?.claim || ''
    const paid = !['local', 'photo'].includes(state.engine)
    button('brief').hidden = state.engine === 'photo'
    button('cost').textContent = paid
      ? 'One paid image per ad using your own key. Review each prompt before sending. Photos stay here. Stopping a batch may leave submitted requests running.'
      : state.engine === 'local'
        ? 'One local image per ad. Stopping the batch may leave the current background rendering.'
        : 'Layouts use the selected photos. No model or account needed.'
    const setup = setupNeeded(state.engine, runner)
    caption(button('make'), setup ? 'Set up image model' : 'Create batch')
    try {
      const jobs = adJobs(state, approved)
      button('total').textContent = jobs.length + ' of 12 ads'
      button('make').disabled = false
    } catch (error) {
      button('total').textContent = error.message
      button('make').disabled = true
    }
    button('ask').disabled = !item?.name.trim()
    preview()
  }
  window.addEventListener('enginechange', summary, { signal })
  let displayed, currentClaims
  function showResults() {
    const approvedText = kit().claims
    if (displayed === state.results && currentClaims === approvedText) return
    displayed = state.results
    currentClaims = approvedText
    release()
    gallery.replaceChildren()
    button('batch-zip').hidden = true
    if (!state.results.length) return
    const approved = claimsFor(kit())
    const groups = new Map()
    for (const result of state.results) {
      if (result.claim && !approved.includes(result.claim)) {
        gallery.textContent = 'The last batch uses a removed claim. Review your products and create a fresh batch.'
        return
      }
      if (!groups.has(result.id)) groups.set(result.id, [])
      groups.get(result.id).push(result)
    }
    const heading = document.createElement('h2')
    heading.textContent = 'Last batch'
    gallery.append(heading)
    for (const results of groups.values()) {
      const title = document.createElement('h3')
      title.textContent = results[0].product + (results[0].example ? ' · Example photo' : '')
      const row = document.createElement('div')
      row.className = 'adCards'
      for (const { file, blob, ratio } of results) {
        const card = document.createElement('div')
        const img = new Image()
        urls.push(img.src = URL.createObjectURL(blob))
        img.alt = title.textContent + ' · ' + placements[ratio]
        const download = document.createElement('button')
        download.textContent = 'PNG · ' + ratio
        download.onclick = () => save(blob, file)
        card.append(img, download)
        row.append(card)
      }
      gallery.append(title, row)
    }
    button('batch-zip').hidden = false
  }
  // WebKit drops a click when the pressed button's text is replaced, even with
  // the same words, which is what leaving a field would otherwise do.
  function caption(element, text) {
    if (element.textContent !== text) element.textContent = text
  }
  function draw() {
    const item = active()
    $('.adWorkspace').hidden = !item
    const shelf = button('shelf')
    const previous = new Map([...shelf.children].map((button) => [button.dataset.key, button]))
    for (const product of state.products) {
      const tile = previous.get(product.id) || document.createElement('button')
      tile.dataset.key = product.id
      previous.delete(product.id)
      tile.setAttribute('aria-pressed', String(item === product))
      const label = (product.enabled ? '✓ ' : '') + (product.name || 'Name this product')
      if (tile.textContent !== label || (tile.querySelector('img')?.getAttribute('src') || '') !== (product.image || '')) {
        tile.textContent = label
        if (product.image) {
          const image = new Image()
          image.src = product.image
          image.alt = ''
          tile.prepend(image)
        }
      }
      tile.onclick = () => change({ selected: product.id })
      if (!tile.parentElement) shelf.append(tile)
    }
    for (const stale of previous.values()) stale.remove()
    if (item) {
      for (const field of controls) {
        const value = item[field.dataset.prop]
        if (field.type === 'checkbox') field.checked = value
        else field.value = value
      }
      $('.adSources').hidden = !item.photos.length
      button('source').replaceChildren(...item.photos.map((url) => new Option(url, url)))
      button('source').value = item.photoUrl || item.photos[0] || ''
    }
    for (const field of settings) field.value = state[field.dataset.setting]
    for (const check of options) check.checked = state.ratios.includes(check.value)
    view.replaceChildren(...state.ratios.map((ratio) => new Option(placements[ratio], ratio)))
    view.value = state.view || state.ratios[0] || ''
    view.hidden = !state.ratios.length
    button('answer').textContent = item?.answer ? 'Last feedback\n' + item.answer : ''
    summary()
    showResults()
  }
  const change = (patch) => {
    state = { ...state, ...patch }
    draw()
    changed()
  }
  const update = (patch, item = active()) => {
    if (signal.aborted || !item || !state.products.some((entry) => entry.id === item.id)) return
    const products = state.products.map((entry) => entry.id === item.id ? { ...entry, ...patch } : entry)
    change({ products })
  }
  const add = (items) => {
    if (state.products.length + items.length > maxProducts)
      return say('Up to 100 products fit here. Remove some products and try again.')
    const products = items.map(product)
    change({ products: [...state.products, ...products], selected: products[0].id })
    say('Added ' + products.length + '. Check names, photos and claims before making ads.')
  }
  for (const field of controls)
    field.onchange = () => {
      const key = field.dataset.prop
      update({ [key]: field.type === 'checkbox' ? field.checked : key === 'count' ? +field.value : field.value })
    }
  for (const field of settings)
    field.onchange = () => change({ [field.dataset.setting]: field.value })
  button('source').onchange = () => update({ photoUrl: button('source').value })
  button('remove').onclick = () => {
    const products = state.products.filter((item) => item !== active())
    change({ products, selected: products[0]?.id })
  }
  button('current').onclick = () => add([{ image: kit().image, name: kit().example ? 'Example teapot' : '' }])
  button('new').onclick = () => upload((image) => !signal.aborted && add([{ image }]))
  function changePhoto(choose) {
    const current = active()
    choose((image) => update({ image }, current))
  }
  button('change').onclick = () => changePhoto(upload)
  button('files').onclick = () => changePhoto(assets)
  button('shop').onclick = () => button('csv').click()
  button('csv').onchange = async (event) => {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file) return
    try {
      if (file.size > 2_000_000) throw Error('Use a Shopify export up to 2 MB.')
      const items = shopifyCSV(await file.text())
      if (!signal.aborted) add(items.map((item) => ({ ...item, enabled: false })))
    } catch (error) {
      say(error.message)
    }
  }
  async function task(run) {
    if (working || signal.aborted) return
    working = new AbortController()
    const busyItems = root.closest('.kitDesk').querySelectorAll('.kitForm, .kitResults, .kitHead, .kitHistory')
    for (const item of busyItems) item.inert = true
    button('save-campaign').disabled = button('batch-zip').disabled = true
    const stop = AbortSignal.any([working.signal, signal])
    root.querySelector('fieldset').disabled = true
    button('stop').hidden = false
    button('batch-message').textContent = ''
    button('stop').scrollIntoView({ block: 'nearest' })
    try {
      await run(stop)
    } catch (error) {
      if (!signal.aborted) say(stop.aborted ? 'Stopped. Your last batch is unchanged.' : error.message)
    } finally {
      working = null
      for (const item of busyItems) item.inert = false
      button('stop').hidden = true
      root.querySelector('fieldset').disabled = false
      button('save-campaign').disabled = button('batch-zip').disabled = false
    }
  }
  button('stop').onclick = () => working?.abort()
  button('fetch').onclick = () => task(async (abort) => {
    say('Loading the selected store photo…')
    const photo = await readResource(button('source').value, true, abort)
      .then(logoPng)
      .catch(() => { throw Error('Could not load that store photo. Upload a PNG, JPEG or WebP instead.') })
    abort.throwIfAborted()
    update({ image: photo })
    say(active().enabled ? 'Photo added to the selected product.' : 'Photo added. Select this product to include it in the batch.')
  })
  button('ask').onclick = () => task(async (abort) => {
    const item = active()
    if (!writerReady && !(await writerApproval(button('writing-consent'), abort))) return
    abort.throwIfAborted()
    const answer = await agentFeedback({ kit: kit(), item, question: state.question || 'How can this ad be clearer?', runner, signal: abort, progress: say })
    abort.throwIfAborted()
    writerReady = true
    update({ answer }, item)
    say('Feedback ready. Check the wording before adding it to your headline.')
  })
  button('make').onclick = () => {
    const setup = setupNeeded(state.engine, runner)
    if (setup) return runner.pair(setup)
    task(async (abort) => {
      const before = state
      const results = await makeBatch({ state, kit: kit(), runner, signal: abort, progress: say })
      abort.throwIfAborted()
      if (before !== state) throw Error('The project changed. Review it before making a fresh batch.')
      change({ results })
      button('stop').hidden = true
      say('Saving the finished ads…')
      const stored = await persist()
      say(results.length + ' ads ready.' + (stored ? ' Saved in this browser.' : ' Download them before leaving.'))
      gallery.scrollIntoView({ block: 'start' })
    })
  }
  button('save-campaign').onclick = async () => {
    say(await persist() ? 'Project saved.' : 'Could not save. Free space and try again.')
  }
  button('batch-zip').onclick = () => task(async (abort) => {
    say('Packing ads…')
    const blob = await batchZip(state.results, abort)
    abort.throwIfAborted()
    save(blob, 'ads.zip')
    say('ZIP ready.')
  })
  draw()
  return {
    read: () => state,
    restore(next) {
      working?.abort()
      state = next
      draw()
    },
    refresh() {
      summary()
      showResults()
    },
  }
}
