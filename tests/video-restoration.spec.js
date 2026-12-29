import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { ArrayBufferTarget, Muxer } from 'webm-muxer'
import { Input, BufferSource, ALL_FORMATS } from 'mediabunny'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const field = (p, name) => p.locator('.movieProps [name="' + name + '"]')
const status = (p) => p.locator('.movieProps [role=status]')
const player = (p) => p.locator('[data-view-render]')

// A one-second, 24 fps cut. The first shot has a moving marker, a repeated
// frame and a test tone. The second shot is blue and silent.
async function clip(page, factor = 1) {
  const chunks = await page.evaluate(async (factor) => {
    const canvas = document.createElement('canvas')
    canvas.width = 160 * factor
    canvas.height = 96 * factor
    const g = canvas.getContext('2d')
    g.scale(factor, factor)
    const chunks = []
    let problem
    const capture = (track) => ({
      error: (e) => { problem = e },
      output(chunk, meta) {
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        const config = meta?.decoderConfig?.description
        chunks.push({ track, data: [...data], time: chunk.timestamp, type: chunk.type,
          config: config ? [...new Uint8Array(config)] : null })
      },
    })
    const video = new VideoEncoder(capture('video'))
    const audio = new AudioEncoder(capture('audio'))
    try {
      video.configure({ codec: 'vp8', width: canvas.width, height: canvas.height, framerate: 24, bitrate: 400000 })
      audio.configure({ codec: 'opus', sampleRate: 48000, numberOfChannels: 1, bitrate: 96000 })
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i < 12 ? '#d92434' : '#1726e0'
        g.fillRect(0, 0, 160, 96)
        g.fillStyle = '#f2faf0'
        g.fillRect((i === 5 ? 4 : i) * 5, 5, 20, 14)
        const frame = new VideoFrame(canvas, {
          timestamp: Math.round(i * 1e6 / 24), duration: Math.round(1e6 / 24),
        })
        video.encode(frame, { keyFrame: i % 12 === 0 })
        frame.close()
      }
      for (let i = 0; i < 50; i++) {
        const data = new Float32Array(960)
        if (i < 25) for (let j = 0; j < data.length; j++) data[j] = Math.sin(j * Math.PI / 48) / 3
        const pcm = new AudioData({
          data, format: 'f32', sampleRate: 48000, numberOfChannels: 1, numberOfFrames: 960, timestamp: i * 20000,
        })
        audio.encode(pcm)
        pcm.close()
      }
      await Promise.all([video.flush(), audio.flush()])
      if (problem) throw problem
      return chunks
    } finally {
      if (video.state !== 'closed') video.close()
      if (audio.state !== 'closed') audio.close()
    }
  }, factor)
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: 'V_VP8', width: 160 * factor, height: 96 * factor, frameRate: 24 },
    audio: { codec: 'A_OPUS', numberOfChannels: 1, sampleRate: 48000 },
  })
  const start = {}
  for (const chunk of chunks) {
    const { track, type, data, time, config } = chunk
    start[track] ??= time
    const add = track === 'video' ? 'addVideoChunkRaw' : 'addAudioChunkRaw'
    const meta = config ? { decoderConfig: { description: Uint8Array.from(config).buffer } } : undefined
    muxer[add](Uint8Array.from(data), type, time - start[track], meta)
  }
  muxer.finalize()
  return { name: 'two-shots.webm', mimeType: 'video/webm', buffer: Buffer.from(target.buffer) }
}

async function begin(p, route) {
  await p.goto('./#' + route)
  await p.getByLabel('Choose video', { exact: true }).setInputFiles(await clip(p))
  await expect(status(p)).toContainText('Ready')
}
async function download(p) {
  const next = p.waitForEvent('download')
  await button(p, 'Download').click()
  return readFile(await (await next).path())
}

test('video editor reopens the playhead, history and comparison and exports every edit without the divider', async ({ page: p }) => {
  await begin(p, 'video-editor')
  await p.getByLabel('Playhead', { exact: true }).fill('0.24')
  await expect(p.locator('.movieTransport output')).toContainText('0.24')
  await button(p, 'Set in').click()
  await field(p, 'end').fill('0.74')
  await field(p, 'ratio').selectOption('1')
  await field(p, 'scale').selectOption('2')
  await field(p, 'mute').check()
  await field(p, 'title').fill('NIGHT')
  await field(p, 'Brightness').fill('0')
  await p.getByLabel('Compare', { exact: true }).check()
  await p.getByLabel('Compare position').fill('68')
  await p.keyboard.press('Control+z')
  await expect(field(p, 'Brightness')).toHaveValue('100')
  await p.keyboard.press('Control+Shift+z')
  await expect(field(p, 'Brightness')).toHaveValue('0')
  await p.keyboard.press('Control+s')
  await expect(status(p)).toContainText('Draft saved')
  await p.reload()
  await button(p, 'Open saved draft').click()
  await expect(status(p)).toContainText('Ready')
  await expect(p.locator('.movieTransport output')).toContainText('0.24')
  await expect(p.getByLabel('Compare position')).toHaveValue('68')
  await button(p, 'Undo').click()
  await expect(field(p, 'Brightness')).toHaveValue('100')
  await button(p, 'Redo').click()
  await button(p, 'Render video').click()
  await expect(player(p)).toHaveJSProperty('videoWidth', 192)
  const pixels = await player(p).evaluate(async (video) => {
    await new Promise(resolve => {
      video.onseeked = resolve
      video.currentTime = 0.1
    })
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 192
    const g = canvas.getContext('2d')
    g.drawImage(video, 0, 0)
    const peak = (y, h) => Math.max(...g.getImageData(0, y, 192, h).data.filter((_, i) => i % 4 === 0))
    return [peak(50, 10), peak(148, 26)]
  })
  expect(pixels[0]).toBeLessThan(25)
  expect(pixels[1]).toBeGreaterThan(130)
  const input = new Input({ source: new BufferSource(await download(p)), formats: ALL_FORMATS })
  try {
    expect(await input.getPrimaryAudioTrack()).toBeNull()
    expect(await (await input.getPrimaryVideoTrack()).getDisplayHeight()).toBe(192)
    expect(await input.computeDuration()).toBeCloseTo(0.5, 1)
  } finally {
    input.dispose()
  }
})

test('scene cleanup, motion repair and slow loops keep each shot in sync with sound at phone width', async ({ page: p }) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await begin(p, 'video-enhancer')
  await field(p, 'start').fill('0.1')
  await field(p, 'end').fill('0.9')
  await field(p, 'scale').selectOption('1')
  await field(p, 'speed').selectOption('0.5')
  await field(p, 'repeats').selectOption('2')
  await field(p, 'restoration').selectOption('strong')
  await field(p, 'smoothing').selectOption('flow')
  await field(p, 'frameRate').selectOption('48')
  await p.locator('.movieDetail summary').click()
  await field(p, 'grain').fill('10')
  await button(p, 'Save draft').click()
  await expect(status(p)).toContainText('Draft saved')
  await p.reload()
  await button(p, 'Open saved draft').click()
  await expect(field(p, 'bridge')).toBeChecked()
  await expect(field(p, 'grain')).toBeVisible()
  await expect(p.locator('[data-restore-note]')).toContainText('3.20 s at 48 fps')
  await button(p, 'Render video').click()
  await expect(player(p)).toHaveJSProperty('videoWidth', 160, { timeout: 15000 })
  const result = await player(p).evaluate(async (video) => {
    const canvas = document.createElement('canvas')
    const g = canvas.getContext('2d')
    const data = await (await fetch(video.src)).arrayBuffer()
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(data)
    const levels = []
    for (const time of [0.3, 1.2, 1.9, 2.8]) {
      await new Promise(resolve => {
        video.onseeked = resolve
        video.currentTime = time
      })
      g.drawImage(video, 0, 0)
      const [r, , b] = g.getImageData(60, 50, 1, 1).data
      const samples = audio.getChannelData(0).subarray(48000 * time, 48000 * time + 960)
      levels.push({ r, b, peak: Math.max(...samples) })
    }
    return { levels, duration: video.duration, sound: audio.duration }
  })
  expect(result.duration).toBeCloseTo(3.2, 1)
  expect(result.sound).toBeCloseTo(3.2, 1)
  for (const [i, { r, b, peak }] of result.levels.entries()) {
    if (i % 2 === 0) {
      expect(r - b).toBeGreaterThan(120)
      expect(peak).toBeGreaterThan(0.1)
    } else {
      expect(b - r).toBeGreaterThan(120)
      expect(peak).toBeLessThan(0.01)
    }
  }
  const input = new Input({ source: new BufferSource(await download(p)), formats: ALL_FORMATS })
  try {
    const track = await input.getPrimaryVideoTrack()
    expect((await track.computePacketStats()).packetCount).toBe(154)
  } finally {
    input.dispose()
  }
  await button(p, 'Save video').click()
  await expect(status(p)).toContainText('Saved in Files')
  await button(p, 'Review 2× with fal · paid').click()
  await expect(button(p, 'Send paid request')).toBeDisabled()
  await expect(button(p, 'Set up fal')).toBeVisible()
})

test('cancel the built-in detail pass, then render a short AI-enhanced shot', async ({ page: p }) => {
  await begin(p, 'video-enhancer')
  await field(p, 'restoration').selectOption('ai')
  await p.locator('[data-export]').evaluate((button) => {
    button.click()
    document.querySelector('[data-cancel]').click()
  })
  await expect(status(p)).toContainText('cancelled')
  await expect(player(p)).toBeHidden()
  await field(p, 'end').fill('0.08')
  await button(p, 'Render video').click()
  await expect(player(p)).toHaveJSProperty('videoWidth', 320, { timeout: 18000 })
  await expect(player(p)).toHaveJSProperty('videoHeight', 192)
})

test('only the approved render is uploaded, then its saved ID resumes and the enlarged video keeps mute', async ({ page: p }) => {
  const origin = 'http://127.0.0.1:47431'
  const calls = []
  await p.addInitScript(origin => { window.__OPEN_STUDIO__ = { origin, token: 'restore-test' } }, origin)
  await p.route(origin + '/**', async route => {
    const req = route.request()
    if (req.url() === origin + '/status')
      return route.fulfill({ json: { providers: ['fal'], models: [], comfy: false } })
    const input = req.postDataJSON()
    calls.push(input)
    return route.fulfill({ json: input.action === 'submit'
      ? { requestId: 'restore-one' }
      : { status: 'COMPLETED', url: 'https://fal.media/restored.mp4' } })
  })
  await begin(p, 'video-enhancer')
  const enlarged = await clip(p, 2)
  await p.route('https://fal.media/restored.mp4', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, body: enlarged.buffer, contentType: 'video/webm',
  }))
  await field(p, 'scale').selectOption('1')
  await field(p, 'mute').check()
  await field(p, 'end').fill('0.94')
  await button(p, 'Render video').click()
  await expect(player(p)).toHaveJSProperty('videoWidth', 160)
  const edited = await download(p)
  await button(p, 'Review 2× with fal · paid').click()
  await expect(button(p, 'Send paid request')).toBeDisabled()
  await p.locator('.restoreProvider input').check()
  expect(calls).toHaveLength(0)
  await button(p, 'Send paid request').click()
  await expect(p.locator('.restoreProvider [role=status]')).toContainText('Submitted')
  expect(calls[0]).toMatchObject({ action: 'submit', kind: 'restore', rights: true, confirmed: true })
  expect(Buffer.from(calls[0].video.split(',')[1], 'base64').equals(edited)).toBe(true)
  await p.reload()
  await button(p, 'Check fal upscale').click()
  await button(p, 'Check status').click()
  await expect(p.locator('.restoreProvider [role=status]')).toContainText('Saved in Files', { timeout: 15000 })
  expect(calls).toHaveLength(2)
  expect(calls[1]).toMatchObject({ action: 'status', requestId: 'restore-one' })
  const next = p.waitForEvent('download')
  await button(p, 'Download finished clip').click()
  const input = new Input({ source: new BufferSource(await readFile(await (await next).path())), formats: ALL_FORMATS })
  try {
    expect(await input.getPrimaryAudioTrack()).toBeNull()
    expect(await (await input.getPrimaryVideoTrack()).getDisplayWidth()).toBe(320)
  } finally {
    input.dispose()
  }
})
