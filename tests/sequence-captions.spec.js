import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function seek(page, value) {
  await page.locator('.seqTransport input').evaluate((el, time) => {
    el.value = String(time)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }, value)
}

test('timed SRT captions import, edit across a cut, undo, restore and export', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceDemo').click()
  await expect(page.locator('.seqStrip button')).toHaveCount(3)
  await page.getByLabel('Resolution', { exact: true }).selectOption('360')
  await page.locator('.seqCaptions summary').click()
  const preview = page.getByLabel('Sequence preview')
  await seek(page, 3.5)
  const cutBaseline = await preview.evaluate((canvas) => canvas.toDataURL())
  await seek(page, 0.5)
  const baseline = await preview.evaluate((canvas) => canvas.toDataURL())
  await page.getByRole('button', { name: 'Add caption' }).click()
  await expect(page.locator('.seqCaption')).toHaveCount(1)
  await page.getByLabel('Caption 1 text').fill('Kept line')
  const badSrt = '1\n00:00:00,000 --> 00:00:02,000\nBad\n\n2\n00:00:08,000 --> 00:00:12,000\nOut'
  await page.locator('[data-import-captions]').setInputFiles({
    name: 'bad.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from(badSrt),
  })
  await expect(page.locator('.seqFoot')).toContainText('Cue 2 ends outside the movie')
  await expect(page.locator('.seqCaption')).toHaveCount(1)
  await expect(page.getByLabel('Caption 1 text')).toHaveValue('Kept line')
  const goodSrt =
    '1\r\n00:00:00,500 --> 00:00:04,000\r\nMorning light\r\nsecond line\r\n\r\n' +
    '2\r\n00:00:06,000 --> 00:00:08,500\r\nLast line\r\n'
  await page.locator('[data-import-captions]').setInputFiles({
    name: 'captions.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from(goodSrt),
  })
  await expect(page.locator('.seqFoot')).toContainText('Imported 2 captions')
  await expect(page.locator('.seqCaption')).toHaveCount(2)
  await expect(page.getByLabel('Caption 1 text')).toHaveValue('Morning light\nsecond line')
  await seek(page, 0.5)
  expect(await preview.evaluate((canvas) => canvas.toDataURL())).not.toBe(baseline)
  await seek(page, 3.5)
  expect(await preview.evaluate((canvas) => canvas.toDataURL())).not.toBe(cutBaseline)
  await page.getByLabel('Caption 1 end').fill('4.5')
  await page.getByLabel('Caption 1 end').press('Tab')
  await page.getByLabel('Caption 1 end').fill('12')
  await page.getByLabel('Caption 1 end').press('Tab')
  await expect(page.locator('.seqFoot')).toContainText('Caption 1 must start before it ends and stay inside the movie')
  await expect(page.getByLabel('Caption 1 end')).toHaveValue('4.5')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByLabel('Caption 1 end')).toHaveValue('4')
  await page.getByRole('button', { name: 'Redo' }).click()
  await expect(page.getByLabel('Caption 1 end')).toHaveValue('4.5')
  await page.locator('[data-store]').click()
  await expect(page.locator('.seqFoot')).toContainText('Project saved')
  await page.reload()
  await page.locator('#sequenceRestore').click()
  await page.locator('.seqCaptions summary').click()
  await expect(page.locator('.seqCaption')).toHaveCount(2)
  await expect(page.getByLabel('Caption 1 text')).toHaveValue('Morning light\nsecond line')
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SRT' }).click()
  const download = await pending
  expect(download.suggestedFilename()).toMatch(/\.srt$/)
  const saved = await readFile(await download.path(), 'utf8')
  expect(saved).toContain('00:00:00,500 --> 00:00:04,500')
  expect(saved).toContain('Morning light\nsecond line')
  expect(saved).toContain('2\n00:00:06,000 --> 00:00:08,500\nLast line')
})

test('timed captions appear in the rendered video', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceDemo').click()
  await expect(page.locator('.seqStrip button')).toHaveCount(3)
  await page.locator('[data-delete]').click()
  await page.locator('[data-delete]').click()
  await expect(page.locator('.seqStrip button')).toHaveCount(1)
  await page.locator('[data-time]').selectOption('1')
  await page.getByLabel('Resolution', { exact: true }).selectOption('360')
  const render = async () => {
    await page.locator('[data-render]').click()
    await expect(page.locator('.seqFoot')).toContainText('Ready', { timeout: 15000 })
    const pending = page.waitForEvent('download')
    await page.locator('[data-get]').click()
    return readFile(await (await pending).path())
  }
  const plain = await render()
  await page.locator('.seqCaptions summary').click()
  await page.locator('[data-import-captions]').setInputFiles({
    name: 'caption.srt',
    mimeType: 'text/plain',
    buffer: Buffer.from('1\n00:00:00,000 --> 00:00:01,000\nRendered caption\n'),
  })
  await expect(page.locator('.seqCaption')).toHaveCount(1)
  const captioned = await render()
  const result = await page.evaluate(
    async ({ plain, captioned }) => {
      async function frame(encoded) {
        const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
        const url = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
        const video = document.createElement('video')
        video.muted = true
        video.preload = 'auto'
        video.src = url
        await new Promise((resolve, reject) => {
          video.onloadeddata = resolve
          video.onerror = () => reject(new Error('Could not load the rendered video.'))
          video.load()
        })
        await new Promise((resolve, reject) => {
          video.onseeked = resolve
          video.onerror = () => reject(new Error('Could not seek the rendered video.'))
          video.currentTime = 0.5
        })
        const canvas = document.createElement('canvas')
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        const context = canvas.getContext('2d')
        context.drawImage(video, 0, 0)
        const top = Math.floor(canvas.height * 0.78)
        const pixels = context.getImageData(0, top, canvas.width, canvas.height - top).data
        URL.revokeObjectURL(url)
        return { width: canvas.width, height: canvas.height, pixels }
      }
      const [a, b] = await Promise.all([frame(plain), frame(captioned)])
      let changed = 0
      for (let i = 0; i < a.pixels.length; i += 4) {
        const one = 0.2126 * a.pixels[i] + 0.7152 * a.pixels[i + 1] + 0.0722 * a.pixels[i + 2]
        const two = 0.2126 * b.pixels[i] + 0.7152 * b.pixels[i + 1] + 0.0722 * b.pixels[i + 2]
        if (Math.abs(one - two) > 45) changed++
      }
      return { width: a.width, height: a.height, changed }
    },
    { plain: plain.toString('base64'), captioned: captioned.toString('base64') },
  )
  expect([result.width, result.height]).toEqual([640, 360])
  expect(result.changed).toBeGreaterThan(100)
})
