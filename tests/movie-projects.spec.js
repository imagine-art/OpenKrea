import { test, expect } from '@playwright/test'
import { sample } from './video-playback.mjs'

const button = (p, name) => p.getByRole('button', { name, exact: true })
const status = (p) => p.locator('.movieProps [role=status]')
const field = (p, name) => p.locator('[name="' + name + '"]')

async function upload(p) {
  const blob = await sample(p)
  await p
    .getByLabel('Choose video', { exact: true })
    .setInputFiles({
      name: 'sample.mp4',
      mimeType: 'video/mp4',
      buffer: Buffer.from(blob.split(',')[1], 'base64'),
    })
  await expect(status(p)).toContainText('Ready')
}

for (const width of [1440, 390])
  for (const route of ['video-editor', 'video-enhancer'])
    test(route + ' picker and saved draft at ' + width, async ({ page: p }) => {
      const phone = width === 390
      await p.setViewportSize({ width, height: phone ? 844 : 900 })
      await p.goto('./#' + route)
      const picker = p.locator('.movieWelcome')
      await expect(picker).toBeVisible()
      await p.evaluate(() => document.fonts.ready)
      await expect(picker.locator('.intro')).toBeVisible()
      const bounds = await picker.locator('.intro').boundingBox()
      expect(Math.abs(bounds.x - (phone ? 39 : 694))).toBeLessThan(3)
      // The enhancer card is taller by its ImagineArt row.
      const [y, height] = route === 'video-enhancer'
        ? phone ? [188, 562] : [147, 606]
        : phone ? [286, 464] : [182, 536]
      expect(Math.abs(bounds.y - y)).toBeLessThan(3)
      expect(bounds.width).toBe(phone ? 312 : 384)
      // Layout is fractional across browsers. Keep a pixel-scale tolerance like x/y.
      expect(Math.abs(bounds.height - height)).toBeLessThan(3)
      await button(p, 'Select asset').click()
      const modal = p.getByRole('dialog', { name: 'Video sources' })
      await expect(modal).toContainText('No saved clips')
      await button(p, 'Close').click()
      await upload(p)
      expect(await p.locator('#desk').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      await p.locator('[aria-label=Playhead]').fill('0.24')
      await expect(p.locator('.movieTransport output')).toContainText('0.24')
      await button(p, 'Forward one frame').click()
      await expect(p.locator('.movieTransport output')).toContainText('0.28')
      await button(p, 'Back one frame').click()
      await expect(p.locator('.movieTransport output')).toContainText('0.24')
      await button(p, 'Set in').click()
      await field(p, 'end').fill('.48')
      await field(p, 'ratio').selectOption('1')
      await field(p, 'title').fill('Dusk')
      await field(p, 'Brightness').fill('0')
      await button(p, 'Undo').click()
      await expect(field(p, 'Brightness')).toHaveValue('100')
      await button(p, 'Redo').click()
      await expect(field(p, 'Brightness')).toHaveValue('0')
      await button(p, 'Reset').click()
      await expect(field(p, 'title')).toHaveValue('')
      await button(p, 'Undo').click()
      await expect(field(p, 'title')).toHaveValue('Dusk')
      await button(p, 'Save draft').click()
      await expect(status(p)).toContainText('Draft saved')
      await p.reload()
      await button(p, 'Open saved draft').click()
      await expect(status(p)).toContainText('Ready')
      await expect(field(p, 'title')).toHaveValue('Dusk')
      await expect(field(p, 'ratio')).toHaveValue('1')
      await expect(field(p, 'start')).toHaveValue('0.24')
      await expect(field(p, 'end')).toHaveValue(/0?\.48/)
      await expect(p.locator('.movieTransport output')).toContainText('0.24')
      await expect(field(p, 'Brightness')).toHaveValue('0')
      await p.getByLabel('Compare', { exact: true }).check()
      await p.getByLabel('Compare position').fill('75')
      const samplePixel = (c) => {
        const value = (x) =>
          c
            .getContext('2d')
            .getImageData(c.width * x, c.height / 2, 1, 1)
            .data.slice(0, 3)
            .reduce((a, b) => a + b)
        return [value(0.2), value(0.85)]
      }
      const split = await p.locator('.movieWork canvas').evaluate(samplePixel)
      expect(split[0]).toBeGreaterThan(20)
      expect(split[1]).toBe(0)
      await button(p, 'Save frame').click()
      await expect(p.locator('#toast')).toContainText('Frame saved')
      await p.goto('./#files')
      const frame = p.locator('#filesList article img')
      await expect(frame).toBeVisible()
      const color = await frame.evaluate(async (img) => {
        await img.decode()
        const c = document.createElement('canvas')
        const g = c.getContext('2d')
        g.drawImage(img, 0, 0, 300, 150)
        return [...g.getImageData(60, 75, 1, 1).data]
      })
      expect(color).toEqual([0, 0, 0, 255])
    })
test('dragging in a file opens an editable copy and a rendered clip survives deleting its draft', async ({
  page: p,
}) => {
  await p.goto('./#video-editor')
  const data = await sample(p)
  await p.locator('.movieWelcome').evaluate(async (el, url) => {
    const bytes = await (await fetch(url)).blob()
    const transfer = new DataTransfer()
    transfer.items.add(new File([bytes], 'clip.mp4', { type: 'video/mp4' }))
    el.dispatchEvent(
      new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true }),
    )
  }, data)
  await expect(status(p)).toContainText('Ready')
  await button(p, 'Save draft').click()
  await expect(status(p)).toContainText('Draft saved')
  await button(p, 'Render video').click()
  await expect(button(p, 'Save video')).toBeVisible({ timeout: 12000 })
  await button(p, 'Save video').click()
  await expect(status(p)).toContainText('Saved in Files')
  await p.reload()
  await button(p, 'Select asset').click()
  p.once('dialog', (dialog) => dialog.accept())
  await button(p, 'Delete draft').click()
  await expect(button(p, 'Open saved draft')).toHaveCount(0)
  await p
    .getByRole('dialog')
    .getByRole('button', { name: /^OpenKrea-.*webm/ })
    .click()
  await expect(status(p)).toContainText('Ready')
})

test('frame filters can be compared, bypassed, saved, reopened and undone', async ({ page: p }) => {
  await p.goto('./#video-enhancer')
  await upload(p)
  await p.locator('.movieDetail summary').click()
  const frame = () => p.locator('.movieWork canvas').evaluate((c) => c.toDataURL())
  const original = await frame()
  await field(p, 'grain').fill('50')
  const grain = await frame()
  expect(grain === original).toBe(false)
  await field(p, 'softness').fill('80')
  await field(p, 'sharpness').fill('85')
  const adjusted = await frame()
  await field(p, 'detail').uncheck()
  expect((await frame()) === original).toBe(true)
  await button(p, 'Undo').click()
  expect((await frame()) === adjusted).toBe(true)
  await button(p, 'Save draft').click()
  await expect(status(p)).toContainText('Draft saved')
  await p.reload()
  await button(p, 'Open saved draft').click()
  await expect(status(p)).toContainText('Ready')
  await expect(field(p, 'grain')).toHaveValue('50')
  await expect(field(p, 'softness')).toHaveValue('80')
  await expect(field(p, 'sharpness')).toHaveValue('85')
  await expect(field(p, 'detail')).toBeChecked()
  expect((await frame()) === adjusted).toBe(true)
})
