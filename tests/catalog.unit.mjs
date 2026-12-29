import test from 'node:test'
import assert from 'node:assert/strict'
import { estimate, modelIndex } from '../src/tools/model-catalog.js'
import { catalog } from '../src/tools/discover.js'
import { graph } from '../runtime/adapters/comfyui.mjs'
import { readSettings } from '../src/tools/image-actions.js'

test('catalog searches by model and capability and intersects filters', () => {
  const search = modelIndex(catalog)
  assert(search().every(item => item.info))
  assert.equal(search({ term: 'sdxl', host: 'ComfyUI' }).length, 1)
  assert.equal(search({ term: 'schnel', kind: 'image', cost: 'paid' }).length, 2)
  assert.equal(search({ term: 'schnel', cost: 'local' }).length, 0)
  assert.equal(search({ kind: 'video', host: 'fal' }).length, 4)
  assert.equal(search({ kind: 'speech', cost: 'local' })[0].host, 'Browser')
})
test('no pricing guesses for incomplete or invalid budgets', () => {
  assert.equal(estimate('0.003', 5), '$0.015')
  assert.equal(estimate('0.000001', 1), '$0.000001')
  for (const pair of [['', 1], ['0', 3], ['-1', 1], ['1', 0.2], ['1', 1001], ['Infinity', 1]]) {
    assert.equal(estimate(...pair), null)
  }
})
test('only compatible models can use nonstandard rendering steps', async () => {
  const model = 'sd_xl_base_1.0.safetensors'
  for (const steps of [12, 32]) {
    assert.equal(graph({ model, steps })[5].inputs.steps, steps)
    assert.throws(() => graph({ model: 'Z-Image Turbo', steps }), /standard/)
  }
  assert.equal(graph({ model })[5].inputs.steps, 22)
  assert.throws(() => graph({ model, steps: 800 }), /standard/)
  const recipe = {
    format: 'openkrea-settings/1', prompt: 'River', model: 'SDXL Base', steps: 12,
    style: 'No style', aspect: '1:1', seed: 1, quality: null, referenceCount: 0, mix: null, redraw: null,
  }
  const read = () => readSettings(new Blob([JSON.stringify(recipe)]))
  assert.equal((await read()).steps, 12)
  recipe.steps = 1
  await assert.rejects(read())
})
