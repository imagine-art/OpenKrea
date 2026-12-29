import assert from 'node:assert/strict'
import { test } from 'node:test'
import { shot } from '../src/tools/shot-render.js'
import { sequenceSheet, sequenceSheetName } from '../src/tools/sequence-sheet.js'

// Parse quoted fields, including embedded commas, quotes and line breaks.
function parse(csv) {
  return [...csv.matchAll(/(?:"((?:[^"]|"")*)")(,|\r\n)/g)].reduce((rows, [, field, separator]) => {
    rows.at(-1).push(field.replaceAll('""', '"'))
    if (separator === '\r\n') rows.push([])
    return rows
  }, [[]]).filter((row) => row.length)
}
function records(data) {
  const [header, ...rows] = parse(sequenceSheet(data))
  return rows.map((row) => Object.fromEntries(header.map((key, i) => [key, row[i]])))
}
const data = (shots) => ({ name: 'Film', ratio: '9:16', edge: 720, shots })

test('exports the current order with an exclusive out point and correct transition windows', () => {
  const a = { ...shot('private-image', 'Pan right'), seconds: 3, transition: 'Wipe' }
  const b = { ...shot('another-private-image'), seconds: 10, transition: 'Dissolve' }
  const c = { ...shot('third-private-image'), seconds: 2, transition: 'Wipe' }
  const d = data([b, a, c])
  const original = JSON.stringify(d)
  const [first, second, last] = records(d)
  assert.deepEqual([first['In frame'], first['Out frame (exclusive)'], first['Transition start timecode']], ['0', '240', '00:00:09:12'])
  assert.deepEqual([second['In timecode'], second['Out timecode (exclusive)'], second['Transition start timecode']], ['00:00:10:00', '00:00:13:00', '00:00:12:12'])
  assert.deepEqual([last['In frame'], last['Out frame (exclusive)'], last['Transition to next'], last['Transition start timecode']], ['312', '360', '', ''])
  assert.equal(second['Start horizontal (%)'], '0')
  assert.equal(second['End horizontal (%)'], '100')
  assert.deepEqual([first.Width, first.Height, first.FPS], ['720', '1280', '24'])
  assert.equal(JSON.stringify(d), original)
  assert.ok(!sequenceSheet(d).includes('private-image'))
})

test('3D keys remain shot-relative after duration changes and directions stay readable', () => {
  const item = {
    ...shot('data:image/png;base64,secret'), seconds: 4, transition: 'Cut',
    path: [{ t: 0, x: -1, y: 0, z: 2, aimX: 0, aimY: 0, aimZ: 0, lens: 35, ease: 'Smooth' },
      { t: .5, x: 1, y: 0, z: 2, aimX: 0, aimY: 0, aimZ: 0, lens: 50, ease: 'Linear' }],
    directions: 'Follow @river, turn\n"now"',
    elements: [{ id: 'water', handle: 'river', name: 'River', description: 'Blue water', references: ['private'] }],
    look: { notes: 'Warm', colors: ['#aa5500'], strength: 20 },
  }
  const [row] = records(data([item, shot('next')]))
  assert.equal(row.Camera, '3D path')
  assert.equal(row['Start zoom (%)'], '')
  assert.equal(row['Transition start timecode'], '')
  assert.equal(row['Shot directions'], 'Follow River (Blue water), turn\n"now"')
  assert.equal(row.Look, 'Warm, Palette #aa5500')
  assert.equal(JSON.parse(row['3D camera keys (shot-relative seconds)'])[1].seconds, 2)
  assert.ok(!sequenceSheet(data([item])).includes('data:image'))
})

test('neutralizes spreadsheet formulas while preserving Unicode, commas and quotation marks', () => {
  const item = { ...shot('picture'), caption: '=HYPERLINK("bad","hi")', directions: '  @not-a-reference' }
  const [row] = records({ ...data([item]), name: 'فیلم, "یک"' })
  assert.equal(row.Sequence, 'فیلم, "یک"')
  assert.equal(row.Caption, "'=HYPERLINK(\"bad\",\"hi\")")
  assert.equal(row['Shot directions'], "'  @not-a-reference")
  assert.equal(sequenceSheetName('فیلم: یک/'), 'فیلم یک-shot-sheet.csv')
  assert.equal(sequenceSheetName('...'), 'Sequence-shot-sheet.csv')
})
