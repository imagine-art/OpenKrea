import { fps, dimensions } from './shot-render.js'
import { shotDirections } from './sequence-elements.js'
import { lookDirections } from './sequence-looks.js'

// The sheet uses the same non-drop-frame 24 fps clock as the sequence encoder.
// Out points are exclusive; transitions occupy the end of the outgoing shot.
function timecode(frame) {
  const pad = (value) => String(value).padStart(2, '0')
  const seconds = Math.floor(frame / fps)
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % fps]
    .map(pad).join(':')
}

function cameraKeys(shot) {
  // Only camera coordinates are exported, not image URLs or other project data.
  return JSON.stringify(shot.path.map(({ t, x, y, z, aimX, aimY, aimZ, lens, ease }) => ({
    seconds: Number((t * shot.seconds).toFixed(6)),
    position: [x, y, z],
    aim: [aimX, aimY, aimZ],
    lensMm: lens,
    ease,
  })))
}

const columns = [
  'Sequence', 'Shot', 'FPS', 'Width', 'Height', 'In frame', 'Out frame (exclusive)',
  'In timecode', 'Out timecode (exclusive)', 'Duration (frames)', 'Duration (s)',
  'Transition to next', 'Transition start timecode', 'Camera', 'Start zoom (%)',
  'End zoom (%)', 'Start horizontal (%)', 'Start vertical (%)', 'End horizontal (%)',
  'End vertical (%)', '3D camera keys (shot-relative seconds)', 'Caption',
  'Shot directions', 'Look',
]

function cell(value) {
  // Quoting alone does not prevent a spreadsheet from executing a formula.
  let text = String(value ?? '')
  if (typeof value === 'string' && /^(?:\s*[=+\-@]|[\t\r\n])/u.test(text)) text = "'" + text
  return '"' + text.replaceAll('"', '""') + '"'
}

export function sequenceSheet(data) {
  const [width, height] = dimensions(data.ratio, data.edge)
  let seconds = 0
  const rows = data.shots.map((shot, index) => {
    const start = Math.ceil(seconds * fps - 1e-7)
    seconds += shot.seconds
    const end = Math.ceil(seconds * fps - 1e-7)
    const next = index < data.shots.length - 1
    const transition = next ? shot.transition : ''
    const blend = next && ['Dissolve', 'Wipe'].includes(transition)
      ? timecode(Math.ceil((seconds - .5) * fps - 1e-7))
      : ''
    return [
      data.name, index + 1, fps, width, height, start, end,
      timecode(start), timecode(end), end - start, shot.seconds,
      transition, blend, shot.path ? '3D path' : shot.move,
      ...(shot.path ? Array(6).fill('') : shot.camera),
      shot.path ? cameraKeys(shot) : '', shot.caption, shotDirections(shot), lookDirections(shot),
    ]
  })
  return [columns, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

export function sequenceSheetName(name) {
  const safe = name.replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 60) || 'Sequence'
  return safe + '-shot-sheet.csv'
}
