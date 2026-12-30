import { zlibSync } from 'fflate'

// A small PDF writer for pages of pictures and text, without a DOM. Positions are
// in points from the top left corner. Text uses Helvetica, which every PDF reader
// has, so no font is embedded and the text can be selected and searched.

const special = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ'
function code(character) {
  const at = character.charCodeAt(0)
  if (character.length > 1) return undefined
  if ((at >= 32 && at < 127) || (at >= 160 && at < 256)) return at
  const index = special.indexOf(character)
  return at >= 256 && index >= 0 ? 128 + index : undefined
}
export const canWrite = (text) => [...text].every((character) => code(character) !== undefined)

// Advance widths of Helvetica and Helvetica Bold for characters 32 to 126.
const digits = Array(10).fill(556)
const regular = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...digits, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
]
const bold = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, ...digits, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
]
const others = {
  '\u00a0': [278, 278], '¡': [333, 333], '©': [737, 737], '®': [737, 737], '°': [400, 400], '·': [278, 278], '•': [350, 350],
  '–': [556, 556], '—': [1000, 1000], '…': [1000, 1000], '‘': [222, 278], '’': [222, 278], '‚': [222, 278],
  '“': [333, 500], '”': [333, 500], '„': [333, 500], '™': [1000, 1000], 'Æ': [1000, 1000], 'æ': [889, 889],
  'Ø': [778, 778], 'ø': [611, 611], 'ß': [611, 611], 'Œ': [1000, 1000], 'œ': [944, 944], '¿': [611, 611],
  'Ð': [722, 722], 'Þ': [667, 667], 'þ': [556, 611], '×': [584, 584], '÷': [584, 584], '±': [584, 584], '«': [556, 556],
  '¦': [260, 280], '¨': [333, 333], 'ª': [370, 370], '¬': [584, 584], '¯': [333, 333], '²': [333, 333], '³': [333, 333],
  '´': [333, 333], '¶': [537, 556], '¸': [333, 333], '¹': [333, 333], 'º': [365, 365], '¼': [834, 834], '½': [834, 834],
  '¾': [834, 834], 'ˆ': [333, 333], '˜': [333, 333], '‰': [1000, 1000], 'µ': [556, 611], 'ð': [556, 611],
  '»': [556, 556], '‹': [333, 333], '›': [333, 333], 'ı': [278, 278],
}
export function textWidth(text, size, strong = false) {
  let width = 0
  for (const character of text) {
    // An accent does not change the width of its letter, except on a narrow i.
    const base = /[ìíîï]/.test(character) ? 'ı' : character.normalize('NFD')[0]
    const at = base.charCodeAt(0) - 32
    width += others[base]?.[+strong] ?? (strong ? bold : regular)[at] ?? 556
  }
  return (width * size) / 1000
}

const encoder = new TextEncoder()
const number = (value) => String(Math.round(value * 1000) / 1000)
const color = (hex) => [1, 3, 5].map((at) => number(parseInt(hex.slice(at, at + 2), 16) / 255)).join(' ')
const hex = (bytes) => '<' + bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('') + '>'
// Document details may use any language.
const unicode = (text) => {
  const bytes = [0xfe, 0xff]
  for (let i = 0; i < text.length; i++) bytes.push(text.charCodeAt(i) >> 8, text.charCodeAt(i) & 255)
  return hex(bytes)
}

export function pdfWriter({ title, date = new Date() }) {
  const parts = [], offsets = [], pages = []
  let length = 0
  const add = (data) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data
    parts.push(bytes)
    length += bytes.length
  }
  // The first objects are the catalog, the page list, the details and two fonts.
  let last = 5
  const object = (id, body, stream) => {
    offsets[id] = length
    add(id + ' 0 obj\n')
    if (stream) {
      add('<< ' + body + ' /Length ' + stream.length + ' >>\nstream\n')
      add(stream)
      add('\nendstream')
    } else add('<< ' + body + ' >>')
    add('\nendobj\n')
    return id
  }
  const picture = (width, height, filter, bytes) =>
    object(++last, `/Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /${filter}`, bytes)
  add('%PDF-1.4\n')
  // Bytes above 127 tell file tools that this is not a text file.
  add(new Uint8Array([37, 226, 227, 207, 211, 10]))
  return {
    jpeg: (bytes, width, height) => picture(width, height, 'DCTDecode', bytes),
    pixels: (rgb, width, height) => picture(width, height, 'FlateDecode', zlibSync(rgb)),
    page({ width, height, background, items }) {
      const lines = [color(background) + ' rg', `0 0 ${number(width)} ${number(height)} re f`]
      const used = new Set()
      for (const item of items) {
        if (item.image) {
          used.add(item.image)
          lines.push(`q ${number(item.width)} 0 0 ${number(item.height)} ${number(item.x)} ${number(height - item.y - item.height)} cm /I${item.image} Do Q`)
        } else lines.push(`BT ${color(item.color)} rg /F${item.bold ? 2 : 1} ${number(item.size)} Tf ${number(item.x)} ${number(height - item.baseline)} Td ${hex([...item.text].map(code))} Tj ET`)
      }
      const content = object(++last, '/Filter /FlateDecode', zlibSync(encoder.encode(lines.join('\n'))))
      const images = [...used].map((id) => `/I${id} ${id} 0 R`).join(' ')
      pages.push(object(++last, `/Type /Page /Parent 2 0 R /MediaBox [0 0 ${number(width)} ${number(height)}] /Contents ${content} 0 R ` +
        `/Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << ${images} >> >>`))
    },
    finish() {
      object(1, '/Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >>')
      object(2, `/Type /Pages /Count ${pages.length} /Kids [${pages.map((id) => id + ' 0 R').join(' ')}]`)
      const stamp = date.toISOString().replace(/\D/g, '').slice(0, 14)
      object(3, `/Title ${unicode(title)} /Producer (OpenKrea) /CreationDate (D:${stamp}Z)`)
      object(4, '/Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding')
      object(5, '/Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding')
      const table = length
      add(`xref\n0 ${last + 1}\n0000000000 65535 f \n`)
      for (let id = 1; id <= last; id++) add(String(offsets[id]).padStart(10, '0') + ' 00000 n \n')
      add(`trailer\n<< /Size ${last + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${table}\n%%EOF\n`)
      return parts
    },
  }
}
