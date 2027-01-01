import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, readFile, readdir, writeFile, mkdir, stat } from 'node:fs/promises'
import { zImage, composeZImage, zImageAvailable } from '../workflows/z-image.mjs'
import { recommend, catalog, install } from '../models.mjs'
import { runner } from '../server.mjs'
import { graph } from '../providers.mjs'

const host = { unified: true, memoryGB: 24, diskGB: 14 }
const installed = [catalog[0].name, catalog[1].name]
const getModel = (changes = {}, available = installed) => recommend({ ...host, ...changes }, available)
const ignore = () => {}

test('only the permissive pack can become the automatic image model', () => {
  const status = getModel()
  assert.equal(status.recommendation.id, 'z-image')
  assert.equal(status.recommendation.license, 'Apache-2.0')
  assert.equal(status.recommendation.gb, 12.2)
  assert.equal(status.recommendation.installed, false)
  assert.deepEqual(
    status.manualOptions.map((o) => o.name),
    installed,
  )
  assert.equal(getModel({ diskGB: 0 }).recommendation, null)
  assert.equal(getModel({ memoryGB: 23 }).recommendation, null)
  assert.equal(getModel({ diskGB: 13 }).recommendation, null)
  assert.equal(getModel({ diskGB: 0 }, [zImage.name]).recommendation.installed, true)
  assert.equal(getModel({ unified: false, memoryGB: 16, vramGB: 8 }).recommendation.name, 'Z-Image Turbo')
  assert.equal(getModel({ unified: false, memoryGB: 15, vramGB: 12 }).recommendation, null)
  assert.equal(getModel({ unified: false, memoryGB: 32, vramGB: 7 }).recommendation, null)
  for (const f of zImage.files) {
    assert.match(f.sha, /^[a-f0-9]{64}$/)
    assert.equal(f.path, 'split_files/' + f.folder + '/' + f.name)
  }
  assert.equal(zImage.size, 12168299735)
})

test('a missing component or node keeps the pack out of available results', async () => {
  const nodes = Object.fromEntries(
    Object.values(composeZImage({ prompt: 'clay' })).map((n) => [n.class_type, { input: { required: {} } }]),
  )
  nodes.UNETLoader.input.required.unet_name = [[zImage.files[0].name]]
  nodes.CLIPLoader.input.required.clip_name = ['COMBO', { options: [zImage.files[1].name] }]
  nodes.CLIPLoader.input.required.type = [['lumina2']]
  nodes.VAELoader.input.required.vae_name = [[zImage.files[2].name]]
  const available = () => zImageAvailable(async (name) => ({ [name]: nodes[name] }))
  assert.equal(await available(), true)
  nodes.VAELoader.input.required.vae_name = [[]]
  assert.equal(await available(), false)
  nodes.VAELoader.input.required.vae_name = [[zImage.files[2].name]]
  delete nodes.ModelSamplingAuraFlow
  assert.equal(await available(), false)
})

test('both MIT workflow adaptations use the supplied prompt, compatible dimensions, seed and correct latent route', () => {
  const input = {
    model: zImage.name,
    prompt: 'green ceramic jug',
    width: 1536,
    height: 1024,
    seed: 77,
    strength: 0.51,
  }
  for (const photo of [undefined, 'input.png']) {
    const g = graph(input, photo)
    const get = (kind) => Object.values(g).find((x) => x.class_type === kind)?.inputs
    const dims = get(photo ? 'ImageScale' : 'EmptySD3LatentImage')
    assert.equal(dims.width, 512)
    assert.equal(dims.height, 336)
    assert.equal(get('CLIPTextEncode').text, input.prompt)
    assert.equal(get('UNETLoader').unet_name, zImage.files[0].name)
    assert.equal(get('KSampler').denoise, photo ? 0.51 : 1)
    assert.equal(get('KSampler').seed, 77)
    assert.equal(get('KSampler').steps, 8)
    assert.equal(g[get('KSampler').latent_image[0]].class_type, photo ? 'VAEEncode' : 'EmptySD3LatentImage')
    if (photo) assert.equal(get('LoadImage').image, photo)
    for (const n of Object.values(g))
      for (const value of Object.values(n.inputs)) {
        if (Array.isArray(value)) assert.ok(g[value[0]])
      }
  }
  const enc = (os) =>
    Object.values(composeZImage(input, undefined, os)).find((n) => n.class_type === 'CLIPLoader').inputs
  assert.equal(enc('darwin').device, 'cpu')
  assert.equal(enc('linux').device, 'default')
})

async function setup(t) {
  const root = await mkdtemp(join(tmpdir(), 'studio-pack-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const directory = join(root, 'checkpoints')
  await mkdir(directory)
  const raw = [Buffer.from('diffusion model'), Buffer.from('text encoder'), Buffer.from('sample vae')]
  const files = zImage.files.map((f, i) => ({
    ...f,
    size: raw[i].length,
    sha: createHash('sha256').update(raw[i]).digest('hex'),
  }))
  const model = { ...zImage, files, size: raw.reduce((sum, v) => sum + v.length, 0) }
  const dest = (i) => join(root, files[i].folder, files[i].name)
  const bytes = (f) => raw[files.findIndex((entry) => entry.path === f.path)]
  const source = async (f, offset) => new Blob([bytes(f).subarray(offset)]).stream()
  return { root, directory, files, model, raw, dest, source, bytes }
}

test('interrupted install preserves verified work, resumes at the right offset and finishes once', async (t) => {
  const { directory, model, source, dest, raw, files } = await setup(t)
  const truncated = async (f, offset) =>
    f.path === files[1].path ? new Blob([raw[1].subarray(0, 6)]).stream() : source(f, offset)
  await assert.rejects(install(model, directory, ignore, truncated), /resume/)
  assert.deepEqual(await readFile(dest(0)), raw[0])
  await assert.rejects(stat(dest(1)), { code: 'ENOENT' })
  const fetched = [],
    progress = []
  await install(
    model,
    directory,
    (n) => progress.push(n),
    (f, offset) => {
      fetched.push([f.path, offset])
      return source(f, offset)
    },
  )
  assert.deepEqual(fetched, [
    [files[1].path, 6],
    [files[2].path, 0],
  ])
  assert.deepEqual(
    progress,
    [...progress].sort((a, b) => a - b),
  )
  assert.equal(progress.at(-1), 100)
  for (let i = 0; i < 3; i++) assert.deepEqual(await readFile(dest(i)), raw[i])
  await install(model, directory, ignore, async () => assert.fail('downloaded an existing component'))
})

test('a connection lost before the first byte can be retried', async (t) => {
  const { directory, model, source, dest, raw } = await setup(t)
  const reset = async () =>
    new ReadableStream({
      start: (controller) => controller.error(Error('connection reset')),
    })
  await assert.rejects(install(model, directory, ignore, reset), /connection reset/)
  await assert.rejects(install(model, directory, ignore, reset), /connection reset/)
  await install(model, directory, ignore, source)
  for (let i = 0; i < 3; i++) assert.deepEqual(await readFile(dest(i)), raw[i])
})

test('damaged bytes are never exposed and an existing local file is never replaced', async (t) => {
  const { directory, model, source, dest, root, files, raw } = await setup(t)
  await assert.rejects(
    install(model, directory, ignore, async () => new Blob([Buffer.alloc(raw[0].length)]).stream()),
    /verification/,
  )
  assert.deepEqual(await readdir(join(root, files[0].folder)), [])
  await writeFile(dest(0), 'my model')
  await assert.rejects(install(model, directory, ignore, source), /different version/)
  assert.equal(await readFile(dest(0), 'utf8'), 'my model')
})

test('two studios cannot download the same pack concurrently', async (t) => {
  const { directory, model, source } = await setup(t)
  let resolve, entered
  const started = new Promise((r) => (entered = r))
  const gate = new Promise((r) => (resolve = r))
  const first = install(model, directory, ignore, async (...args) => {
    entered()
    await gate
    return source(...args)
  })
  await started
  try {
    await assert.rejects(install(model, directory, ignore, source), /Another studio/)
  } finally {
    resolve()
    await first
  }
})

test('runner installs only the selected permissive pack with no licence acceptance or silent generation', async (t) => {
  let available = false
  const actions = []
  const instance = runner('test', {
    checkpointDir: async () => '/fixture',
    hardware: async () => host,
    inventory: async () => ({ comfy: true, models: available ? [...installed, zImage.name] : installed }),
    install: async (m, dir, report) => {
      actions.push(m.id)
      report(100)
      available = true
    },
    generate: async (input) => {
      actions.push(input.model)
      return 'local image'
    },
  })
  instance.listen(0, '127.0.0.1')
  await once(instance, 'listening')
  t.after(() => instance.close())
  const req = (path, body) =>
    fetch('http://127.0.0.1:' + instance.address().port + path, {
      method: body ? 'POST' : 'GET',
      headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
  assert.equal((await (await req('/status')).json()).recommendation.installed, false)
  assert.equal((await req('/generate', { provider: 'comfyui', prompt: 'lamp' })).status, 409)
  assert.deepEqual(actions, [])
  assert.equal((await req('/install', { id: 'z-image' })).status, 202)
  assert.equal((await req('/install', { id: 'z-image' })).status, 409)
  assert.equal((await req('/generate', { provider: 'comfyui', prompt: 'lamp' })).status, 200)
  assert.deepEqual(actions, ['z-image', 'Z-Image Turbo'])
})

test('full detail requests allocate the native latent and mask at the same resolution', () => {
  const source = { model: zImage.name, prompt: 'A ceramic teapot', width: 768, height: 768, quality: 'full' }
  const dims = (graph, type) =>
    Object.values(graph)
      .filter((n) => n.class_type === type)
      .map((n) => [n.inputs.width, n.inputs.height])
  const latent = (changes) => dims(graph({ ...source, ...changes }), 'EmptySD3LatentImage')
  assert.deepEqual(latent({}), [[768, 768]])
  assert.deepEqual(latent({ width: 1024 }), [[1024, 768]])
  assert.deepEqual(latent({ quality: 'draft' }), [[512, 512]])
  assert.deepEqual(latent({ quality: true }), [[512, 512]])
  assert.deepEqual(latent({ width: 4096, height: 4096 }), [[1024, 1024]])
  assert.deepEqual(latent({ width: 384, height: 384 }), [[384, 384]])
  const edited = graph(source, 'photo.png', 'region.png')
  assert.deepEqual(dims(edited, 'ImageScale'), [
    [768, 768],
    [768, 768],
  ])
  assert.deepEqual(dims(edited, 'EmptySD3LatentImage'), [])
})

test('file-specific pinned repositories and revisions survive mixed pack installation', async (t) => {
  const { directory, model, source } = await setup(t)
  const received = []
  model.files[1].repo = 'project/text-encoder'
  model.files[1].revision = '0123456789abcdef'.repeat(2) + 'abcdef01'
  await install(model, directory, ignore, (file, offset) => {
    received.push([file.repo, file.revision])
    return source(file, offset)
  })
  assert.deepEqual(received, [
    [model.repo, model.revision],
    [model.files[1].repo, model.files[1].revision],
    [model.repo, model.revision],
  ])
})
