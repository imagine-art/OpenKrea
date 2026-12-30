import { pictureCrop, qualities } from './lookbook-model.js'
import { canWrite, pdfWriter, textWidth } from './pdf-writer.js'
import { loadImage, surface } from './references.js'

const family = 'Helvetica, Arial, "Nimbus Sans", "Inter Variable", sans-serif'
const font = (size, bold) => (bold ? '700 ' : '400 ') + size + 'px ' + family
let ruler

// Helvetica has only Western European letters. Measure other text as the browser draws it.
export function measure(text, size, bold = false) {
  if (canWrite(text)) return textWidth(text, size, bold)
  ruler ??= surface(1, 1).getContext('2d')
  ruler.font = font(100, bold)
  return (ruler.measureText(text).width * size) / 100
}

export async function openPicture({ file, src }) {
  const url = file ? URL.createObjectURL(file) : src
  try {
    return await loadImage(url)
  } finally {
    if (file) URL.revokeObjectURL(url)
  }
}

// Draw one planned page for the preview. `stale` stops work that is out of date.
export async function drawPage(canvas, page, pictures, stale) {
  const scale = canvas.width / page.width
  const copy = surface(canvas.width, canvas.height)
  const ctx = copy.getContext('2d')
  ctx.fillStyle = page.background
  ctx.fillRect(0, 0, copy.width, copy.height)
  ctx.imageSmoothingQuality = 'high'
  for (const item of page.items) {
    if (item.text) {
      ctx.font = font(item.size * scale, item.bold)
      ctx.fillStyle = item.color
      ctx.fillText(item.text, item.x * scale, item.baseline * scale)
      continue
    }
    const image = await openPicture(pictures[item.picture])
    if (stale()) return false
    const { source } = pictureCrop(image, item, 72)
    ctx.drawImage(image, source.x, source.y, source.width, source.height,
      item.x * scale, item.y * scale, item.width * scale, item.height * scale)
  }
  canvas.getContext('2d').drawImage(copy, 0, 0)
  return true
}

async function jpeg(picture, item, background, dpi) {
  const image = await openPicture(picture)
  const { source, width, height } = pictureCrop(image, item, dpi)
  const canvas = surface(width, height)
  const ctx = canvas.getContext('2d')
  // JPEG has no transparency. Let the page color show through instead.
  ctx.fillStyle = background
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, width, height)
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.88))
  if (!blob) throw Error('A picture is too large for the browser. Choose a lower picture quality.')
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width, height }
}

// Draw a line that Helvetica cannot show as a small picture on the page color.
function linePicture(line, background) {
  const scale = 4
  const width = Math.ceil(measure(line.text, line.size, line.bold)) + 4, height = Math.ceil(line.size * 1.6)
  const canvas = surface(width * scale, height * scale)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = background
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = font(line.size * scale, line.bold)
  ctx.fillStyle = line.color
  const above = line.size * 1.15
  ctx.fillText(line.text, 2 * scale, above * scale)
  const { data } = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const rgb = new Uint8Array((data.length / 4) * 3)
  for (let from = 0, to = 0; from < data.length; from += 4) {
    rgb[to++] = data[from]
    rgb[to++] = data[from + 1]
    rgb[to++] = data[from + 2]
  }
  return { rgb, pixels: [canvas.width, canvas.height], box: { x: line.x - 2, y: line.baseline - above, width, height } }
}

export async function makePdf(pages, pictures, { title, quality, signal, progress }) {
  const pdf = pdfWriter({ title })
  const dpi = qualities[quality][1]
  const total = pages.reduce((sum, { items }) => sum + items.filter((item) => !item.text).length, 0)
  let done = 0
  for (const page of pages) {
    const items = []
    for (const item of page.items) {
      signal.throwIfAborted()
      if (!item.text) {
        progress(done++ / total)
        const { bytes, width, height } = await jpeg(pictures[item.picture], item, page.background, dpi)
        items.push({ ...item, image: pdf.jpeg(bytes, width, height) })
      } else if (canWrite(item.text)) items.push(item)
      else {
        const { rgb, pixels, box } = linePicture(item, page.background)
        items.push({ ...box, image: pdf.pixels(rgb, ...pixels) })
      }
    }
    pdf.page({ ...page, items })
  }
  signal.throwIfAborted()
  return new Blob(pdf.finish(), { type: 'application/pdf' })
}
