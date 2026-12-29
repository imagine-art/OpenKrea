import snapshot from '../../rates/rates.json'
import { priceCards, byValue, dollars, kindNames } from '../../rates/catalog.mjs'
import { fetchCatalog, withRates } from '../../rates/imagineart-rates.mjs'
import { estimateTotal } from './rate-calculator.js'
import './rates.css'

const textKey = value => value.toLowerCase().replace(/[^a-z0-9]/g, '')
const added = model => model.since?.slice(0, 10) || ''
const date = day => new Date(day).toLocaleDateString('en-US', {
  timeZone: 'UTC', month: 'short', day: 'numeric', year: 'numeric',
})
function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function source(title, url) {
  const link = element('a', title)
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  return link
}

function durationHint(model, seconds) {
  const limit = model.inputs.find(input => input.name === 'duration') ||
    model.inputs.find(input => input.required && input.measure)?.measure
  if (!limit) return
  if (limit.values) {
    const allowed = limit.values.map(Number)
    if (allowed.includes(seconds)) return
    if (allowed.every((n, i) => n === allowed[0] + i)) return allowed[0] + '–' + allowed.at(-1) + ' s'
    return allowed.join(' or ') + ' s'
  }
  if ((limit.min != null && seconds < limit.min) || (limit.max != null && seconds > limit.max)) {
    return (limit.min ?? 1) + '–' + (limit.max ?? '∞') + ' s'
  }
}

function modelCard(model, count, seconds, referenceSeconds, showDate) {
  const card = element('article')
  const title = element('div', '', 'ratesTitle')
  const info = element('div')
  info.append(element('h3', model.name))
  const since = added(model)
  info.append(element('span', [model.maker, showDate && since && 'Added ' + date(since)].filter(Boolean).join(' · ')))
  title.append(info)
  const link = element('a', 'Open model →')
  const kind = { enhance: 'upscale', upscale: 'video-upscale' }[model.kind] || model.kind
  link.href = '#imagineart?' + new URLSearchParams({ kind, model: model.id })
  title.append(link)
  card.append(title)
  for (const offer of model.offers) {
    const row = element('div', '', 'ratesOffer')
    const provider = element('div', '', 'ratesProvider')
    provider.append(source(offer.name, offer.url))
    if (offer.official) provider.append(element('span', 'Official', 'ratesOfficial'))
    if (offer.cheapest) provider.append(element('span', 'Cheapest', 'ratesCheapest'))
    const unit = element('div')
    unit.append(element('b', (offer.approximate ? '≈ ' : '') + dollars(offer.usd) + ' / ' + offer.unit),
      element('span', offer.condition))
    const amount = element('div', '', 'ratesTotal')
    const limit = offer.official && offer.unit === 'second' && seconds && durationHint(model, seconds)
    const extra = offer.mode === 'Output + reference seconds' ? referenceSeconds : 0
    const billed = seconds && extra != null ? seconds + extra : null
    const cost = estimateTotal({ ...model, unit: offer.unit }, offer.usd, count, billed)
    amount.append(element('b', limit || (cost == null ? '—' : dollars(cost))))
    amount.append(element('span', limit ? 'Allowed lengths' : 'Estimated total'))
    row.append(provider, unit, amount)
    card.append(row)
  }
  if (model.savings > 0) card.append(element('p',
    'Save up to ' + dollars(model.savings) + ' per ' + model.unit + ' at ' + model.savingAt + '.'))
  if (model.id === 'z-image-turbo') {
    const local = element('p', '', 'ratesLocal')
    const link = element('a', 'Choose Z-Image Turbo →')
    link.href = '#image?setup=manual'
    local.append('Free on your computer · 512–1024 px with ComfyUI. ', link)
    card.append(local)
  }
  return card
}

export function rates({ screen, params, signal }) {
  let catalog = snapshot
  let models = priceCards(snapshot)
  screen.innerHTML = `<section class="ratesDesk">
    <h1>Models and rates</h1>
    <p>Compare provider prices in US dollars and estimate what your project will cost.</p>
    <p class="ratesFreshness" role="status"></p>
    <div class="ratesCalculator">
      <label><span>How many outputs?</span><input name="count" type="number" value="10" min="1" max="1000000" required></label>
      <label><span>Seconds per clip</span><input name="seconds" type="number" value="8" min="1" max="86400" required></label>
      <button type="button" class="primary">Try 10 clips of 8 seconds</button>
      <label class="ratesReference">Extra reference video seconds per clip<input name="reference" type="number" value="0" min="0" max="86400" required></label>
      <div class="ratesSummary" role="status"></div>
    </div>
    <div class="ratesFilters">
      <label>Search<input type="search" name="q" placeholder="Model, maker or provider"></label>
      <label>Task<select name="kind"><option value="">All tasks</option></select></label>
      <label>Sort by<select name="sort">
        <option value="price">Lowest price</option>
        <option value="savings">Biggest savings</option>
        <option value="newest">Newest on ImagineArt</option>
      </select></label>
    </div>
    <p class="ratesSortNote"></p>
    <div class="ratesList"></div>
    <div class="ratesFoot">
      <h2>Free on your computer</h2>
      <p>Use your own hardware for <a href="#image?setup=manual">local images</a>,
        <a href="#video">Wan 2.1 VACE video</a> or <a href="#enhancer">2× image enlargement</a>.
        You may need to download a model first.</p>
      <h2>Sources</h2>
      <div class="ratesSources"></div>
      <p>ImagineArt makes OpenKrea. Its rates appear first. Providers set the final charge and may change prices or end discounts.
        <a href="https://platform.imagine.art/" target="_blank" rel="noopener noreferrer">Get your API key</a>.</p>
    </div>
  </section>`
  const view = screen.querySelector('.ratesDesk')
  const field = name => view.querySelector('[name="' + name + '"]')
  const [quantity, length, query, kind, order] = ['count', 'seconds', 'q', 'kind', 'sort'].map(field)
  const references = field('reference')
  const list = view.querySelector('.ratesList')
  for (const [key, name] of Object.entries(kindNames)) kind.add(new Option(name, key))
  const task = params.get('kind')
  if (Object.hasOwn(kindNames, task)) kind.value = task
  if (task === 'video-upscale') kind.value = 'upscale'
  query.value = params.get('q') || ''

  const freshness = view.querySelector('.ratesFreshness')
  function drawSources() {
    const block = view.querySelector('.ratesSources')
    block.replaceChildren()
    const line = element('p', 'Prices read from the providers’ public pages on ' + date(snapshot.date) + '. ')
    for (const [label, url] of [
      ['Provider comparison', 'https://platform.imagine.art/pricing'],
      ['Image prices', 'https://www.imagine.art/api/image'],
      ['Kling', 'https://www.imagine.art/api/models/kling'],
      ['Seedance', 'https://www.imagine.art/api/models/seedance'],
    ]) line.append(source(label, url), ' ')
    const official = element('p', 'ImagineArt rates read on ' + date(catalog.date) + '. ')
    for (const [label, endpoint] of [['Models', 'models'], ['Credit costs', 'cost'], ['US dollars per credit', 'cost/rate']]) {
      official.append(source(label, 'https://api.imagine.art/v1/' + endpoint), ' ')
    }
    block.append(line, official)
  }

  function render() {
    const search = textKey(query.value)
    const exact = catalog.models.find(model => model.id === query.value.trim())
    const filtered = models.filter(model => {
      if (kind.value && model.kind !== kind.value) return false
      if (exact) return exact.id === model.id || (exact.deprecated_at && exact.replaced_by === model.id)
      return [model.name, model.id, model.maker, ...model.offers.map(offer => offer.name)]
        .some(text => textKey(text).includes(search))
    })
    const timed = filtered.some(model => model.offers.some(offer => offer.unit === 'second'))
    const usesReferences = filtered.some(model => model.offers.some(offer => offer.mode === 'Output + reference seconds'))
    length.closest('label').hidden = !timed
    references.closest('label').hidden = !usesReferences
    const count = quantity.validity.valid ? quantity.valueAsNumber : null
    const seconds = length.validity.valid ? length.valueAsNumber : null
    const extra = references.validity.valid ? references.valueAsNumber : null
    const summary = view.querySelector('.ratesSummary')
    if (!count || (timed && !seconds)) summary.textContent = 'Enter whole numbers from 1 to 1,000,000 outputs and 1 to 86,400 seconds.'
    else if (usesReferences && extra == null) summary.textContent = 'Enter 0 to 86,400 whole seconds of reference video per clip.'
    else if (exact?.deprecated_at) summary.textContent = exact.name + ' is retired. ' + (filtered.length ? 'Showing its replacement.' : 'Choose another model.')
    else if (!filtered.length) summary.textContent = 'No matching models. Clear the search or choose another task.'
    else summary.textContent = filtered.length + (filtered.length === 1 ? ' model' : ' models') + ' · ' +
      count + (count === 1 ? ' output' : ' outputs') + (timed ? ' · ' + (seconds * count).toLocaleString('en-US') + ' seconds for timed jobs' : '')
    view.querySelector('.ratesSortNote').textContent = {
      price: 'Starting rates are grouped by task and billing unit. Cheapest marks the lowest rate among providers with matching settings.',
      savings: 'Savings show the difference between the highest and lowest prices for the same model and settings.',
      newest: 'Dates show when ImagineArt added each model to its catalog. Models without a date follow the dated models.',
    }[order.value]
    list.replaceChildren()
    const grouped = new Map()
    for (const model of filtered) {
      const title = kindNames[model.kind] + ' · per ' + model.unit
      if (!grouped.has(title)) grouped.set(title, [])
      grouped.get(title).push(model)
    }
    for (const [title, cards] of grouped) {
      list.append(element('h2', title))
      cards.sort((a, b) => {
        if (order.value === 'newest') return added(b).localeCompare(added(a)) || byValue(a, b)
        if (order.value === 'savings') return b.savings - a.savings || byValue(a, b)
        return byValue(a, b)
      })
      for (const card of cards) list.append(modelCard(card, count, seconds, extra, order.value === 'newest'))
    }
    if (!filtered.length) {
      const clear = element('button', 'Clear filters')
      clear.onclick = () => {
        query.value = kind.value = ''
        render()
        query.focus()
      }
      list.append(clear)
    }
  }
  view.querySelector('.ratesCalculator button').onclick = () => {
    query.value = ''
    kind.value = 'video'
    quantity.value = '10'
    length.value = '8'
    references.value = '0'
    render()
  }
  view.oninput = render
  freshness.textContent = 'Saved prices from ' + date(snapshot.date) + '. '
  const update = element('button', 'Refresh ImagineArt rates')
  update.onclick = refresh
  freshness.append(update)
  drawSources()
  render()

  async function refresh() {
    freshness.textContent = 'Checking live ImagineArt rates…'
    let delay = 0
    try {
      const live = await fetchCatalog(async (url, init) => {
        const response = await fetch(url, {
          ...init, cache: 'no-store', signal: AbortSignal.any([signal, init.signal]),
        })
        if (response.status === 429) {
          const after = response.headers.get('Retry-After')
          const seconds = /^\d+$/.test(after) ? Number(after) : Math.ceil((Date.parse(after) - Date.now()) / 1000)
          delay = Math.max(1, seconds || 60)
        }
        return response
      })
      if (signal.aborted) return
      const others = snapshot.models.flatMap(model => model.providers.filter(rate => rate.provider !== 'ImagineArt'))
      const current = withRates(live, others)
      const cards = priceCards(current)
      if (!cards.length) throw Error('No public prices.')
      catalog = current
      models = cards
      freshness.textContent = 'Live ImagineArt rates · Other providers checked ' + date(snapshot.date) + '.'
      drawSources()
      render()
    } catch {
      if (signal.aborted) return
      freshness.textContent = 'Could not load live rates. Using saved prices from ' + date(snapshot.date) + '. '
      const retry = element('button', 'Try again')
      if (delay) {
        retry.disabled = true
        freshness.append('ImagineArt asks you to wait ' + delay + ' seconds. ')
        const timer = setTimeout(() => { retry.disabled = false }, delay * 1000)
        signal.addEventListener('abort', () => clearTimeout(timer), { once: true })
      }
      retry.onclick = () => {
        retry.disabled = true
        refresh()
      }
      freshness.append(retry)
    }
  }
}
