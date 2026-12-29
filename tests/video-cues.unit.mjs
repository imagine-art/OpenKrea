import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { cues, searchCues, resolveVideoPrompt, tagsFor, withCue } from '../src/tools/video-cues.js'
import { snapshot } from '../src/tools/video-direction-panel.js'
import { mountPaidDirection, mountVideoDirection } from '../src/tools/video-direction.js'
import { shot } from '../src/tools/shot-render.js'

test('every direction is searchable and camera previews use actual sequence paths', () => {
  assert.equal(typeof mountPaidDirection, 'function')
  assert.equal(typeof mountVideoDirection, 'function')
  for (const cue of cues) {
    assert.ok(searchCues(cue.name).includes(cue))
    assert.ok(searchCues('', cue.category).includes(cue))
    if (cue.move) {
      const [a, b, x, y, u, v] = shot('image', cue.move).camera
      if (cue.move !== 'Still') assert.notDeepEqual([a, x, y], [b, u, v])
    }
  }
  assert.ok(searchCues('sunset', 'Camera').some((cue) => cue.name === 'Embers'))
  assert.ok(searchCues('camera pan').some((cue) => cue.name === 'Follow right'))
  assert.ok(searchCues('warm palette').some((cue) => cue.name === 'Embers'))
  assert.ok(searchCues('overhed').some((cue) => cue.name === 'High overhead'))
  assert.deepEqual(searchCues('zzzxyzz'), [])
})

test('directions survive a route change as plain wording and only replace their own group', () => {
  const cue = (name) => cues.find((item) => item.name === name)
  const original = 'A swallow turns.\nA fox looks up.'
  const composed = withCue(withCue(withCue(original, cue('Closer')), cue('Harbor')), cue('Single take'))
  const updated = withCue(composed, cue('Reveal'))
  assert.deepEqual(tagsFor(updated), ['Harbor', 'Single take', 'Reveal'])
  assert.equal(updated.includes(cue('Closer').text), false)
  assert.ok(updated.startsWith(original))
  assert.equal(withCue(updated, cue('Reveal')), updated)
  assert.deepEqual(tagsFor(withCue(updated, cue('Reveal'), true)), ['Harbor', 'Single take'])
  assert.equal(tagsFor(updated.replace('sea green', 'deep red')).includes('Harbor'), false)
  const record = snapshot(updated)
  assert.deepEqual(record.tags, tagsFor(updated))
  assert.ok(!JSON.stringify(record).includes('swallow'))
})

test('only corresponding attached frames can be mentioned and the expanded length is bounded', () => {
  const frames = { start: 'private image A', middle: 'private image B', end: 'private image C' }
  const text = resolveVideoPrompt('@start meets @Middle and @end.', frames)
  assert.equal(text, 'the subject in the starting picture meets the subject in the middle picture and the subject in the ending picture.')
  assert.throws(() => resolveVideoPrompt('@end moves', { start: frames.start }), /No picture matches @end/)
  assert.throws(() => resolveVideoPrompt('@constructor', frames), /No picture/)
  assert.throws(() => resolveVideoPrompt('@random', frames), /No picture/)
  assert.throws(() => resolveVideoPrompt('@start turns.', {}), /words only/)
  assert.equal(resolveVideoPrompt('fox@example.com', {}), 'fox@example.com')
  assert.throws(() => resolveVideoPrompt('x'.repeat(1980) + ' @start', frames), /Shorten/)
})

test('the bundled search engine ships with its full license', async () => {
  assert.equal(await readFile('public/licenses/fuse.txt', 'utf8'), await readFile('node_modules/fuse.js/LICENSE', 'utf8'))
})
