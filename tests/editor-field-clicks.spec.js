import { test, expect } from '@playwright/test'
import { fixture } from './sound-fixture.mjs'

test('a camera key takes the first press after typing a time', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceStart').click()
  await page.locator('#assetGrid button').nth(1).click()
  const panel = page.locator('[data-path]')
  await panel.locator('summary').click()
  await page.locator('[data-path-start]').click()
  await page.getByLabel('Sequence time').fill('0.5')
  await panel.locator('[data-path-add]').click()
  const keys = panel.locator('[data-path-keys] button')
  await expect(keys).toHaveCount(3)
  await panel.getByLabel('Time (s)').fill('0.65')
  await keys.first().click()
  await expect(keys.first()).toHaveAttribute('aria-pressed', 'true')
  await expect(keys.nth(1)).toHaveText('0.65 s')
})

// WebKit drops a click when the pressed button's text is replaced under it.
test('leaving a sound timing field keeps the sequence buttons untouched', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceStart').click()
  await page.locator('#assetGrid button').first().click()
  await page.locator('.seqSound summary').click()
  const lane = page.locator('.seqSound .motionAudio').first()
  await lane.getByLabel('Audio recording').setInputFiles(await fixture())
  await expect(lane.locator('.laneWave canvas').first()).toBeAttached()
  await lane.getByLabel('Audio offset').fill('.2')
  await page.evaluate(() => {
    window.rewrites = []
    for (const selector of ['[data-play]', '[data-add-audio]', '.seqSound summary']) {
      const element = document.querySelector(selector)
      new MutationObserver(() => window.rewrites.push(selector))
        .observe(element, { childList: true, subtree: true })
    }
  })
  await lane.getByLabel('Audio offset').press('Tab')
  expect(await page.evaluate(() => window.rewrites)).toEqual([])
})
