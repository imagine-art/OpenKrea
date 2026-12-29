import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fixture } from './sound-fixture.mjs'

const mode = (page, id) => page.locator('.soundModes [data-sound-mode="' + id + '"]')
async function download(p, button) {
  const incoming = p.waitForEvent('download')
  await button.click()
  return readFile(await (await incoming).path())
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) ? route.continue() : route.abort(),
  )
  await page.addInitScript(
    (data) => {
      window.voices = []
      window.Worker = class {
        postMessage(job) {
          window.voices.push(job)
          const bytes = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))
          this.onmessage({ data: { blob: new Blob([bytes], { type: 'audio/wav' }) } })
        }
        terminate() {}
      }
    },
    (await fixture()).buffer.toString('base64'),
  )
})
for (const width of [1440, 390])
  test('voice examples, draft privacy, local take and mixer at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    await page.goto('./#audio')
    await expect(page.locator('.soundHeading h1')).toHaveText('Narration')
    const geometry = await page.locator('.soundSpace').evaluate((el) => {
      const rect = (selector) => el.querySelector(selector).getBoundingClientRect()
      return {
        cards: rect('.voiceCards').y,
        tabs: rect('#speech').y,
        tabHeight: rect('#speech').height,
        scriptHeight: rect('#voiceText').height,
      }
    })
    expect(geometry.tabHeight).toBe(40)
    expect(geometry.scriptHeight).toBe(60)
    expect(Math.abs(geometry.tabs - (width === 390 ? 236 : 214))).toBeLessThan(14)
    expect(Math.abs(geometry.cards - (width === 390 ? 358 : 346))).toBeLessThan(24)
    await expect(page.locator('.voiceCards article')).toHaveCount(4)
    const draft = page.locator('#voiceText')
    await draft.fill('My working draft')
    expect(await page.evaluate(() => window.voices)).toEqual([])
    await page.getByRole('button', { name: 'Preview Travel diary' }).click()
    await expect.poll(() => page.evaluate(() => window.voices.length)).toBe(1)
    await expect(draft).toHaveValue('My working draft')
    expect(await page.evaluate(() => window.voices[0].voice)).toBe('am_michael')
    await page.getByRole('button', { name: 'Use Workshop' }).click()
    await expect(page.locator('#localVoice')).toHaveValue('am_adam')
    await expect(draft).toHaveValue(/Fold the paper/)
    await page.locator('#makeSpeech').click()
    await expect(page.locator('#voiceProgress')).toHaveText('Ready to play')
    await page.locator('#keepSpeech').click()
    await expect(page.locator('#voiceProgress')).toHaveText('Saved in Files.')
    await page.locator('#mixSpeech').click()
    await expect(page.locator('.mixLanes')).toContainText('Voice selection')
    await page.getByLabel('Mix length').fill('2')
    await page.getByLabel('Mix length').press('Tab')
    await page.locator('.mixView [data-play]').click()
    await expect(page.getByLabel('Mix position')).not.toHaveValue('0')
    const mix = await download(page, page.getByRole('button', { name: 'Download mix WAV' }))
    expect(mix.readUInt32LE(40)).toBe(48000 * 2 * 2)
    expect(await page.locator('#desk').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
    await mode(page, 'voice').click()
    await expect(draft).toHaveValue(/Fold the paper/)
    await page.goto('./#files')
    await page.reload()
    await expect(page.locator('#filesList article')).toHaveCount(1)
    await expect(page.locator('#filesList article')).toContainText('Speech-')
  })
test('a voice example can stop before a worker finishes', async ({ page }) => {
  await page.goto('./#audio')
  await page.evaluate(() => {
    window.Worker = class {
      postMessage() {}
      terminate() {
        window.stopped = true
      }
    }
  })
  await page.getByRole('button', { name: 'Preview Kitchen story' }).click()
  await page.getByRole('button', { name: 'Stop preview' }).click()
  await expect(page.locator('#voiceProgress')).toContainText('Stopped')
  expect(await page.evaluate(() => window.stopped)).toBe(true)
  await expect(page.locator('#makeSpeech')).toBeEnabled()
})

test('offline effects preserve the original recording, selection bounds and Files export', async ({
  page: p,
}) => {
  await p.goto('./#speech')
  await mode(p, 'edit').click()
  await p.locator('#soundFile').setInputFiles(await fixture())
  const save = p.locator('#saveAudio')
  await expect(save).toBeEnabled()
  await p.locator('#startAt').fill('.2')
  await p.locator('#endAt').fill('.7')
  const original = await download(p, save)
  expect(original.readUInt32LE(40)).toBe(44100)
  await mode(p, 'effects').click()
  for (const effect of ['radio', 'echo', 'soft', 'clear']) {
    await p.locator('#audioEffect').selectOption(effect)
    const bytes = await download(p, save)
    expect(bytes.length).toBe(original.length)
    expect(bytes.equals(original)).toBe(false)
  }
  await p.locator('#effectMix').fill('0')
  expect((await download(p, save)).equals(original)).toBe(true)
  await mode(p, 'edit').click()
  expect((await download(p, save)).equals(original)).toBe(true)
  await p.locator('#storeAudio').click()
  await expect(p.locator('#soundStatus')).toHaveText('Saved in Files.')
  await p.locator('#sendAudioMix').click()
  await expect(p.locator('.mixLanes')).toContainText('0.50 s in mix')
  await p.goto('./#files')
  await expect(p.locator('#filesList article')).toContainText('Selection-')
})

test('changed narration is labelled and edits invalidate stale selection previews', async ({ page }) => {
  await page.goto('./#audio')
  await page.locator('#voiceText').fill('A bell at sunrise')
  await page.locator('#makeSpeech').click()
  await expect(page.locator('#voicePlayer')).toBeVisible()
  await page.locator('#voiceText').fill('A second take at sunset')
  await expect(page.locator('[data-earlier]')).toBeVisible()
  await page.locator('#voiceText').fill('A bell at sunrise')
  await expect(page.locator('[data-earlier]')).toBeHidden()
  await page.locator('#trimSpeech').click()
  await page.locator('#playEdit').click()
  await expect(page.locator('#audioResult')).toBeVisible()
  await page.locator('#gain').fill('20')
  await expect(page.locator('#audioResult')).toBeHidden()
  await page.locator('#endAt').fill('1000')
  await page.locator('#playEdit').click()
  await expect(page.locator('#soundStatus')).toContainText('inside the recording')
  await expect(page.locator('#audioResult')).toBeHidden()
})
