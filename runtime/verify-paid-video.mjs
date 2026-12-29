// Owner-only, never part of the automated suite. Uses six paid jobs (one cancellation
// attempt may still be billed). The owner provides authorized inputs in a private folder.
// Check all outputs manually for identity, lip movement and camera continuity.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { runMedia } from './adapters/media.mjs'
import { inspectTracks } from '../src/tools/transfer-tracks.js'
import { measurePlayback } from '../tests/video-playback.mjs'

const [approval, dir] = process.argv.slice(2)
assert(process.env.OPENKREA_PAID_VIDEO === 'yes' && approval === '--consent-and-approve-six-jobs' && dir,
  'Owner only. Review the six charges, confirm all participant permissions and provide the private input folder.')
const { FAL_KEY, ...browserEnv } = process.env
assert(FAL_KEY, 'Set the fal key privately on this machine first.')
const { createFalClient } = await import('@fal-ai/client')
const { chromium } = await import('playwright')
const client = createFalClient({ credentials: FAL_KEY, retry: { maxRetries: 0 } })
const folder = join(dir, 'video-check')
await mkdir(folder, { recursive: true, mode: 0o700 })
const source = await readFile(join(dir, 'source.mp4'))
const speech = await readFile(join(dir, 'speech.wav'))
const photos = await Promise.all(['front.png', 'side.png'].map(file => readFile(join(dir, file))))
assert(source.length + Math.max(speech.length, photos[0].length + photos[1].length) <= 11_000_000,
  'Choose shorter inputs. The source plus its references must fit within 11 MB.')
const tracks = await inspectTracks(new Blob([source]))
assert(tracks.audio && tracks.fps >= 24 && tracks.fps <= 60, 'Include original sound and 24–60 fps.')
const browser = await chromium.launch({
  env: browserEnv, channel: existsSync(chromium.executablePath()) ? 'chromium' : 'chrome',
})
const url = (type, bytes) => 'data:' + type + ';base64,' + bytes.toString('base64')

// Persist a handle before polling. A lost acknowledgement needs a manual queue
// check, never an automatic paid resubmission on the next invocation.
async function job(name, body) {
  const record = join(folder, name + '.id')
  const { kind } = body
  let requestId
  if (existsSync(record)) {
    requestId = await readFile(record, 'utf8')
    assert(requestId, 'Unknown submission outcome. Check the fal queue before retrying ' + name + '.')
  } else {
    await writeFile(record, '', { flag: 'wx', mode: 0o600 })
    const handle = await runMedia({ ...body, action: 'submit', confirmed: true }, client)
    requestId = handle.requestId
    await writeFile(record, requestId)
  }
  const call = action => runMedia({ kind, requestId, action }, client)
  if (name === 'cancel') {
    if (existsSync(record + '.sent')) return
    const response = await call('cancel')
    assert.equal(response.status, 'Cancellation requested')
    await writeFile(record + '.sent', response.status, { mode: 0o600 })
    console.log('Cancellation request accepted. Check the final charge with fal.')
    return
  }
  const file = join(folder, name + '.mp4')
  if (existsSync(file)) return readFile(file)
  const limit = Date.now() + 30 * 60_000
  while (Date.now() < limit) {
    const result = await call('status')
    if (result.status === 'COMPLETED') {
      const output = new URL(result.url)
      assert(output.protocol === 'https:' && /(^|\.)fal\.media$/.test(output.hostname))
      const response = await fetch(output, { redirect: 'error', signal: AbortSignal.timeout(120000) })
      assert(response.ok, 'Download failed. Check the existing job on fal.')
      const bytes = Buffer.from(await response.arrayBuffer())
      assert(bytes.length)
      await writeFile(file, bytes, { flag: 'wx', mode: 0o600 })
      return bytes
    }
    assert(['IN_QUEUE', 'IN_PROGRESS'].includes(result.status), name + ' ' + result.status)
    await wait(5000)
  }
  throw Error('Polling timed out. Use the same folder to resume ' + name + '.')
}

async function probe(page, bytes, sound) {
  await page.evaluate(data => {
    document.body.innerHTML = '<video muted playsinline></video>'
    document.querySelector('video').src = data
  }, url('video/mp4', bytes))
  const video = page.locator('video')
  const metrics = await video.evaluate(measurePlayback)
  assert(metrics.samples > 5 && metrics.motion > 0 && metrics.contrast > 0, 'Expected a moving picture.')
  const analysis = await video.evaluate(async (player, sound) => {
    const cuts = []
    const canvas = document.createElement('canvas')
    canvas.width = 64
    canvas.height = 36
    const context = canvas.getContext('2d', { willReadFrequently: true })
    let previous
    for (let t = 0; t < player.duration - 0.03; t += 0.125) {
      await new Promise((resolve, reject) => {
        player.onseeked = resolve
        player.onerror = reject
        player.currentTime = t
      })
      context.drawImage(player, 0, 0, 64, 36)
      const frame = context.getImageData(0, 0, 64, 36).data
      if (previous) {
        let delta = 0
        for (let i = 0; i < frame.length; i++) delta += Math.abs(frame[i] - previous[i])
        if (delta / (64 * 36 * 3) > 45) cuts.push(t)
      }
      previous = frame
    }
    const levels = []
    if (sound) {
      const decoder = new OfflineAudioContext(1, 1, 16000)
      const decoded = await decoder.decodeAudioData(await (await fetch(player.src)).arrayBuffer())
      const pcm = decoded.getChannelData(0)
      for (let i = 0; i < pcm.length - 800; i += 800) {
        const energy = pcm.subarray(i, i + 800).reduce((sum, x) => sum + x * x, 0)
        levels.push(Math.sqrt(energy / 800))
      }
    }
    return { cuts, levels }
  }, sound)
  if (sound) assert(Math.max(...analysis.levels) > 0.001, 'The soundtrack was silent.')
  return { ...metrics, ...analysis }
}

function retainedSound(source, result) {
  // Match 50 ms energy envelopes, allowing up to 100 ms of encoder delay.
  for (let shift = -2; shift <= 2; shift++) {
    const overlap = Math.min(source.length, result.length) - 2
    let difference = 0, energy = 0
    for (let n = 2; n < overlap; n++) {
      difference += Math.abs(source[n] - result[n + shift])
      energy += source[n]
    }
    if (energy && difference / energy < 0.4) return true
  }
  return false
}

try {
  const page = await browser.newPage()
  const original = await probe(page, source, true)
  assert(original.duration >= 3 && original.duration <= 10.05 && original.width >= 720 &&
    original.height >= 720 && original.width <= 2160 && original.height <= 2160,
  'Choose a 3–10 second source between 720 and 2160 pixels per side.')
  assert(original.cuts.length, 'Provide an obvious hard cut so timing can be compared.')
  const people = photos.map(bytes => ({
    image: url('image/png', bytes), target: 'the presenter', rights: true,
  }))
  for (const { image } of people) {
    assert(await page.evaluate(async data => {
      const img = new Image()
      img.src = data
      await img.decode()
      return Math.min(img.width, img.height) >= 340 && img.width / img.height >= 0.4 && img.width / img.height <= 2.5
    }, image), 'Choose a clear portrait at least 340 pixels per side.')
  }
  const audio = url('audio/wav', speech)
  assert(await page.evaluate(async data => {
    const context = new OfflineAudioContext(1, 1, 16000)
    const sound = await context.decodeAudioData(await (await fetch(data)).arrayBuffer())
    return sound.duration > 0 && sound.duration <= 10 && sound.getChannelData(0).some(x => Math.abs(x) > 0.001)
  }, audio), 'Use up to 10 seconds of recorded speech.')
  const clip = { video: url('video/mp4', source), rights: true }
  const film = { kind: 'film', prompt: 'An orange sailboat turns on a lake.', frames: 49, ratio: '16:9', resolution: '480p' }
  await job('cancel', film)
  for (const request of [
    film,
    { ...film, kind: 'animate', prompt: 'The person waves slowly.', source: people[0].image, resolution: '580p' },
    { ...clip, kind: 'lipsync', audio, syncMode: 'cut_off' },
    { ...clip, kind: 'motion-transfer', people: [people[0]], keepSound: true },
    { ...clip, kind: 'recast', people, keepSound: true },
  ]) {
    const bytes = await job(request.kind, request)
    const result = await probe(page, bytes, Boolean(request.video))
    if (request.keepSound) {
      assert(Math.abs(result.duration - original.duration) < 0.3, request.kind + ' timing changed.')
      assert(retainedSound(original.levels, result.levels), request.kind + ' audio changed.')
    }
    if (request.kind === 'recast')
      for (const cut of original.cuts)
        assert(result.cuts.some(t => Math.abs(t - cut) <= 0.25), 'Inspect edit around ' + cut + ' seconds.')
    console.log(request.kind, result.width, result.height, result.duration, 'seconds. Check motion in the saved clip.')
  }
} finally {
  await browser.close()
}
