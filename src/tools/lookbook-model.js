// Page sizes and layout for PDF Lookbook. This file runs without a DOM. All
// measurements are in points, of which there are 72 in an inch.
export const maxPictures = 250
export const paper = {
  a4: ['A4', 595.28, 841.89],
  letter: ['US Letter', 612, 792],
  slides: ['Slides · 16:9', 540, 960],
  square: ['Square', 720, 720],
}
export const grids = { 1: [1, 1], 2: [1, 2], 3: [1, 3], 4: [2, 2], 6: [2, 3], 9: [3, 3], 12: [3, 4], 20: [4, 5] }
export const margins = { none: 0, small: 24, medium: 40, large: 64 }
export const qualities = { screen: ['Screen · small file', 110], standard: ['Standard', 200], print: ['Print · large file', 300] }

export function pageSize({ paper: name, direction }) {
  const [, short, long] = paper[name]
  return direction === 'landscape' ? { width: long, height: short } : { width: short, height: long }
}

export function textColor(background) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(background.slice(at, at + 2), 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  // Use the color with more contrast against the page.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#1a1a1a' : '#ffffff'
}

// Break text into lines that fit, inside a word only if it is too long on its own.
export function wrap(text, width, limit, measure) {
  const lines = []
  let line = ''
  for (const word of text.trim().split(/\s+/)) {
    const joined = line ? line + ' ' + word : word
    if (measure(joined) <= width) {
      line = joined
      continue
    }
    if (line) lines.push(line)
    line = ''
    for (const character of word) {
      if (line && measure(line + character) > width) {
        lines.push(line)
        line = ''
      }
      line += character
    }
  }
  if (line) lines.push(line)
  if (lines.length <= limit) return lines
  let last = lines[limit - 1]
  while (last && measure(last + '…') > width) last = [...last].slice(0, -1).join('')
  return [...lines.slice(0, limit - 1), last.trimEnd() + '…']
}

const within = (source, box, fit) => {
  if (fit === 'crop') return box
  const scale = Math.min(box.width / source.width, box.height / source.height)
  const width = source.width * scale, height = source.height * scale
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height }
}

// `pictures` have a width, height and caption. `measure(text, size, bold)` returns a
// text width. Every page lists pictures by index and lines of text to draw.
export function planPages(pictures, settings, measure) {
  const { width, height } = pageSize(settings)
  const margin = margins[settings.margin]
  const color = textColor(settings.background)
  const pages = []
  const page = (items) => pages.push({ width, height, background: settings.background, items })
  const line = (text, x, baseline, size, bold = false) => ({ text, x, baseline, size, bold, color })
  const title = settings.title.trim(), subtitle = settings.subtitle.trim()

  if (settings.cover && pictures.length) {
    const edge = Math.max(margin, 24)
    const inner = width - edge * 2
    const large = Math.min(width, height) / 15, small = large * 0.45
    const heading = title ? wrap(title, inner, 3, (text) => measure(text, large, true)) : []
    const below = subtitle ? wrap(subtitle, inner, 2, (text) => measure(text, small)) : []
    const block = heading.length * large * 1.15 + (below.length ? small * 0.6 + below.length * small * 1.35 : 0)
    const bottom = height - edge
    const top = bottom - block
    const items = [{ picture: 0, x: margin, y: margin, width: width - margin * 2, height: (block ? top - large * 0.6 : height - margin) - margin }]
    heading.forEach((text, i) => items.push(line(text, edge, top + large * (0.8 + i * 1.15), large, true)))
    const start = top + heading.length * large * 1.15 + small * 0.6
    below.forEach((text, i) => items.push(line(text, edge, start + small * (0.8 + i * 1.35), small)))
    page(items)
  }

  const grid = grids[settings.perPage]
  const [columns, rows] = width > height ? [...grid].reverse() : grid
  const count = columns * rows
  const gap = margin ? Math.max(10, margin * 0.4) : 0
  const footer = settings.numbers ? 24 : 0
  const area = { width: width - margin * 2, height: height - Math.max(margin, footer) - margin }
  const cell = { width: (area.width - gap * (columns - 1)) / columns, height: (area.height - gap * (rows - 1)) / rows }
  const size = count > 9 ? 7 : count > 4 ? 8 : 10
  const inset = margin ? 0 : 8
  for (let from = 0; from < pictures.length; from += count) {
    const items = []
    pictures.slice(from, from + count).forEach((picture, i) => {
      const x = margin + (i % columns) * (cell.width + gap)
      const y = margin + Math.floor(i / columns) * (cell.height + gap)
      const caption = settings.captions ? picture.caption.trim() : ''
      const lines = caption ? wrap(caption, cell.width - inset * 2, 2, (text) => measure(text, size)) : []
      // Keep the same room for every caption, so that the pictures line up.
      const room = settings.captions && pictures.some((item) => item.caption.trim()) ? size * 1.3 * 2 + 5 : 0
      const box = within(picture, { x, y, width: cell.width, height: cell.height - room }, settings.fit)
      items.push({ picture: from + i, ...box })
      const left = settings.fit === 'crop' ? x + inset : Math.max(x + inset, Math.min(box.x, x + cell.width - inset - Math.max(0, ...lines.map((text) => measure(text, size)))))
      lines.forEach((text, n) => items.push(line(text, left, box.y + box.height + 5 + size * (0.8 + n * 1.3), size)))
    })
    if (settings.numbers) {
      const text = String(pages.length + 1)
      items.push(line(text, (width - measure(text, 9)) / 2, height - Math.max(margin, footer) / 2 + 3, 9))
    }
    page(items)
  }
  return pages
}

// The pixels to store for a picture: enough for the chosen quality and never more
// than the source has. `source` is the centered part of the picture that is visible.
export function pictureCrop(picture, box, dpi) {
  const scale = Math.max(box.width / picture.width, box.height / picture.height)
  const width = Math.min(picture.width, box.width / scale), height = Math.min(picture.height, box.height / scale)
  const reduce = Math.min(1, ((box.width / 72) * dpi) / width)
  return {
    source: { x: (picture.width - width) / 2, y: (picture.height - height) / 2, width, height },
    width: Math.max(1, Math.round(width * reduce)),
    height: Math.max(1, Math.round(height * reduce)),
  }
}
