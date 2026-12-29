import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { Input, BufferSource, ALL_FORMATS } from 'mediabunny'
import { fixture } from './sound-fixture.mjs'

async function fetchBytes(page, action) {
  const ready = page.waitForEvent('download')
  await action.click()
  return readFile(await (await ready).path())
}

async function levels(page, bytes, marks) {
  return page.evaluate(
    async ({ encoded, marks }) => {
      const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
      const track = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(bytes.buffer)
      const data = track.getChannelData(0)
      return [
        track.duration,
        ...marks.map((t) => {
          const chunk = data.slice(
            Math.round(track.sampleRate * t),
            Math.round(track.sampleRate * (t + 0.08)),
          )
          return Math.sqrt(chunk.reduce((total, v) => total + v * v, 0) / chunk.length)
        }),
      ]
    },
    { encoded: bytes.toString('base64'), marks },
  )
}
async function start(p) {
  await p.goto('./#video')
  await p.locator('#sequenceStart').click()
  await p.locator('#assetGrid button').first().click()
  await p.locator('[data-time]').selectOption('1')
  await p.getByLabel('Resolution', { exact: true }).selectOption('360')
  await p.locator('.seqSound summary').click()
}

async function set(lane, label, value) {
  const input = lane.getByLabel('Audio ' + label)
  await input.fill(value)
  await input.press('Tab')
}

test('track fades survive a reload and shape the downloaded mix', async ({ page: p }) => {
  await start(p)
  const lane = p.locator('.seqSound .motionAudio').first()
  await lane.getByLabel('Audio recording').setInputFiles(await fixture())
  await expect(lane.locator('.laneWave canvas').first()).toBeAttached()
  await set(lane, 'in', '.1')
  await set(lane, 'out', '.8')
  await set(lane, 'fade in', '.2')
  await set(lane, 'fade out', '.2')
  await set(lane, 'fade out', '-1')
  await expect(lane.getByLabel('Audio fade out')).toHaveValue('0.2')
  await p.locator('[data-store]').click()
  await expect(p.locator('.seqFoot')).toContainText('Project saved')
  await p.reload()
  await p.locator('#sequenceRestore').click()
  await p.locator('.seqSound summary').click()
  await expect(lane.getByLabel('Audio fade in')).toHaveValue('0.2')
  await expect(lane.getByLabel('Audio fade out')).toHaveValue('0.2')
  await lane.screenshot({ path: test.info().outputPath('track-fades.png') })
  const wave = await fetchBytes(p, p.getByRole('button', { name: 'Download mix WAV' }))
  const [, first, middle, last] = await levels(p, wave, [0, 0.3, 0.62])
  expect(middle).toBeGreaterThan(0.15)
  expect(first).toBeLessThan(middle * 0.3)
  expect(last).toBeLessThan(middle * 0.3)
})

test('two sequence tracks keep levels and timing through a project restore, export, cut and color edit', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await start(p)
  const lanes = p.locator('.seqSound .motionAudio')
  for (const i of [0, 1]) {
    const lane = lanes.nth(i)
    await lane.getByLabel('Audio recording').setInputFiles(await fixture())
    await expect(lane.locator('.laneWave canvas').first()).toBeAttached()
    await set(lane, 'in', '.15')
    await set(lane, 'out', '.55')
    await set(lane, 'offset', i ? '.50' : '.10')
    await set(lane, 'volume', i ? '25' : '60')
  }
  await expect(p.locator('.seqSound summary')).toContainText('2 of 2 tracks')
  expect(await p.locator('.sequence').evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(
    true,
  )
  const status = p.locator('.seqFoot')
  await p.locator('[data-store]').click()
  await expect(status).toContainText('Project saved')
  await p.reload()
  await p.locator('#sequenceRestore').click()
  await p.locator('.seqSound summary').click()
  await expect(lanes.last().getByLabel('Audio offset')).toHaveValue('0.5')
  await expect(lanes.first().getByLabel('Audio volume')).toHaveValue('60')
  await p.locator('[data-play]').click()
  await expect(p.getByLabel('Sequence time')).not.toHaveValue('0')
  await expect(p.locator('[data-play]')).toHaveText('Play')
  const wave = await fetchBytes(p, p.getByRole('button', { name: 'Download mix WAV' }))
  expect(wave.toString('ascii', 0, 4)).toBe('RIFF')
  const times = [0.01, 0.25, 0.65, 0.91]
  const measurements = await levels(p, wave, times)
  expect(measurements[0]).toBe(1)
  expect(measurements[1]).toBe(0)
  expect(measurements[2]).toBeCloseTo(0.104, 2)
  expect(measurements[3]).toBeCloseTo(0.043, 2)
  expect(measurements[4]).toBe(0)
  await p.locator('[data-render]').click()
  await expect(status).toContainText('Ready', { timeout: 12000 })
  const video = await fetchBytes(p, p.locator('[data-get]'))
  const decoded = await levels(p, video, times)
  expect(decoded[0]).toBeCloseTo(1, 1)
  expect(decoded[1]).toBeLessThan(0.01)
  expect(decoded[2]).toBeGreaterThan(0.065)
  expect(decoded[3]).toBeGreaterThan(0.025)
  expect(decoded[3]).toBeLessThan(decoded[2] * 0.6)
  expect(decoded[4]).toBeLessThan(0.01)
  await p.locator('[data-edit]').click()
  const editor = p.locator('.movieProps [role=status]')
  await expect(editor).toContainText('Ready')
  await p.locator('[name=start]').fill('0.2')
  await p.locator('[name=end]').fill('0.8')
  await p.locator('[name=Saturation]').fill('0')
  await p.locator('[data-export]').click()
  await expect(editor).toContainText('Ready', { timeout: 12000 })
  const edited = await fetchBytes(p, p.locator('[data-download]'))
  const [duration, a, b] = await levels(p, edited, [0.1, 0.45])
  expect(duration).toBeCloseTo(0.6, 1)
  expect(a).toBeGreaterThan(0.055)
  expect(b).toBeGreaterThan(0.018)
  expect(b).toBeLessThan(a * 0.65)
})

test('sequence WAV includes both simultaneous lanes and muting video removes its audio stream', async ({
  page: p,
}) => {
  await start(p)
  for (const lane of await p.locator('.seqSound .motionAudio').all()) {
    await lane.getByLabel('Audio recording').setInputFiles(await fixture())
    await expect(lane).toContainText('sample.wav')
    await set(lane, 'volume', '30')
  }
  const mix = () => fetchBytes(p, p.getByRole('button', { name: 'Download mix WAV' }))
  const [, both] = await levels(p, await mix(), [0.25])
  await p.getByLabel('Track 1').getByText('Remove audio').click()
  const [, one] = await levels(p, await mix(), [0.25])
  expect(one).toBeGreaterThan(0.03)
  expect(both / one).toBeCloseTo(2, 2)
  await p.getByLabel('Include audio in video').uncheck()
  await expect(p.locator('.seqFoot')).toContainText('Silent video')
  await p.locator('[data-render]').click()
  await expect(p.locator('.seqFoot')).toContainText('Ready', { timeout: 12000 })
  const data = await fetchBytes(p, p.locator('[data-get]'))
  const input = new Input({ formats: ALL_FORMATS, source: new BufferSource(data) })
  expect(await input.getPrimaryAudioTrack()).toBeNull()
  expect(await input.getPrimaryVideoTrack()).toBeTruthy()
  input.dispose()
})
