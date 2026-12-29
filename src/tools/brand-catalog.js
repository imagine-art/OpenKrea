// D3 parses quoted fields and multiline records without evaluating column names.
// Shopify exports may use either the original or the current column headings.
// https://help.shopify.com/en/manual/products/import-export/using-csv
import { parseRows } from '../local/vendor/ads/csv.js'
import { siteURL } from './brand-source.js'

export const placements = {
  '1:1': 'Square post',
  '4:5': 'Portrait feed',
  '9:16': 'Story',
}
export const maxAds = 12
export const maxProducts = 100
export const claimsFor = (kit) =>
  [...new Set((kit.claims || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean))]

export function shopifyCSV(text) {
  const products = new Map()
  let columns
  parseRows(text.replace(/^\uFEFF/, ''), (row, i) => {
    if (!i) {
      columns = row.map((item) => item.toLowerCase().trim())
      if (!columns.includes('title') || !columns.some((k) => ['url handle', 'handle'].includes(k)))
        throw Error('Choose a Shopify product export with a Title and a URL handle column.')
      return
    }
    const cell = (...keys) => row[columns.findIndex((key) => keys.includes(key))]?.trim() || ''
    const handle = cell('url handle', 'handle')
    if (!handle) return
    if (!products.has(handle)) {
      if (products.size >= maxProducts) throw Error('Use a smaller export with up to 100 products.')
      products.set(handle, { handle, name: '', sku: '', photos: [] })
    }
    const item = products.get(handle)
    item.name ||= cell('title')
    item.sku ||= cell('sku', 'variant sku')
    const image = cell('product image url', 'image src') || cell('variant image url', 'variant image')
    if (!image || image.length > 2048 || item.photos.length >= 10) return
    try {
      const url = siteURL(image)
      if (!item.photos.includes(url)) item.photos.push(url)
    } catch {
      // Keep the product editable, but never offer an unsafe photo address.
    }
  })
  const items = [...products.values()].filter((item) => item.name)
  if (!items.length) throw Error('No named products found. Choose a Shopify product CSV.')
  return items
}

export function product(fields) {
  return {
    id: crypto.randomUUID(),
    name: '',
    headline: '',
    sku: '',
    image: '',
    photos: [],
    claim: '',
    count: 1,
    enabled: true,
    ...fields,
  }
}

// Adapted from Fuobe's NewAds selection and per-product counts, bad7364c (MIT).
// An ad is one variation in one placement. Reject oversize runs before doing any work.
export function adJobs({ products, ratios }, approved) {
  const selected = products.filter((p) => p.enabled)
  if (!selected.length) throw Error('Add or select at least one product.')
  if (!ratios.length || ratios.some((ratio) => !Object.hasOwn(placements, ratio)))
    throw Error('Choose where you want to show the ads.')
  const jobs = []
  for (const item of selected) {
    if (!item.name.trim()) throw Error('Give each selected product a name.')
    if (!item.image) throw Error('Add a photo for ' + item.name + ' or deselect it.')
    if (item.claim && !approved.includes(item.claim))
      throw Error('Review the claim for ' + item.name + '. It is no longer approved.')
    if (!Number.isInteger(item.count) || item.count < 1 || item.count > 4)
      throw Error('Choose one to four designs per product.')
    for (let variant = 0; variant < item.count; variant++) {
      for (const ratio of ratios) jobs.push({ item, ratio, variant })
    }
  }
  if (jobs.length > maxAds) throw Error('Choose fewer designs, placements or products. Limit 12 ads.')
  return jobs
}
