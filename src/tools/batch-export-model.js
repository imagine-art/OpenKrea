// Settings, geometry and names for a batch export. This file runs without a DOM.
export const frames = {
  square: ['Square post · 1080 × 1080', 1080, 1080],
  portrait: ['Portrait post · 1080 × 1350', 1080, 1350],
  story: ['Story · 1080 × 1920', 1080, 1920],
  wide: ['Wide · 1920 × 1080', 1920, 1080],
}
export const formats = {
  jpeg: ['JPEG', 'jpg'],
  webp: ['WebP', 'webp'],
  png: ['PNG', 'png'],
}
export const positions = {
  'bottom-right': 'Bottom right',
  'bottom-left': 'Bottom left',
  'top-right': 'Top right',
  'top-left': 'Top left',
  center: 'Center',
  tile: 'Repeat across the picture',
}
export const defaults = {
  size: 'edge',
  edge: 2048,
  width: 1200,
  height: 800,
  fit: 'crop',
  background: '#ffffff',
  format: 'jpeg',
  quality: 85,
  limit: 0,
  mark: 'none',
  text: '',
  color: '#ffffff',
  position: 'bottom-right',
  scale: 20,
  opacity: 60,
  name: '{name}',
}
const choices = {
  size: ['original', 'edge', 'custom', ...Object.keys(frames)],
  fit: ['crop', 'contain'],
  format: Object.keys(formats),
  mark: ['none', 'text', 'logo'],
  position: Object.keys(positions),
}
const numbers = {
  edge: ['longest edge', 16, 8192],
  width: ['width', 16, 8192],
  height: ['height', 16, 8192],
  quality: ['quality', 30, 100],
  limit: ['file size limit', 0, 50000],
  scale: ['watermark size', 5, 100],
  opacity: ['watermark opacity', 5, 100],
}

function problem(name, value) {
  if (choices[name]) return choices[name].includes(value) ? '' : 'Choose a listed option for ' + name + '.'
  if (numbers[name]) {
    const [label, min, max] = numbers[name]
    if (Number.isInteger(value) && value >= min && value <= max) return ''
    return 'Enter a whole number from ' + min + ' to ' + max + ' for the ' + label + '.'
  }
  if (['background', 'color'].includes(name)) return /^#[\da-f]{6}$/i.test(value) ? '' : 'Choose a color.'
  if (name === 'text') return typeof value === 'string' && value.length <= 80 ? '' : 'Use up to 80 characters of text.'
  return typeof value === 'string' && value.trim() && value.length <= 120 ? '' : 'Enter a file name.'
}

// Settings saved by another version may have values that no longer exist.
export const restoreSettings = (saved) =>
  Object.fromEntries(
    Object.entries(defaults).map(([name, value]) =>
      [name, saved && Object.hasOwn(saved, name) && !problem(name, saved[name]) ? saved[name] : value]),
  )

export function checkSettings(settings) {
  for (const name of Object.keys(defaults)) {
    // A hidden field cannot be corrected, so it cannot be the reason to stop.
    if (name === 'edge' && settings.size !== 'edge') continue
    if (['width', 'height'].includes(name) && settings.size !== 'custom') continue
    if (name === 'limit' && settings.format === 'png') continue
    const message = problem(name, settings[name])
    if (message) throw Error(message)
  }
  if (settings.mark === 'text' && !settings.text.trim()) throw Error('Enter the watermark text.')
  if (settings.format !== 'png' && settings.limit && settings.limit < 10) throw Error('Enter a file size limit of at least 10 KB, or 0 for no limit.')
}

// The size of the result and where the source is drawn on it. A longest edge only
// makes pictures smaller. An exact frame has the same size for every picture.
export function layout(source, settings) {
  const { size } = settings
  if (size === 'original' || size === 'edge') {
    const scale = size === 'edge' ? Math.min(1, settings.edge / Math.max(source.width, source.height)) : 1
    const width = Math.max(1, Math.round(source.width * scale))
    const height = Math.max(1, Math.round(source.height * scale))
    return { width, height, x: 0, y: 0, drawWidth: width, drawHeight: height }
  }
  const [width, height] = size === 'custom' ? [settings.width, settings.height] : frames[size].slice(1)
  const ratios = [width / source.width, height / source.height]
  const scale = settings.fit === 'crop' ? Math.max(...ratios) : Math.min(...ratios)
  const drawWidth = source.width * scale
  const drawHeight = source.height * scale
  return { width, height, drawWidth, drawHeight, x: (width - drawWidth) / 2, y: (height - drawHeight) / 2 }
}

// Where to draw a watermark, as top left corners.
export function markPlaces(frame, mark, position) {
  const margin = Math.round(Math.min(frame.width, frame.height) * 0.04)
  if (position === 'tile') {
    const places = []
    const stepX = mark.width * 1.6
    const stepY = Math.max(mark.height * 3, Math.min(frame.width, frame.height) / 6)
    for (let row = 0, y = margin; y < frame.height; row++, y += stepY)
      for (let x = row % 2 ? margin - stepX / 2 : margin; x < frame.width; x += stepX) places.push([x, y])
    return places
  }
  if (position === 'center') return [[(frame.width - mark.width) / 2, (frame.height - mark.height) / 2]]
  const [vertical, horizontal] = position.split('-')
  return [[
    horizontal === 'left' ? margin : frame.width - mark.width - margin,
    vertical === 'top' ? margin : frame.height - mark.height - margin,
  ]]
}

const baseName = (title) => title.replace(/\.(avif|gif|jpe?g|png|webp)$/i, '')
const dateName = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, '0')).join('-')

// One valid and different name for every picture, also when titles repeat.
export function outputNames(items, settings, date = new Date()) {
  const digits = Math.max(2, String(items.length).length)
  const used = new Set()
  const end = '.' + formats[settings.format][1]
  return items.map(({ title, width, height }, index) => {
    const values = {
      name: baseName(title), number: String(index + 1).padStart(digits, '0'), width, height, date: dateName(date),
    }
    const name = settings.name
      .replace(/\{(name|number|width|height|date)\}/g, (_, key) => values[key])
      // Windows refuses these characters and names that end in a dot or space.
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-')
      .slice(0, 150)
      .replace(/^[. ]+|[. ]+$/g, '') || 'picture'
    let unique = name
    for (let copy = 2; used.has(unique.toLowerCase()); copy++) unique = name + '-' + copy
    used.add(unique.toLowerCase())
    return unique + end
  })
}

// The best quality whose file fits. `encode` receives a quality from 1 to 100.
export async function fitQuality(encode, quality, bytes) {
  let best = await encode(quality)
  if (!bytes || best.size <= bytes) return best
  best = undefined
  let low = 10
  let high = quality - 1
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    const file = await encode(middle)
    if (file.size <= bytes) {
      best = file
      low = middle + 1
    } else high = middle - 1
  }
  if (!best) throw Error('Does not fit in ' + Math.round(bytes / 1000) + ' KB. Choose a smaller size or a higher limit.')
  return best
}
