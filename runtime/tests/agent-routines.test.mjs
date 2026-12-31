import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { scheduleSpec, routines } from '../adapters/agent-routines.mjs'

test('runs need consent, a local model, a budget and a valid schedule', async t => {
  const service = routines({ run: async () => ({ models: ['local'] }) }, ':memory:')
  t.after(() => service.close())
  const box = randomUUID()
  const task = {
    repeat: 'weekdays', timezone: 'Asia/Karachi', time: '08:30', name: 'Study',
    model: 'local', runs: 2, prompt: 'Discuss shadows', maxTokens: 64,
  }
  assert.equal(scheduleSpec(task), '30 8 * * 1-5')
  const add = { operation: 'create', box, task, approved: true }
  for (const invalid of [{ runs: 0 }, { runs: 31 }, { model: 'cloud' }, { time: '24:00' }, { repeat: 'once' }])
    await assert.rejects(service.handle({ ...add, task: { ...task, ...invalid } }))
  await assert.rejects(service.handle({ ...add, approved: false }))
  const { jobs } = await service.handle(add)
  assert.equal(jobs.length, 1)
  const id = jobs[0].id
  assert.ok(jobs[0].due > Date.now())
  assert.deepEqual(await service.handle({ operation: 'list', box: randomUUID() }), { jobs: [] })
  await assert.rejects(service.handle({ operation: 'stop', id, box: randomUUID() }))
  assert.equal((await service.handle({ operation: 'stop', id, box })).jobs[0].due, null)
  assert.deepEqual((await service.handle({ operation: 'remove', id, box })).jobs, [])
})

test('a one-time job charges its last allowed attempt and retains the draft', async t => {
  let writes = 0
  const service = routines({ run: async ({ model, messages }) => {
    if (!model) return { models: ['local'] }
    writes++
    return { text: messages[0].content }
  } }, ':memory:')
  t.after(() => service.close())
  const box = randomUUID()
  await service.handle({ box, operation: 'create', approved: true, task: {
    model: 'local', repeat: 'once', at: Date.now() + 180, name: 'Once',
    runs: 1, prompt: 'My instruction', maxTokens: 128,
  } })
  for (let attempt = 0; attempt < 50 && !writes; attempt++)
    await new Promise(resolve => setTimeout(resolve, 30))
  const [done] = (await service.handle({ box, operation: 'list' })).jobs
  assert.equal(done.state, 'Finished')
  assert.equal(done.remaining, 0)
  assert.equal(done.result, 'My instruction')
  assert.equal(writes, 1)
})

test('a draft interrupted by a crash stops waiting while the restarted runner stays open', async t => {
  const folder = await mkdtemp(join(tmpdir(), 'openkrea-routines-'))
  const path = join(folder, 'routines.sqlite')
  let writing = false
  const agent = { run: async ({ model }) => {
    if (!model) return { models: ['local'] }
    writing = true
    return new Promise(() => {})
  } }
  // The first runner never closes, as if its process had been killed mid-draft.
  const crashed = routines(agent, path)
  const box = randomUUID()
  await crashed.handle({ box, operation: 'create', approved: true, task: {
    model: 'local', repeat: 'once', at: Date.now() + 180, name: 'Once',
    runs: 1, prompt: 'My instruction', maxTokens: 64,
  } })
  for (let attempt = 0; attempt < 50 && !writing; attempt++)
    await new Promise(resolve => setTimeout(resolve, 30))
  assert.ok(writing)
  const restarted = routines(agent, path)
  t.after(async () => {
    restarted.close()
    crashed.close()
    await rm(folder, { recursive: true, force: true })
  })
  const state = async () => (await restarted.handle({ box, operation: 'list' })).jobs[0].state
  // Another runner may still be writing, so a recent attempt is left alone.
  assert.equal(await state(), 'Writing')
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 241000)
  assert.equal(await state(), 'Stopped')
})
