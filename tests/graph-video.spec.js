import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { ArrayBufferTarget, Muxer } from 'webm-muxer'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const card = (p, type) => p.locator('.drawflow-node.graph-' + type)
async function add(p, name) {
  await button(p, '+ Media').click()
  await button(p, '+ ' + name).click()
}
async function after(p, source, target) {
  await button(p, 'Connect from ' + source).click()
  await button(p, 'Add ' + target).click()
}
// Percent-based cuts need a known timeline. Live canvas capture can delay or
// drop frames on a busy machine. Keep that input path in the phone test below.
async function timedFixture(p) {
  const chunks = await p.evaluate(async () => {
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 96
    const g = c.getContext('2d')
    const chunks = []
    let error
    const encoder = new VideoEncoder({
      output(chunk) {
        const data = new Uint8Array(chunk.byteLength)
        chunk.copyTo(data)
        chunks.push({ bytes: [...data], type: chunk.type, time: chunk.timestamp })
      },
      error(reason) {
        error = reason
      },
    })
    try {
      encoder.configure({ codec: 'vp8', width: 160, height: 96, framerate: 24, bitrate: 350000 })
      for (let i = 0; i <= 36; i++) {
        g.fillStyle = i < 18 ? '#d23123' : '#164dd9'
        g.fillRect(0, 0, 160, 96)
        g.fillStyle = 'white'
        g.fillRect(i * 4, 6, 15, 10)
        const frame = new VideoFrame(c, {
          timestamp: Math.round((i * 1e6) / 24),
          duration: Math.round(1e6 / 24),
        })
        try {
          encoder.encode(frame, { keyFrame: i % 18 === 0 })
        } finally {
          frame.close()
        }
      }
      await encoder.flush()
      if (error) throw error
      return chunks
    } finally {
      if (encoder.state !== 'closed') encoder.close()
    }
  })
  expect(chunks).toHaveLength(37)
  expect(chunks[18]).toMatchObject({ type: 'key', time: 750000 })
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: 'V_VP8', width: 160, height: 96, frameRate: 24 },
  })
  for (const { bytes, type, time } of chunks)
    muxer.addVideoChunkRaw(Uint8Array.from(bytes), type, time)
  muxer.finalize()
  return { name: 'private-scene.webm', mimeType: 'video/webm', buffer: Buffer.from(target.buffer) }
}

async function fixture(p, width = 160, height = 96) {
  // The silent test clip has a red first half, a blue second half and small moving markers.
  const bytes = await p.evaluate(async ([width, height]) => {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    const g = c.getContext('2d')
    const stream = c.captureStream(24)
    const rec = new MediaRecorder(stream, { mimeType: 'video/webm' })
    const chunks = []
    rec.ondataavailable = (e) => chunks.push(e.data)
    const stopped = new Promise((resolve) => (rec.onstop = resolve))
    rec.start()
    try {
      for (let i = 0; i < 24; i++) {
        g.fillStyle = i < 12 ? '#d23123' : '#164dd9'
        g.fillRect(0, 0, width, height)
        g.fillStyle = 'white'
        g.fillRect(i * 5, 6, 15, 10)
        await new Promise((resolve) => setTimeout(resolve, 64))
      }
      rec.stop()
      await stopped
      return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
    } finally {
      stream.getTracks().forEach((t) => t.stop())
    }
  }, [width, height])
  return { name: 'private-scene.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) }
}
function sound() {
  const frames = 48000 * 8
  const b = Buffer.alloc(44 + frames * 2)
  b.write('RIFF')
  b.writeUInt32LE(b.length - 8, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(1, 22)
  b.writeUInt32LE(48000, 24)
  b.writeUInt32LE(96000, 28)
  b.writeUInt16LE(2, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(frames * 2, 40)
  for (let i = 0; i < frames; i++)
    b.writeInt16LE(Math.round(5200 * Math.sin((i * 2 * Math.PI * 440) / 48000)), 44 + i * 2)
  return { name: 'test-tone.wav', mimeType: 'audio/wav', buffer: b }
}

async function playback(video, width = 160, height = 96) {
  await expect(video).toHaveJSProperty('videoWidth', width)
  await expect(video).toHaveJSProperty('videoHeight', height)
  return video.evaluate(async (player) => {
    const c = document.createElement('canvas')
    c.width = player.videoWidth
    c.height = player.videoHeight
    const g = c.getContext('2d', { willReadFrequently: true })
    const bytes = await (await fetch(player.src)).arrayBuffer()
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes)
    const pcm = audio.getChannelData(0)
    const level = (position) => {
      const sample = pcm.subarray(
        Math.floor(position * pcm.length),
        Math.floor((position + 0.04) * pcm.length),
      )
      return Math.sqrt(sample.reduce((sum, x) => sum + x * x, 0) / sample.length)
    }
    const colors = []
    for (const time of [0.12, 0.48, 0.88]) {
      await new Promise((resolve) => {
        player.onseeked = resolve
        player.currentTime = time * player.duration
      })
      g.drawImage(player, 0, 0)
      colors.push([...g.getImageData(80, 48, 1, 1).data])
    }
    return {
      duration: player.duration,
      sound: audio.duration,
      loud: level(0.1),
      quiet: level(0.59),
      colors,
    }
  })
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (r) =>
    r.request().url().startsWith(baseURL) ? r.continue() : r.abort(),
  )
})
test('trim and stitch keep sound in the right section, export a frame and omit private clips from apps', async ({
  page: p,
}) => {
  test.setTimeout(85000)
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.goto('./#graph?blank=1')
  const clip = await timedFixture(p)
  await add(p, 'Video input')
  await p.getByLabel('Choose video', { exact: true }).setInputFiles(clip)
  await expect(card(p, 'clip').locator('video')).toHaveJSProperty('videoWidth', 160)
  const source = await card(p, 'clip')
    .locator('video')
    .evaluate(async (player) => {
      const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
      const colors = []
      for (const time of [0.4, 1.2]) {
        await new Promise((resolve) => {
          player.onseeked = resolve
          player.currentTime = time
        })
        g.drawImage(player, 0, 0)
        colors.push([...g.getImageData(80, 48, 1, 1).data])
      }
      return { duration: player.duration, colors }
    })
  expect(source.duration).toBeCloseTo(1.5, 1)
  expect(source.colors[0][0]).toBeGreaterThan(160)
  expect(source.colors[1][2]).toBeGreaterThan(160)
  await after(p, 'Video input', 'Set soundtrack')
  await add(p, 'Audio input')
  await p.getByLabel('Choose sound').setInputFiles(sound())
  await expect(card(p, 'recording').locator('audio')).toBeVisible()
  await button(p, 'Connect from Audio input').click()
  await p
    .getByRole('dialog')
    .getByText(/Set soundtrack · input 2/)
    .click()
  await after(p, 'Set soundtrack', 'Trim clip')
  const trim = card(p, 'trim')
  await trim.locator('[name=to]').fill('100')
  await trim.locator('[name=from]').fill('60')
  await after(p, 'Trim clip', 'Stitch clips')
  await button(p, 'Connect from Video input').click()
  await p
    .getByRole('dialog')
    .getByText(/Stitch clips · input 2/)
    .click()
  await after(p, 'Stitch clips', 'Video output')
  await after(p, 'Stitch clips', 'Extract frame')
  await after(p, 'Extract frame', 'Image output')
  await button(p, 'Save graph').click()
  await expect(p.locator('#toast')).toContainText('Graph saved')
  await p.reload()
  await button(p, 'Restore').click()
  await expect(trim.locator('[name=from]')).toHaveValue('60')
  await expect(card(p, 'clip').locator('video')).toHaveJSProperty('videoWidth', 160)
  await button(p, 'Run graph').click()
  await expect(p.locator('.graphDesk [role=status]')).toContainText('Rendered 8', {
    timeout: 19000,
  })
  const base = await card(p, 'mux')
    .locator('video')
    .evaluate((el) => el.duration)
  const result = await playback(card(p, 'videoOut').locator('video'))
  expect(result.duration).toBeCloseTo(1.4 * base, 1)
  expect(result.sound).toBeCloseTo(result.duration, 1)
  expect(result.loud).toBeGreaterThan(0.05)
  expect(result.quiet).toBeLessThan(0.005)
  expect(result.colors[0][2]).toBeGreaterThan(160)
  expect(result.colors[1][0]).toBeGreaterThan(160)
  expect(result.colors[2][2]).toBeGreaterThan(160)
  const still = card(p, 'frame').locator('canvas')
  await expect(still).toHaveJSProperty('width', 160)
  expect(
    await still.evaluate((c) => c.getContext('2d').getImageData(80, 48, 1, 1).data[2]),
  ).toBeGreaterThan(160)
  await button(p, 'Save as app').click()
  const next = p.waitForEvent('download')
  await button(p, 'Export app').click()
  const data = await readFile(await (await next).path(), 'utf8')
  expect(data).not.toMatch(/private-scene|data:video|data:audio|test-tone|"sound"\s*:|"video"\s*:/)
  expect(JSON.parse(data).entries.find((n) => n.type === 'trim')).toMatchObject({
    from: 60,
    to: 100,
  })
  await button(p, 'Run app').click()
  await expect(p.locator('.appOutput')).toContainText('Choose a clip')
  await p.getByLabel('Choose video', { exact: true }).setInputFiles(clip)
  await p.getByLabel('Choose sound').setInputFiles(sound())
  await expect(p.locator('.appInputs video')).toHaveJSProperty('videoWidth', 160)
  await expect(p.locator('.appInputs audio')).toBeVisible()
  await button(p, 'Run app').click()
  await expect(p.locator('.appOutput video')).toHaveJSProperty('videoWidth', 160, {
    timeout: 19000,
  })
  const rendered = p.locator('.appOutput canvas')
  await expect(rendered).toHaveJSProperty('width', 160)
  await expect(rendered).toHaveJSProperty('height', 96)
  expect(
    await rendered.evaluate((c) => c.getContext('2d').getImageData(80, 48, 1, 1).data[2]),
  ).toBeGreaterThan(160)
  const png = p.waitForEvent('download')
  await button(p, 'Download PNG').click()
  const bytes = await readFile(await (await png).path())
  expect(
    bytes.equals(
      Buffer.from(await rendered.evaluate((c) => c.toDataURL().split(',')[1]), 'base64'),
    ),
  ).toBe(true)
})
test('phone clip graph rejects an empty trim, requires valid video and recovers for frame export', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('./#graph?blank=1')
  await add(p, 'Video input')
  await after(p, 'Video input', 'Trim clip')
  await after(p, 'Trim clip', 'Extract frame')
  await after(p, 'Extract frame', 'Image output')
  const status = p.locator('.graphDesk [role=status]')
  const trim = card(p, 'trim')
  await trim.locator('[name=from]').fill('54')
  await button(p, 'Run graph').click()
  await expect(status).toContainText('Set a trim start before')
  await trim.locator('[name=from]').fill('0')
  await button(p, 'Run graph').click()
  await expect(status).toContainText('Choose a clip')
  await p
    .getByLabel('Choose video', { exact: true })
    .setInputFiles({ name: 'wrong.txt', mimeType: 'text/plain', buffer: Buffer.from('bad') })
  await expect(status).toContainText('Choose an MP4 or WebM')
  await p.getByLabel('Choose video', { exact: true }).setInputFiles(await fixture(p))
  await expect(card(p, 'clip').locator('video')).toHaveJSProperty('videoWidth', 160)
  await button(p, 'Run graph').click()
  await expect(status).toContainText('Rendered 4', { timeout: 10000 })
  await button(p, 'Save image').click()
  await expect(p.locator('#filesList article img')).toHaveJSProperty('naturalWidth', 160)
})
for (const [width, height] of [[161, 96], [160, 97]]) {
  test(`set soundtrack exports MP4 from a ${width} by ${height} clip`, async ({ page: p }) => {
    await p.goto('./#graph?blank=1')
    // Chromium on Linux has no AAC encoder, which every MP4 soundtrack needs.
    const aac = await p.evaluate(async () => (await AudioEncoder.isConfigSupported(
      { codec: 'mp4a.40.2', sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 })).supported)
    test.skip(!aac, 'This browser cannot encode AAC.')
    await add(p, 'Video input')
    await p.getByLabel('Choose video', { exact: true }).setInputFiles(await fixture(p, width, height))
    await expect(card(p, 'clip').locator('video')).toHaveJSProperty('videoWidth', width)
    await after(p, 'Video input', 'Set soundtrack')
    await add(p, 'Audio input')
    await p.getByLabel('Choose sound').setInputFiles(sound())
    await expect(card(p, 'recording').locator('audio')).toBeVisible()
    await button(p, 'Connect from Audio input').click()
    await p.getByRole('dialog').getByText(/Set soundtrack · input 2/).click()
    await card(p, 'mux').locator('select').selectOption('MP4')
    await after(p, 'Set soundtrack', 'Video output')
    await button(p, 'Run graph').click()
    await expect(p.locator('.graphDesk [role=status]')).toContainText('Rendered', { timeout: 19000 })
    const output = card(p, 'videoOut').locator('video')
    const result = await playback(output, width + (width % 2), height + (height % 2))
    expect(result.loud).toBeGreaterThan(0.05)
    expect(result.colors[0][0]).toBeGreaterThan(160)
  })
}
