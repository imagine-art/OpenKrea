import { mixChannel, parseTrack, rate } from '../src/tools/motion-audio-model.js'
import { wav } from '../src/tools/wave-file.js'
import {
  createMotion,
  parseMotion,
  sample,
  insertKey,
  recipes,
} from '../src/tools/motion-engine.js'
import { portableGraph, renderGraph } from '../src/tools/pipeline.js'
import { dimensions, promptWithStyle } from '../src/tools/references.js'
import { interpolate } from '../src/tools/region.js'

import test from 'node:test'
import assert from 'node:assert/strict'
import { createRegistry } from '../src/tools/registry.js'
import { builtinTools } from '../src/tools/index.js'

test('all studio tools register and unknown hashes resolve to home', () => {
  const tools = createRegistry(builtinTools)
  assert.equal(tools.ids.length, 37)
  assert.equal(tools.resolve('imagineart').label, 'ImagineArt')
  assert.equal(tools.resolve('rates').label, 'Models and rates')
  assert.equal(tools.resolve('workspace').label, 'Workspace')
  assert.equal(tools.resolve('motion-transfer').label, 'Motion transfer')
  assert.equal(tools.resolve('hosts').label, 'Desktop apps')
  assert.equal(tools.resolve('connections').id, 'connections')
  assert.equal(tools.resolve('__proto__').id, 'home')
  assert.equal(tools.resolve('nodes').projectMenu, true)
  assert.equal(tools.resolve('edit').acceptsAsset, true)
})

test('one editor can be replaced independently, inheriting only navigation metadata', async () => {
  const tools = createRegistry(builtinTools, {
    video: { contract: 1, version: '2.3.0', mount: ({ id, src }) => [id, src] },
  })
  assert.deepEqual(await tools.mount('video', { src: 'fixture' }), ['video', 'fixture'])
  assert.equal(tools.resolve('video').label, 'Video')
  assert.equal(tools.resolve('video').acceptsAsset, undefined)
  assert.equal(tools.resolve('motion').mount, builtinTools.motion.mount)
  assert.equal(builtinTools.video.version, '1.1.0')
})

test('changing tools or remounting the same tool aborts prior work once', () => {
  let stopped = 0
  const tools = createRegistry(builtinTools, {
    realtime: { contract: 1, version: '1.0.0', mount: () => {} },
    image: {
      contract: 1,
      version: '1.0.2',
      mount: ({ signal }) => {
        signal.addEventListener('abort', () => stopped++)
      },
    },
  })
  tools.mount('image')
  tools.mount('image')
  assert.equal(stopped, 1)
  tools.mount('realtime', { resize: () => {} })
  tools.dispose()
  assert.equal(stopped, 2)
})

test('unsupported contracts, invalid versions and incomplete tools fail before mounting', () => {
  for (const invalid of [{ contract: 2 }, { version: 'latest' }, { mount: null }])
    assert.throws(
      () => createRegistry(builtinTools, { home: { ...builtinTools.home, ...invalid } }),
      /Invalid tool home/,
    )
})

test('reference crops respect 8-pixel multiples and the selected checkpoint budget', () => {
  assert.deepEqual(dimensions('16:9', 512), { width: 512, height: 288 })
  assert.deepEqual(dimensions('2:3', 1024), { width: 680, height: 1024 })
  assert.equal(promptWithStyle(' No clouds ', 'No style'), 'No clouds')
  assert.throws(() => promptWithStyle(' ', 'Ink'), /prompt/)
  assert.throws(() => promptWithStyle('x'.repeat(2000), 'Ink'), /Shorten/)
})

test('edge interpolation heals a plain gradient and leaves unselected pixels alone', () => {
  const pixels = new Uint8ClampedArray([5, 10, 50, 255, 250, 250, 250, 255, 15, 30, 70, 255])
  const mask = new Uint8ClampedArray(12)
  mask[7] = 255
  const result = interpolate(pixels, mask, 3, 1)
  assert.deepEqual([...result], [5, 10, 50, 255, 10, 20, 60, 255, 15, 30, 70, 255])
  assert.throws(() => interpolate(pixels, mask.fill(255), 3, 1), /background/)
})

const localTextGraph = () => [
  { id: 1, x: 0, y: 0, type: 'generate', parents: [], value: 'Soft light', seed: 42 },
  { id: 2, x: 250, y: 0, type: 'redraw', parents: [[1]], value: 'Ink wash', seed: 7, strength: 40 },
  { id: 3, x: 500, y: 0, type: 'output', parents: [[2]] },
]

test('portable local nodes retain bounded settings and strip private images and runner details', () => {
  const graph = localTextGraph()
  Object.assign(graph[0], { image: 'private', provider: 'other', model: 'other', token: 'private' })
  assert.deepEqual(portableGraph(graph), localTextGraph())
  assert.throws(() => portableGraph([...graph, { ...graph[0], id: 4 }]), /Connect node/)
  for (const update of [
    { seed: -1 },
    { seed: 1.2 },
    { value: ' ' },
    { value: 'a'.repeat(1201) },
    { strength: 0 },
    { strength: 101 },
    { type: ['print'] },
  ]) {
    const item = localTextGraph()
    Object.assign(item[1], update)
    assert.throws(() => portableGraph(item))
  }
})
test('opening a local graph, invalid inputs and a route change cannot queue GPU work', async () => {
  const entries = localTextGraph()
  let calls = 0
  const runner = {
    checkpoint: () => 'local',
    mode: () => 'comfyui',
    localSize: () => 512,
    local: () => calls++,
  }
  const controller = new AbortController()
  const context = { entries, sources: new Map(), runner, signal: controller.signal, note: () => {} }
  await assert.rejects(renderGraph(context), /Run graph/)
  await assert.rejects(
    renderGraph({
      ...context,
      allowGeneration: true,
      entries: [...entries, { type: 'input', id: 4, x: 10, y: 20, parents: [] }],
    }),
    /Choose an image/,
  )
  controller.abort()
  await assert.rejects(renderGraph({ ...context, allowGeneration: true }), { name: 'AbortError' })
  assert.equal(calls, 0)
})

const hostedGraph = () => [
  { id: 1, x: 0, y: 0, type: 'hosted', provider: 'fal', value: 'White ceramic vase', parents: [] },
  { id: 2, x: 250, y: 0, type: 'output', parents: [[1]] },
]
test('hosted app import restricts provider IDs and omits credentials, inputs and forged approvals', () => {
  const entries = hostedGraph()
  Object.assign(entries[0], {
    endpoint: 'https://other.example',
    token: 'private',
    image: 'secret',
    confirmed: true,
    model: 'other',
    seed: 1,
  })
  assert.deepEqual(portableGraph(entries), hostedGraph())
  for (const provider of ['__proto__', 'toString', 'comfyui', '', null, ['fal'], {}, 'unknown']) {
    assert.throws(
      () => portableGraph([{ ...entries[0], provider }, entries[1]]),
      /supported hosted/,
    )
  }
  for (const value of ['   ', 'a'.repeat(1201), 42]) {
    assert.throws(() => portableGraph([{ ...entries[0], value }, entries[1]]), /prompt/)
  }
  assert.throws(() => portableGraph([{ ...entries[0], parents: [[2]] }, entries[1]]), /port/)
  assert.throws(() => portableGraph([...entries, { ...entries[0], id: 3 }]), /Connect node/)
})

test('loading hosted nodes or validating bad inputs cannot start a paid request or open pairing', async () => {
  const entries = hostedGraph()
  let calls = 0
  const runner = {
    checkpoint: () => '',
    hostedReady: () => true,
    pair: () => calls++,
    hosted: () => calls++,
  }
  const context = { entries, runner, sources: new Map(), signal: new AbortController().signal }
  await assert.rejects(renderGraph(context), /Run graph to review 1 paid image request/)
  await assert.rejects(
    renderGraph({
      ...context,
      allowGeneration: true,
      entries: [...entries, { id: 3, type: 'input', x: 0, y: 0, parents: [] }],
    }),
    /Choose an image/,
  )
  assert.equal(calls, 0)
})

test('Tween.js samples arbitrary times and reversing the playhead is deterministic', () => {
  const item = createMotion().layers[0]
  item.keys[0].ease = 'Linear'
  const middle = sample(item.keys, 500)
  assert.equal(middle.scale, 112)
  assert.equal(middle.x, 49.5)
  assert.equal(sample(item.keys, 1000).scale, 124)
  assert.deepEqual(sample(item.keys, 500), middle)
  item.keys[0].ease = 'Accelerate'
  assert.equal(sample(item.keys, 500).scale, 106)
})

test('motion keys replace a shared time and keep the timeline sorted and bounded', () => {
  const layer = createMotion().layers[0]
  insertKey(layer, 500, { angle: 30 })
  insertKey(layer, 250, { alpha: 40 })
  insertKey(layer, 500, { angle: -30 })
  assert.deepEqual(
    layer.keys.map((k) => k.t),
    [0, 250, 500, 1000],
  )
  assert.equal(sample(layer.keys, 500).angle, -30)
  for (let i = 1; i <= 20; i++) insertKey(layer, i, {})
  assert.throws(() => insertKey(layer, 92, {}), /24 keys/)
})

test('motion project import validates limits and only accepts local photos', () => {
  for (const name of recipes) assert.deepEqual(parseMotion(createMotion(name)), createMotion(name))
  for (const mutate of [
    (data) => (data.layers[0].src = 'https://example.com/photo.jpg'),
    (data) => (data.layers[0].src = 'data:image/svg+xml;base64,AAAA'),
    (data) => (data.layers[0].keys[1].t = 0),
    (data) => (data.layers[0].keys[1].ease = '__proto__'),
    (data) => (data.layers[0].keys[1].scale = Infinity),
    (data) => (data.layers[0].keys[1].alpha = -1),
    (data) => (data.layers[0].type = 'HTML'),
    (data) => (data.seconds = 120),
    (data) => (data.edge = 8000),
    (data) => (data.name = 'x'.repeat(81)),
  ]) {
    const data = createMotion()
    mutate(data)
    assert.throws(() => parseMotion(data), /Invalid Motion/)
  }
})

test('soundtrack mixing clips peaks, pads offsets with silence and ends at the video boundary', () => {
  const source = Float32Array.of(0, 0.75, -0.75, 0.2, 1)
  const dest = new Float32Array(5)
  mixChannel(source, dest, { start: 1 / rate, end: 5 / rate, offset: 2 / rate, volume: 200 })
  assert.deepEqual(dest, Float32Array.of(0, 0, 1, -1, 0.4))
  mixChannel(source, dest.fill(0), { start: 1 / rate, end: 3 / rate, offset: 1 / rate, volume: 50 })
  assert.deepEqual(dest, Float32Array.of(0, 0.375, -0.375, 0, 0))
})

test('silent Motion projects stay portable and invalid audio is rejected before decoding', async () => {
  const data = createMotion()
  assert.deepEqual(parseMotion(data), data)
  const file = wav(
    {
      length: rate,
      sampleRate: rate,
      numberOfChannels: 1,
      getChannelData: () => new Float32Array(rate),
    },
    0,
    1,
    1,
    false,
  )
  const track = {
    name: 'Voice',
    src: 'data:audio/wav;base64,' + Buffer.from(await file.arrayBuffer()).toString('base64'),
    start: 0,
    end: 1,
    offset: 0.5,
    volume: 75,
  }
  const withAudio = { ...data, audio: track }
  assert.deepEqual(parseMotion(withAudio), withAudio)
  for (const edit of [
    { src: 'https://outside.example/audio.wav' },
    { src: track.src.slice(0, -4) },
    { src: track.src.replace('UklG', 'AAAA') },
    { start: 1 },
    { end: 1.2 },
    { volume: -1 },
    { volume: 201 },
    { offset: 4 },
    { offset: NaN },
  ]) {
    assert.throws(() => parseTrack({ ...track, ...edit }, data.seconds), /Invalid audio/)
  }
})

import {
  automaticModel,
  fits,
  launcherSession,
  localModels,
  suggestedDownload,
} from '../src/tools/model-choice.js'

test('only HTTP loopback launcher sessions with an exact runner origin are eligible', () => {
  const location = new URL('http://127.0.0.1:40812')
  const session = { token: 'pair', origin: 'http://127.0.0.1:45678' }
  assert.deepEqual(launcherSession(location, session), session)
  for (const origin of [
    'https://127.0.0.1:8000',
    'http://localhost:45678',
    'http://127.0.0.1:45678/',
    'http://127.0.0.1:45678@localhost',
    'http://127.0.0.1:99999',
    'http://127.0.0.1:45678?x=1',
  ])
    assert.equal(launcherSession(location, { ...session, origin }), null)
  for (const host of [
    'https://127.0.0.1',
    'http://localhost',
    'https://imagine-art.github.io/OpenKrea/',
  ])
    assert.equal(launcherSession(new URL(host), session), null)
  assert.equal(launcherSession(location, { ...session, token: ' ' }), null)
})
test('automatic choice checks hardware, availability and download headroom with no hosted fallback', () => {
  const [zImage, sdxl, sd15] = localModels
  const recommendation = {
    id: 'z-image',
    name: 'Z-Image Turbo',
    gb: 12.2,
    url: 'https://huggingface.co/Comfy-Org/z_image_turbo',
    license: 'Apache-2.0',
    installed: true,
  }
  const status = {
    comfy: true,
    models: localModels.map((m) => m.file),
    memoryGB: 16,
    vramGB: 4,
    providers: ['fal'],
    recommendation,
  }
  assert.equal(fits(status, sd15), true)
  assert.equal(fits(status, sdxl), false)
  assert.equal(fits({ ...status, unified: true, memoryGB: 24 }, sdxl), true)
  assert.equal(automaticModel(status), null)
  assert.equal(automaticModel({ ...status, unified: true, memoryGB: 24 })?.id, 'z-image')
  const compatible = { ...status, vramGB: 8 }
  assert.equal(automaticModel(compatible), zImage)
  for (const patch of [
    { comfy: false },
    { installing: true },
    { vramGB: 2 },
    { memoryGB: 4 },
    { memoryGB: 15 },
    { unified: true, memoryGB: 23 },
    { recommendation: { ...recommendation, license: 'OpenRAIL' } },
    { recommendation: { ...recommendation, id: 'sdxl', name: sdxl.file } },
    { recommendation: null },
    { models: ['other.safetensors'] },
  ])
    assert.equal(automaticModel({ ...compatible, ...patch }), null)
  const downloadable = {
    ...compatible,
    diskGB: 14,
    models: [],
    recommendation: { ...recommendation, installed: false },
  }
  assert.equal(suggestedDownload(downloadable), zImage)
  for (const patch of [{ diskGB: 13 }, { installing: true }, { models: [zImage.file] }])
    assert.equal(suggestedDownload({ ...downloadable, ...patch }), null)
  const empty = {
    ...status,
    models: [],
    diskGB: 6,
    recommendation: {
      id: 'sd15',
      name: sd15.file,
      gb: 4.3,
      url: 'https://huggingface.co/fixture',
      license: 'example',
    },
  }
  assert.equal(suggestedDownload(empty), null)
  assert.equal(suggestedDownload(empty, 'sd15')?.id, 'sd15')
  for (const patch of [{ diskGB: 5 }, { diskGB: null }, { comfy: false }, { vramGB: 2 }])
    assert.equal(suggestedDownload({ ...empty, ...patch }, 'sd15'), null)
})
