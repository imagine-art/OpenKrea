const maxCaptions = 200
const timePattern = /^(?:(\d{1,3}):)?(\d{1,2}):(\d{2})[,.](\d{3})$/

function parseTime(value) {
  const match = timePattern.exec(String(value).trim())
  if (!match) return NaN
  const hours = match[1] ? Number(match[1]) : 0
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  if (minutes > 59 || seconds > 59) return NaN
  return hours * 3600 + minutes * 60 + seconds + Number(match[4]) / 1000
}

export function formatCaptionTime(seconds) {
  let total = Math.max(0, Math.round(seconds * 1000))
  const hours = Math.floor(total / 3600000)
  total -= hours * 3600000
  const minutes = Math.floor(total / 60000)
  total -= minutes * 60000
  const whole = Math.floor(total / 1000)
  const ms = total - whole * 1000
  return (
    String(hours).padStart(2, '0') +
    ':' +
    String(minutes).padStart(2, '0') +
    ':' +
    String(whole).padStart(2, '0') +
    ',' +
    String(ms).padStart(3, '0')
  )
}

export function validateCaptions(captions, total = Infinity) {
  if (!Array.isArray(captions)) throw Error('Captions must be a list.')
  if (captions.length > maxCaptions) throw Error('Use up to ' + maxCaptions + ' captions.')
  return captions.map((cue, index) => {
    const number = index + 1
    if (!cue || typeof cue !== 'object') throw Error('Cue ' + number + ' is not a valid caption.')
    const start = Number(cue.start)
    const end = Number(cue.end)
    const text = typeof cue.text === 'string' ? cue.text.replace(/\r\n?/g, '\n').trim() : ''
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0)
      throw Error('Cue ' + number + ' has an invalid time.')
    if (end <= start) throw Error('Cue ' + number + ' must end after it starts.')
    if (!text) throw Error('Cue ' + number + ' has no text.')
    if (Number.isFinite(total)) {
      if (start >= total - 0.0005)
        throw Error('Cue ' + number + ' starts outside the movie (' + formatCaptionTime(start) + '; movie is ' + formatCaptionTime(total) + ').')
      if (end > total + 0.0005)
        throw Error('Cue ' + number + ' ends outside the movie (' + formatCaptionTime(end) + '; movie is ' + formatCaptionTime(total) + ').')
    }
    return { start, end, text }
  })
}

export function parseSrt(input, total = Infinity) {
  if (typeof input !== 'string') throw Error('Read the SRT file as UTF-8 text.')
  const source = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  if (!source.trim()) throw Error('The SRT file is empty.')
  const blocks = source
    .trim()
    .split(/\n[ \t]*\n/)
    .filter((block) => block.trim())
  if (!blocks.length) throw Error('The SRT file is empty.')
  const cues = []
  for (const block of blocks) {
    const number = cues.length + 1
    const lines = block.split('\n').map((line) => line.replace(/\s+$/, ''))
    if (!/^\s*\d+\s*$/.test(lines[0])) throw Error('Cue ' + number + ' needs a number row.')
    const timing = lines[1]
    if (timing === undefined || !timing.includes('-->')) throw Error('Cue ' + number + ' has no timing row.')
    const parts = timing.split('-->')
    if (parts.length !== 2) throw Error('Cue ' + number + ' has an invalid timing row.')
    const start = parseTime(parts[0])
    const end = parseTime(parts[1].trim().split(/\s+/)[0])
    if (!Number.isFinite(start) || !Number.isFinite(end))
      throw Error('Cue ' + number + ' has an invalid timing row.')
    const text = lines
      .slice(2)
      .map((line) => line.trim())
      .filter(Boolean)
      .join('\n')
    if (!text) throw Error('Cue ' + number + ' has no text.')
    cues.push({ start, end, text })
  }
  return validateCaptions(cues, total)
}

export function formatSrt(captions) {
  return captions
    .map((cue, index) => ({ ...cue, index }))
    .sort((a, b) => a.start - b.start || a.end - b.end || a.index - b.index)
    .map(
      (cue, index) =>
        index + 1 + '\n' + formatCaptionTime(cue.start) + ' --> ' + formatCaptionTime(cue.end) + '\n' + cue.text.trim() + '\n',
    )
    .join('\n')
}

export function activeCaptions(captions, time) {
  return (captions || [])
    .filter((cue) => cue && cue.start <= time + 0.000001 && time < cue.end - 0.000001)
    .sort((a, b) => a.start - b.start || a.end - b.end)
}
