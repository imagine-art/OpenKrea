import { test, expect } from '@playwright/test'

const long = 'Handmade boots for wide feet and very long winter walks'

// Record what reaches a canvas: the letters, their natural width and the room they were given.
test.beforeEach(({ page }) =>
  page.addInitScript(() => {
    window.drawn = []
    const draw = CanvasRenderingContext2D.prototype.fillText
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, room = Infinity) {
      const { width } = this.measureText(text)
      window.drawn.push({ text, x, y, width, room, w: this.canvas.width, h: this.canvas.height, font: this.font })
      return draw.apply(this, arguments)
    }
  }),
)

/** The lines of `text` in the latest drawing on a canvas of each size. */
async function written(page, text) {
  const drawn = await page.evaluate(() => window.drawn)
  const letters = (value) => value.replace(/\s/g, '')
  const canvases = new Map()
  for (const entry of drawn) {
    if (!entry.text || !letters(text).includes(letters(entry.text))) continue
    const key = entry.w + 'x' + entry.h
    const lines = canvases.get(key) || []
    if (letters(lines.map((line) => line.text).join('')) === letters(text)) lines.length = 0
    canvases.set(key, [...lines, entry])
  }
  for (const lines of canvases.values()) {
    expect(letters(lines.map((line) => line.text).join(''))).toBe(letters(text))
    for (const line of lines) {
      expect(line.width, line.text + ' is not squeezed').toBeLessThanOrEqual(line.room + 0.01)
      expect(line.width).toBeLessThanOrEqual(line.w)
      expect(line.y).toBeGreaterThan(0)
      expect(line.y).toBeLessThan(line.h)
    }
  }
  return canvases
}

async function openAd(page) {
  await page.goto('./#ads')
  await page.locator('#savedAsset').click()
  await page.locator('#assetGrid button').nth(1).click()
  await expect(page.locator('#result')).toBeVisible()
}

test('Brand kit wraps a long headline and keeps typed line breaks', async ({ page }) => {
  await page.goto('./#ad-studio')
  await expect(page.locator('.kitFrames canvas')).toHaveCount(3)
  await page.evaluate(() => (window.drawn = []))
  await page.locator('.kitTitle textarea').fill(long)
  const canvases = await written(page, long)
  expect([...canvases.keys()]).toEqual(['1080x1080', '1080x1920', '1920x1080'])
  expect(canvases.get('1080x1080').length).toBeGreaterThan(1)

  await page.evaluate(() => (window.drawn = []))
  await page.locator('.kitTitle textarea').fill('Made\nby hand')
  for (const lines of (await written(page, 'Made\nby hand')).values())
    expect(lines.map((line) => line.text)).toEqual(['Made', 'by hand'])
})

test('Ad layouts wrap the headline and keep every line in the picture', async ({ page }) => {
  await openAd(page)
  await page.locator('#aspect').selectOption('9:16')
  for (const place of ['15', '90']) {
    await page.locator('#headline').fill('Short')
    await page.locator('#placement').fill(place)
    await page.evaluate(() => (window.drawn = []))
    await page.locator('#headline').fill(long)
    const [lines] = (await written(page, long)).values()
    expect(lines.length).toBeGreaterThan(1)
    const [tagline] = (await written(page, 'Explore the collection')).values()
    expect(tagline[0].y).toBeGreaterThan(lines.at(-1).y)
  }
  // Text that already fitted stays exactly where it was.
  await page.locator('#placement').fill('75')
  await page.evaluate(() => (window.drawn = []))
  await page.locator('#headline').fill('Into the wild')
  const [[line]] = (await written(page, 'Into the wild')).values()
  expect(line.y).toBeCloseTo(line.h * 0.75)
  expect(line.font).toContain(String(Math.floor(line.w * 0.083)))
})

test('a long word gets smaller instead of being cut, and Japanese wraps without spaces', async ({ page }) => {
  await openAd(page)
  await page.locator('#aspect').selectOption('9:16')
  for (const [text, single] of [['Internationalization!', true], ['冬の長い散歩のための手作りのブーツを今すぐ見つけよう', false]]) {
    await page.evaluate(() => (window.drawn = []))
    await page.locator('#headline').fill(text)
    const [lines] = (await written(page, text)).values()
    expect(lines.length === 1).toBe(single)
  }
})

test('a sequence caption wraps', async ({ page }) => {
  await page.goto('./#video')
  await page.locator('#sequenceDemo').click()
  await page.getByLabel('Frame ratio').selectOption('9:16')
  await page.evaluate(() => (window.drawn = []))
  await page.locator('[data-caption]').fill(long)
  await expect.poll(() => page.evaluate(() => window.drawn.length)).toBeGreaterThan(0)
  const [lines] = (await written(page, long)).values()
  expect(lines.length).toBeGreaterThan(1)
})

test('a title on a portrait video wraps', async ({ page }) => {
  await page.goto('./#video-enhancer')
  const clip = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(20))
    const chunks = []
    recorder.ondataavailable = (event) => chunks.push(event.data)
    const stopped = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? '#234' : '#345'
      ctx.fillRect(0, 0, 320, 180)
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    recorder.stop()
    await stopped
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
  })
  await page.getByLabel('Choose video', { exact: true })
    .setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(clip) })
  await expect(page.locator('[data-size]')).toContainText('640 × 360')
  await page.locator('[name=ratio]').selectOption('0.5625')
  await page.evaluate(() => (window.drawn = []))
  await page.locator('[name=title]').fill(long + ', in every size')
  await expect.poll(() => page.evaluate(() => window.drawn.length)).toBeGreaterThan(0)
  const [lines] = (await written(page, long + ', in every size')).values()
  expect(lines.length).toBeGreaterThan(1)
})
