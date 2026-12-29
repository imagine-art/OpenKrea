import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { stereo } from '../src/tools/surround.js'
import { surroundFilm } from './surround-fixture.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const sound = (...channels) => ({
  numberOfChannels: channels.length,
  length: channels[0].length,
  getChannelData: (i) => Float32Array.from(channels[i]),
})
// The level of each channel in the middle of a rendered file.
async function levels(page, bytes) {
  return page.evaluate(async (encoded) => {
    const data = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    const audio = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(data.buffer)
    return Array.from({ length: audio.numberOfChannels }, (_, i) => {
      const part = audio.getChannelData(i).slice(9600, 19200)
      return Math.sqrt(part.reduce((sum, v) => sum + v * v, 0) / part.length)
    })
  }, bytes.toString('base64'))
}
async function expectSpeech(page, download) {
  const result = await levels(page, await readFile(await (await download).path()))
  expect(result).toHaveLength(2)
  // A center tone of 0.4 reaches both sides at 0.4 × 0.707, or 0.2 RMS.
  for (const level of result) expect(level).toBeCloseTo(0.2, 1)
}

test('surround channels reach the matching side without clipping', () => {
  const near = (sides, expected) =>
    sides.forEach((side, i) => side.forEach((v, j) => expect(v).toBeCloseTo(expected[i][j], 5)))
  const mono = sound([0.5])
  expect(stereo(mono)).toHaveLength(1)
  near(stereo(sound([0.1], [0.2])), [[0.1], [0.2]])
  const half = Math.SQRT1_2
  // Left, right, center, bass, back left, back right.
  near(stereo(sound([0.1], [0.2], [0.4], [1], [0.2], [0])), [
    [0.1 + 0.6 * half],
    [0.2 + 0.4 * half],
  ])
  near(stereo(sound([1, 0.5], [0, 0], [1, 0])), [
    [1, 0.5 / (1 + half)],
    [half / (1 + half), 0],
  ])
  expect(() => stereo(sound(...Array(9).fill([0])))).toThrow('9 channels')
})

test('Video Editor exports a 5.1 film with its center channel', async ({ page }) => {
  await page.goto('/#video-editor')
  await page.locator('.movieDesk input[type=file]').setInputFiles(surroundFilm)
  await expect(page.locator('.movieProps fieldset')).toBeEnabled()
  await page.locator('[name=format]').selectOption('webm')
  await page.locator('[data-export]').click()
  await expect(page.locator('.movieProps [role=status]')).toContainText(' MB', { timeout: 20000 })
  const download = page.waitForEvent('download')
  await page.locator('[data-download]').click()
  await expectSpeech(page, download)
})

test('Motion Studio keeps the center channel of an added recording', async ({ page }) => {
  await page.goto('/#motion-studio')
  await page.getByLabel('Audio recording', { exact: true }).setInputFiles(surroundFilm)
  await expect(page.locator('.motionAudio')).toContainText('surround.webm')
  const download = page.waitForEvent('download')
  await page.locator('[data-audio-wav]').click()
  await expectSpeech(page, download)
})

test('a workflow can trim a 5.1 clip', async ({ page }) => {
  await page.goto('/#graph?blank=1')
  await button(page, '+ Media').click()
  await button(page, '+ Video input').click()
  await page.locator('.graph-clip input[type=file]').setInputFiles(surroundFilm)
  await expect(page.locator('.graph-clip video')).toBeVisible()
  await button(page, 'Connect from Video input').click()
  await button(page, 'Add Trim clip').click()
  await page.locator('.graph-trim [name=from]').fill('0')
  await page.locator('.graph-trim [name=to]').fill('90')
  await button(page, 'Connect from Trim clip').click()
  await button(page, 'Add Video output').click()
  await button(page, 'Run graph').click()
  await expect(page.locator('.graph-videoOut video')).toBeVisible({ timeout: 20000 })
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 3')
})
