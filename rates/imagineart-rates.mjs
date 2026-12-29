// Shared by the local price guard, public catalogue and snapshot updater.
// https://platform.imagine.art/docs — List models, Get prices
const api = 'https://api.imagine.art/v1/'
const measured = { draft_length: 'draft_id' }
const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 12 })
export const usd = amount => money.format(amount)
const rounded = value => Number(value.toFixed(12))

function check(ok, reason) {
  if (!ok) throw new Error(reason)
}
function amount(n, field) {
  check(Number.isFinite(n) && n >= 0, 'Cannot determine ' + field + '. Check the model settings.')
  return n
}

function category(model) {
  const names = new Set(model.inputs.map(input => input.name))
  if (model.type === 'image') {
    if (names.has('scale')) return 'enhance'
    return names.has('image_urls') || names.has('image_url') ? 'edit' : 'image'
  }
  if (names.has('audio_url') && names.has('image_url')) return 'avatar'
  if (names.has('video_url') && !names.has('prompt')) return 'upscale'
  return 'video'
}

export function quote(catalog, model, inputs = {}, measures = {}) {
  const cost = catalog.costs[model.type + '/generate']?.[model.id]
  check(cost, 'No published rate for ' + model.name + '. Refresh the model list.')
  const factors = cost.factors ?? {}
  const used = new Set()
  function value(key) {
    if (key === 'base') return amount(cost.base, 'base credits')
    check(Object.hasOwn(factors, key), 'Unknown price factor ' + key)
    used.add(key)
    const factor = factors[key]
    const name = measured[key] ?? key
    const field = model.inputs.find(item => item.name === name)
    check(field, 'No model input for ' + key)
    const raw = inputs[name]
    if (field.measure) {
      check(/^(audio|video|draft)_duration_seconds$/.test(field.measure.kind), 'Unknown measurement for ' + name)
      if (!field.required && !raw?.length && !measures[name]) return amount(factor.default, name)
      const seconds = measures[name]
      check(Number.isFinite(seconds) && seconds > 0, 'Add the length in seconds for ' + name.replaceAll('_', ' ') + '.')
      return seconds
    }
    const selected = raw ?? factor.default
    if (factor.values) {
      check(Object.hasOwn(factor.values, selected), 'Choose a listed ' + key + '.')
      return amount(factor.values[selected], key)
    }
    check(typeof selected === 'number' || /^\d+(\.\d+)?$/.test(selected), 'Enter ' + key + '.')
    const n = amount(Number(selected), key)
    check((field.min == null || n >= field.min) && (field.max == null || n <= field.max) &&
      (field.kind !== 'int' || Number.isInteger(n)), 'Choose a valid ' + key + '.')
    return n
  }
  // Only accept the documented products and parenthesized sums. Never
  // evaluate executable code received over the network.
  const formula = cost.formula ?? 'base'
  check(/^base(?:\s*\*\s*(?:\w+|\(\w+(?:\s*\+\s*\w+)+\)))*$/.test(formula),
    'Unrecognized price formula for ' + model.name)
  const total = formula.split(/\s*\*\s*/).reduce((product, term) => {
    const sum = term.replace(/[()]/g, '').split(/\s*\+\s*/).reduce((n, key) => n + value(key), 0)
    return product * sum
  }, 1)
  check(used.size === Object.keys(factors).length, 'Incomplete price formula for ' + model.name)
  const credits = rounded(amount(total, 'credits'))
  check(Number.isFinite(catalog.usdPerCredit) && catalog.usdPerCredit > 0, 'Dollars per credit unavailable.')
  return { credits, usd: rounded(credits * catalog.usdPerCredit) }
}

export async function fetchCatalog(fetchFn = fetch) {
  // One limit for the whole refresh, so a page without a connection soon shows its saved prices.
  const signal = AbortSignal.timeout(8000)
  async function get(resource) {
    const response = await fetchFn(api + resource, {
      credentials: 'omit', redirect: 'error', signal,
    })
    check(response.ok, 'Cannot load ' + resource + ' (HTTP ' + response.status + ')')
    const result = await response.json()
    check(result.status === 'success' && result.data, 'Unexpected reply from ' + resource)
    return result
  }
  const seen = new Set(), models = [], cursors = new Set()
  let cursor
  do {
    const query = cursor ? '?cursor=' + encodeURIComponent(cursor) : ''
    const { data, pagination } = await get('models' + query)
    check(Array.isArray(data) && data.length && pagination && 'next_cursor' in pagination,
      'Unexpected model page. Check the public API format.')
    for (const model of data) {
      check(typeof model.id === 'string' && model.id && !seen.has(model.id) &&
        ['image', 'video'].includes(model.type) && Array.isArray(model.inputs) && model.name && model.maker,
        'Invalid or duplicate model ' + model.id)
      seen.add(model.id)
      models.push({ ...model, kind: category(model) })
    }
    cursor = pagination.next_cursor
    check((!pagination.has_more || cursor) && (!cursor || typeof cursor === 'string' && !cursors.has(cursor)),
      'Missing or repeated model cursor.')
    cursors.add(cursor)
  } while (cursor)
  const [{ data: costs }, rate] = await Promise.all([get('cost'), get('cost/rate')])
  const usdPerCredit = rate.data.usd_per_credit
  check(Number.isFinite(usdPerCredit) && usdPerCredit > 0, 'Invalid dollars per credit.')
  return { models, costs, usdPerCredit, date: new Date().toISOString().slice(0, 10) }
}

// Express linear video formulas per billed second, never by dividing an
// arbitrary sample clip by its length. Nonlinear schedules need explicit tiers.
function official(catalog, model) {
  const cost = catalog.costs[model.type + '/generate']?.[model.id]
  if (!cost && model.deprecated_at) return []
  check(cost, 'Missing cost for ' + model.id)
  const factors = cost.factors ?? {}
  const field = name => model.inputs.find(input => input.name === name)
  const timed = ['duration', 'draft_length', 'audio_url', 'video_url'].find(key => Object.hasOwn(factors, key))
  const unit = model.type === 'video' ? (timed ? 'second' : 'video') : model.kind === 'edit' ? 'edit' : 'image'
  const bySecond = factors.duration?.values
  check(!bySecond || Object.entries(bySecond).every(([n, price]) => Number(n) === price),
    'Nonlinear duration schedule for ' + model.id)
  const seconds = timed === 'duration' ? Number(factors.duration.default) : 1
  check(seconds > 0, 'Missing default length for ' + model.id)
  const input = timed === 'duration' ? { duration: factors.duration.default } : {}
  const measures = timed && timed !== 'duration' ? { [measured[timed] ?? timed]: seconds } : {}
  const resolutions = field('resolution')?.values ?? ['']
  const scales = field('scale')?.values ?? ['']
  check(resolutions.length && scales.length, 'Empty price tiers for ' + model.id)
  return resolutions.flatMap(resolution => scales.map(scale => {
    const settings = { ...input, ...(resolution && { resolution }), ...(scale && { scale }) }
    const price = quote(catalog, model, settings, measures)
    const draft = catalog.models.some(m => m.inputs.some(i => i.kind === 'draft' &&
      i.from?.models?.includes(model.id) && i.from.input?.resolution === resolution))
    const mode = draft ? 'draft' : scale ? scale + '×' : factors.reference_video_urls ? 'Output + reference seconds'
      : timed === 'audio_url' ? 'Audio length' : timed === 'video_url' ? 'Input length'
      : timed === 'draft_length' ? 'Draft length' : ''
    return {
      provider: 'ImagineArt', unit, resolution, mode, usd: rounded(price.usd / seconds),
      source: api + 'cost', date: catalog.date,
    }
  }))
}

export function withRates(catalog, comparisons) {
  const models = catalog.models.map(model => {
    const prices = official(catalog, model)
    const others = comparisons.filter(row => row.model === model.id).sort((a,b) => a.usd - b.usd)
    // Scope a flat rate to the comparable settings only when the catalogue
    // explicitly offers those settings and the formula charges the same.
    for (const p of prices) {
      if (p.mode) continue
      const terms = others.filter(q => q.unit === p.unit && q.resolution.toLowerCase() === p.resolution.toLowerCase())
      if (terms.some(q => q.mode === 'silent') && model.inputs.some(i => i.name === 'generate_audio' && i.kind === 'bool')) p.mode = 'silent'
      if (terms.some(q => q.mode === '16:9, no video input') &&
        model.inputs.some(i => i.name === 'aspect_ratio' && i.values?.includes('16:9')) &&
        !model.inputs.some(i => i.name.includes('video_url'))) p.mode = '16:9, no video input'
    }
    return { ...model, unit: prices[0]?.unit ?? null, providers: [...prices, ...others] }
  })
  return { ...catalog, models }
}
