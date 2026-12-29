// Manual owner check only. No test discovery, fallback credentials, model downloads or auto-retries.
// Run in a private input directory. A receipt survives an interruption, even before acknowledgement.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import media from './adapters/media.mjs'
import { freshSet, datasetZip } from '../src/tools/training-data.js'
import { inspectMesh, inspectWeights, resultName } from '../src/tools/provider-result.js'

const [approval, directory] = process.argv.slice(2)
const training = approval === '--approve-training-and-image'
const { FAL_KEY, OPENKREA_PAID_MEDIA, ...browserEnv } = process.env
assert(OPENKREA_PAID_MEDIA === 'yes' && (training || approval === '--approve-mesh-cutout-speech') && directory,
  'Owner only. Review the selected charges and confirm you have permission to use all inputs.')
assert(FAL_KEY, 'Set your fal key privately before starting.')
const root = join(directory, 'media-check')
await mkdir(root, { recursive: true, mode: 0o700 })
const { chromium } = await import('playwright')
const browser = await chromium.launch({
  env: browserEnv, ...(existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' }),
})
const encode = (type, data) => 'data:' + type + ';base64,' + data.toString('base64')

async function job(kind, input) {
  const path = join(root, kind + '.id')
  let requestId
  if (existsSync(path)) {
    requestId = await readFile(path, 'utf8')
    assert(requestId, 'Submission not acknowledged. Check your fal history before retrying ' + kind + '.')
  } else {
    await writeFile(path, '', { flag: 'wx', mode: 0o600 })
    const handle = await media.run({ kind, action: 'submit', confirmed: true, ...input }, { FAL_KEY })
    requestId = handle.requestId
    await writeFile(path, requestId)
  }
  const deadline = Date.now() + 60 * 60_000
  while (Date.now() < deadline) {
    const state = await media.run({ kind, action: 'status', requestId }, { FAL_KEY })
    if (state.status === 'COMPLETED') {
      const link = new URL(state.url)
      assert(link.protocol === 'https:' && /(^|\.)fal\.media$/.test(link.hostname))
      const response = await fetch(link, { redirect: 'error', signal: AbortSignal.timeout(240000) })
      assert(response.ok, 'Check fal for the original result.')
      const file = await response.blob()
      assert(file.size > 0)
      if (kind === 'train') await inspectWeights(file)
      if (kind === 'mesh') await inspectMesh(file)
      const bytes = Buffer.from(await file.arrayBuffer())
      if (kind !== 'train' && kind !== 'mesh') await decode(kind, encode(file.type, bytes))
      const output = join(root, resultName(kind, file))
      if (!existsSync(output)) await writeFile(output, bytes, { flag: 'wx', mode: 0o600 })
      else assert((await readFile(output)).equals(bytes), 'An older file already exists for ' + kind)
      console.log('Verified', kind, file.size, 'bytes')
      return state.url
    }
    assert(['IN_QUEUE', 'IN_PROGRESS'].includes(state.status), 'Check the saved ' + kind + ' job on fal.')
    await wait(5000)
  }
  throw Error('Use the same folder to resume polling ' + kind + '.')
}

let page
async function decode(kind, data) {
  const ok = await page.evaluate(async ({ kind, data }) => {
    const blob = await (await fetch(data)).blob()
    if (kind === 'speech') {
      const ctx = new OfflineAudioContext(1, 1, 16000)
      const clip = await ctx.decodeAudioData(await blob.arrayBuffer())
      return clip.duration > 0 && clip.getChannelData(0).some(n => Math.abs(n) > 0.001)
    }
    const image = await createImageBitmap(blob)
    const canvas = new OffscreenCanvas(256, 256)
    const context = canvas.getContext('2d')
    context.drawImage(image, 0, 0, 256, 256)
    image.close()
    const rgba = context.getImageData(0, 0, 256, 256).data
    const colors = new Set()
    let clear = false
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i+3] < 16) clear = true
      else colors.add((rgba[i] << 16) | (rgba[i+1] << 8) | rgba[i+2])
    }
    return colors.size > 32 && (kind !== 'remove' || clear)
  }, { kind, data })
  assert(ok, 'Unreadable or empty result for ' + kind)
}

try {
  page = await browser.newPage()
  const input = async name => {
    const bytes = await readFile(join(directory, name))
    assert(bytes.length <= 10_000_000 && bytes.readUInt32BE(0) === 0x89504e47, 'Use a PNG up to 10 MB.')
    await decode('input', encode('image/png', bytes))
    return bytes
  }
  if (training) {
    const project = freshSet()
    project.trigger = 'CEDARBRUSH'
    for (const name of ['one.png', 'two.png', 'three.png']) {
      const file = new File([await input(name)], name, { type: 'image/png' })
      project.items.push({ file, caption: '' })
    }
    const { blob, captions } = await datasetZip(project)
    const path = await job('train', {
      trigger: project.trigger, steps: project.steps, rights: true, captions,
      source: encode(blob.type, Buffer.from(await blob.arrayBuffer())),
    })
    await job('style', { prompt: project.trigger + ' a ceramic pitcher in afternoon light', path, scale: 1 })
  } else {
    const source = encode('image/png', await input('object.png'))
    await job('mesh', { source, texture: 1024 })
    await job('remove', { source, cutout: 'General Use (Light)' })
    await job('speech', { prompt: 'The morning train arrives at platform two.', voice: 'af_heart', speed: 1 })
  }
} finally {
  await browser.close()
}
