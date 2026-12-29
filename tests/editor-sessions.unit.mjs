import assert from 'node:assert/strict'
import test from 'node:test'
import { editHistory } from '../src/tools/edit-history.js'
import { graphProject, graphSession } from '../src/tools/graph-project.js'
import { saveMotionSession, restoreMotionSession } from '../src/tools/motion-session.js'
import { createMotion, parseMotion } from '../src/tools/motion-engine.js'
import { graphRenders, portableGraph } from '../src/tools/pipeline.js'

test('motion keeps deleted layers for local undo, with shared media and no private history in JSON', () => {
  const data = createMotion()
  const initial = { data, workspace: { time: 300, index: 2 } }
  const edited = { ...initial, workspace: { time: 800, index: 1 } }
  const stored = structuredClone(saveMotionSession(createMotion('Orbit'), [initial], [edited]))
  assert.equal(stored.history[0].data.layers[0].asset, stored.redo[0].data.layers[0].asset)
  const history = [], redo = []
  restoreMotionSession(stored, history, redo)
  assert.deepEqual(history, [initial])
  assert.deepEqual(redo, [edited])
  assert.deepEqual(parseMotion(stored), createMotion('Orbit'))
})

test('workflow history stores a partially wired draft and retains redo after reload', async () => {
  const history = editHistory(3)
  const entries = [
    { id: 1, type: 'clip', x: 12, y: 18, parents: [] },
    { id: 3, type: 'stitch', x: 150, y: 70, parents: [[1], []], value: 'WebM' },
  ]
  const clip = new Blob(['input'], { type: 'video/webm' })
  const draft = { entries, sources: new Map([[1, clip]]), renders: new Map(), name: 'Cut' }
  history.push(draft)
  history.push({ ...draft, name: 'Cut 2' })
  history.push({ ...draft, name: 'Cut 3' })
  history.undo()
  const record = structuredClone(graphProject(history.current(), history.snapshot()))
  const loaded = editHistory(3)
  loaded.resume(await graphSession(record, new AbortController().signal))
  assert.equal(loaded.current().name, 'Cut 2')
  assert.equal(await loaded.current().sources.get(1).text(), 'input')
  assert.throws(() => portableGraph(loaded.current().entries), /Invalid node or port/)
  loaded.redo()
  assert.equal(loaded.current().name, 'Cut 3')
  loaded.undo()
  loaded.push({ ...loaded.current(), name: 'Final cut' })
  assert.equal(loaded.hasRedo(), false)
})

test('retain reviewed results only for an identical upstream chain', () => {
  const entries = [
    { id: 1, type: 'text', x: 0, y: 0, value: 'Sunset', parents: [] },
    { id: 2, type: 'writer', x: 300, y: 0, value: '64', parents: [[1]] },
    { id: 3, type: 'textOut', x: 600, y: 0, parents: [[2]] },
  ]
  const cached = (n, inputs, value) => ({
    key: JSON.stringify([n.type, n.value, null, null, null, null, null, null, undefined]),
    inputs,
    value,
  })
  const cache = new Map([
    [1, cached(entries[0], [], 'Sunset')],
    [2, cached(entries[1], ['Sunset'], 'The last ferry')],
  ])
  const saved = graphRenders(entries, new Map(), cache, '')
  assert.equal(saved.get(2).value, 'The last ferry')
  assert.equal(saved.size, 1)
  entries[0].value = 'Sunrise'
  assert.equal(graphRenders(entries, new Map(), cache, '').size, 0)
})
