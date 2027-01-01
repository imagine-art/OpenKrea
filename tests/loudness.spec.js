import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fixture } from './sound-fixture.mjs'
import { measure } from '../src/tools/loudness.js'

const button = (root, name) => root.getByRole('button', { name, exact: true })
const mode = (page, id) => page.locator('.soundModes [data-sound-mode="' + id + '"]')
async function download(page, trigger) {
  const job = page.waitForEvent('download')
  await trigger.click()
  return readFile(await (await job).path())
}
function level(bytes) {
  const count = bytes.readUInt16LE(22)
  const length = (bytes.length - 44) / 2 / count
  return measure(Array.from({ length: count }, (_, c) =>
    Float32Array.from({ length }, (_, i) => bytes.readInt16LE(44 + 2 * (i * count + c)) / 32767)), bytes.readUInt32LE(24))
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => route.request().url().startsWith(baseURL)
    ? route.continue() : route.abort())
})

for (const width of [390, 1440]) test('a selection is checked, matched and restored from a draft at ' + width, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 })
  await page.goto('./#audio')
  await mode(page, 'edit').click()
  await page.locator('#soundFile').setInputFiles(await fixture())
  const status = page.locator('#soundStatus')
  await page.locator('#checkLoudness').click()
  await expect(status).toContainText(/Loudness −\d+\.\d LUFS · peak −\d+\.\d dBTP/)
  const original = level(await download(page, page.locator('#saveAudio')))
  await page.locator('#loudness').selectOption('podcast')
  await expect(page.locator('#gain')).toBeDisabled()
  const matched = await download(page, page.locator('#saveAudio'))
  await expect(status).toContainText('→ −16.0 LUFS')
  expect(Math.abs(original.loudness + 16)).toBeGreaterThan(0.5)
  expect(level(matched).loudness).toBeCloseTo(-16, 0)
  expect(level(matched).peak).toBeLessThanOrEqual(-0.9)
  await button(page.locator('.editView'), 'Save draft').click()
  await expect(status).toContainText('Saved draft')
  await page.reload()
  await mode(page, 'edit').click()
  await button(page.locator('.editView'), 'Reopen draft').click()
  await expect(page.locator('#loudness')).toHaveValue('podcast')
  await expect(page.locator('#gain')).toBeDisabled()
  expect((await download(page, page.locator('#saveAudio'))).equals(matched)).toBe(true)
  expect(await page.locator('#desk').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('a very short selection explains why it cannot be matched', async ({ page }) => {
  await page.goto('./#audio')
  await mode(page, 'edit').click()
  await page.locator('#soundFile').setInputFiles(await fixture())
  await expect(page.locator('#saveAudio')).toBeEnabled()
  await page.locator('#loudness').selectOption('streaming')
  await page.locator('#endAt').fill('0.09')
  await page.locator('#saveAudio').click()
  await expect(page.locator('#soundStatus')).toContainText('at least 0.4 seconds')
})

test('a mix is matched as a whole in its WAV and in Files', async ({ page }) => {
  await page.goto('./#audio')
  await mode(page, 'mix').click()
  const mix = page.locator('.mixView')
  for (const lane of await mix.locator('.motionAudio').all()) {
    await lane.getByLabel('Audio recording').setInputFiles(await fixture())
    await expect(lane.locator('.laneWave canvas').first()).toBeAttached()
  }
  await page.getByLabel('Mix length').fill('2')
  await page.getByLabel('Mix length').press('Tab')
  const before = level(await download(page, button(mix, 'Download mix WAV')))
  await mix.getByLabel('Mix loudness').selectOption('broadcast')
  const after = level(await download(page, button(mix, 'Download mix WAV')))
  expect(before.loudness).toBeGreaterThan(-20)
  expect(after.loudness).toBeCloseTo(-23, 0)
  await button(mix, 'Save mix to Files').click()
  await expect(mix.locator('[role=status]').first()).toContainText('Saved mix in Files. Loudness')
})

test('a sequence keeps its loudness choice and renders the video with it', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceStart').click()
  await page.locator('#assetGrid button').first().click()
  await page.locator('[data-time]').selectOption('1')
  await page.getByLabel('Resolution', { exact: true }).selectOption('360')
  await page.locator('.seqSound summary').click()
  const lane = page.locator('.seqSound .motionAudio').first()
  await lane.getByLabel('Audio recording').setInputFiles(await fixture())
  await expect(lane.locator('.laneWave canvas').first()).toBeAttached()
  await page.getByLabel('Mix loudness').selectOption('broadcast')
  await page.locator('[data-store]').click()
  const status = page.locator('.seqFoot')
  await expect(status).toContainText('Project saved')
  await page.reload()
  await page.locator('#sequenceRestore').click()
  await page.locator('.seqSound summary').click()
  await expect(page.getByLabel('Mix loudness')).toHaveValue('broadcast')
  await page.locator('[data-render]').click()
  await expect(status).toContainText('Ready', { timeout: 12000 })
  const video = await download(page, page.locator('[data-get]'))
  const sound = await page.evaluate(async (encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const track = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(bytes.buffer)
    return Array.from(track.getChannelData(0))
  }, video.toString('base64'))
  expect(Math.abs(measure([Float32Array.from(sound)], 48000).loudness + 23)).toBeLessThan(1)
})
