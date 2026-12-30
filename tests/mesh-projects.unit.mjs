import test from 'node:test'
import assert from 'node:assert/strict'
import { reopenMesh, separateMesh } from '../src/tools/mesh-editor.js'

test('a copy opened from a layer never shares ids with the saved projects', () => {
  const value = { index: 2, layerId: 'x', states: [{ projectId: 'a' }, { projectId: 'b' }, { projectId: 'a' }] }
  const [first, second, third] = separateMesh(value).states.map((state) => state.projectId)
  assert.equal(first, third)
  assert.notEqual(first, second)
  assert.ok(![first, second].some((id) => ['a', 'b'].includes(id)))
  assert.equal(value.states[0].projectId, 'a')
})

test('revisions saved before projects had ids belong to the opened project', () => {
  const states = [{ front: 'one' }, { front: 'two', projectId: 'b' }]
  const reopened = reopenMesh(separateMesh({ index: 0, states: [states[0]] }), { projectId: 'new' })
  assert.equal(reopened.states[0].projectId, 'new')
  const mixed = reopenMesh({ index: 1, states }, { projectId: 'new' })
  assert.deepEqual(mixed.states.map((state) => state.projectId), ['new', 'b'])
})
