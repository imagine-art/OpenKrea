import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { plan, waitForEngine, options } from '../setup.mjs'

const mac = { unified: true, memoryGB: 24, diskGB: 32 }
const pc = { unified: false, memoryGB: 16, vramGB: 8, diskGB: 40 }
test('chooses the task pack only if memory and disk allow it', () => {
  assert.equal(plan('image', pc, 12.2e9, false), 'Z-Image Turbo')
  assert.equal(plan('video', mac, 4.4e9, false), 'Wan 2.1 Compact')
  assert.throws(() => plan('video', pc, 4.4e9, true), /12 GB VRAM/)
  assert.throws(() => plan('image', { ...mac, memoryGB: 16 }, 0, true), /24 GB/)
  assert.throws(() => plan('image', { ...mac, diskGB: 4 }, 12e9, false), /Free at least/)
  assert.throws(() => plan('any', mac, 0, false), /Choose/)
  assert.equal(plan('image', { ...mac, diskGB: 4 }, 0, true), 'Z-Image Turbo')
})
test('requires verified readiness and stops waiting if the managed server quits', async () => {
  const child = { exitCode: null }
  let n = 0
  await waitForEngine(child, async () => ++n === 2, 1, 3)
  assert.equal(n, 2)
  await assert.rejects(waitForEngine(child, async () => false, 1, 1), /could not load/)
  await assert.rejects(waitForEngine({ exitCode: 1 }, async () => true), /stopped/)
})

test('runs from a linked checkout and checks arguments without installing anything', async t => {
  const home = await mkdtemp(join(tmpdir(), 'studio-check-'))
  t.after(() => rm(home, { recursive: true, force: true }))
  await symlink(fileURLToPath(new URL('..', import.meta.url)), join(home, 'runtime'), 'junction')
  const child = spawnSync(process.execPath, ['runtime/setup.mjs', 'invalid', '--check'], {
    cwd: home, env: { HOME: home, USERPROFILE: home }, encoding: 'utf8'
  })
  assert.equal(child.status, 1)
  assert.match(child.stderr, /Choose image or video/)
})

test('provider selection uses the private prompt, never the command line for a secret', async () => {
  const { chooseProvider, sessionEnvironment } = await import('../provider-prompt.mjs')
  for (const provider of ['imagineart', 'fal', 'replicate']) {
    const parsed = options(['api', provider])
    const choice = await chooseProvider({
      select: () => assert.fail('already selected'),
      password: ({mask}) => { assert.equal(mask, '*'); return 'example-token' },
      isCancel: () => false,
    }, parsed.provider)
    const env = sessionEnvironment({}, choice, { [provider]: 'PROVIDER_KEY' })
    assert.equal(env.PROVIDER_KEY, 'example-token')
    assert.ok(parsed.initialPage.startsWith('#'))
  }
  assert.throws(() => options(['api','imagineart','example-token']), /Never/)
  assert.throws(() => options(['api','unknown']), /supported/)
})

test('hosted writing is opt-in, text only and restricted to the selected key', async () => {
  const { writeDraft } = await import('../hosted-writer.mjs')
  const choice = { provider: 'openrouter', value:'test-only' }
  const request = { writer: 'openrouter', messages:[{ role:'user', content:'Draft a headline' }] }
  assert.equal(options(['api','imagineart','openrouter']).writer, 'openrouter')
  assert.equal(options(['api','openai']).initialPage, '#agent')
  const signal = new AbortController().signal
  const send = async (url, init) => {
    assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions')
    assert.equal(init.redirect, 'error')
    assert.equal(init.headers.Authorization, 'Bearer test-only')
    assert.ok(!init.body.includes('test-only'))
    return Response.json({ choices: [{ message: { content: 'A draft' } }] })
  }
  await assert.rejects(writeDraft(request, choice, signal, send), /Approve/)
  await assert.rejects(writeDraft({ ...request, writer:'openai', approved:true }, choice, signal, send), /Connect/)
  assert.deepEqual(await writeDraft({ ...request, approved:true }, choice, signal, send), { text:'A draft' })
})

test('video setup only routes to studios with video support', () => {
  assert.equal(options(['api','fal','--video']).initialPage, '#video')
  assert.throws(() => options(['api','replicate','--video']), /video provider/)
})
