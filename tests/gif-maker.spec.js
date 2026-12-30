import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

const status = (page) => page.locator('.gifDesk [role=status]')
const field = (page, name) => page.locator('.gifDesk [name=' + name + ']')
const picture = (page, color, width = 200, height = 100) =>
  page.evaluate(([color, width, height]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL().split(',')[1]
  }, [color, width, height]).then((data) => Buffer.from(data, 'base64'))
const choose = async (page, colors) => {
  const files = []
  for (const [i, color] of colors.entries())
    files.push({ name: i + '.png', mimeType: 'image/png', buffer: await picture(page, color) })
  await page.getByLabel('Clip or pictures', { exact: true }).setInputFiles(files)
}
// A clip that is red for its first half and blue for its second, with a moving bar.
const clip = (page) =>
  page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: 'video/webm' })
    const chunks = []
    recorder.ondataavailable = (event) => chunks.push(event.data)
    const done = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    const from = performance.now()
    for (let t = 0; t < 2000; t = performance.now() - from) {
      ctx.fillStyle = t < 1000 ? '#d01818' : '#1830d0'
      ctx.fillRect(0, 0, 320, 180)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect((t / 2000) * 300, 80, 20, 20)
      await new Promise(requestAnimationFrame)
    }
    recorder.stop()
    await done
    const reader = new FileReader()
    const read = new Promise((resolve) => (reader.onload = () => resolve(reader.result)))
    reader.readAsDataURL(new Blob(chunks, { type: 'video/webm' }))
    return (await read).split(',')[1]
  }).then((data) => Buffer.from(data, 'base64'))
const make = async (page) => {
  await page.getByRole('button', { name: 'Make GIF', exact: true }).click()
  await expect(status(page)).toContainText('Ready', { timeout: 20000 })
}
const download = async (page) => {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download GIF' }).click()
  const file = await pending
  return { name: file.suggestedFilename(), bytes: await readFile(await file.path()) }
}
// Let the browser decode the finished file and read the color near a corner of each frame.
const inspect = (page, bytes, x = 5, y = 5) =>
  page.evaluate(async ([data, x, y]) => {
    const decoder = new ImageDecoder({ type: 'image/gif', data: Uint8Array.from(atob(data), (c) => c.charCodeAt(0)) })
    await decoder.tracks.ready
    const { frameCount, repetitionCount } = decoder.tracks.selectedTrack
    const frames = []
    for (let i = 0; i < frameCount; i++) {
      const { image } = await decoder.decode({ frameIndex: i })
      const canvas = new OffscreenCanvas(image.displayWidth, image.displayHeight)
      const ctx = canvas.getContext('2d')
      ctx.drawImage(image, 0, 0)
      frames.push({
        size: [canvas.width, canvas.height], ms: image.duration / 1000, color: [...ctx.getImageData(x, y, 1, 1).data],
      })
      image.close()
    }
    return { repeats: repetitionCount === Infinity, frames }
  }, [bytes.toString('base64'), x, y])
const names = { '255,0,0,255': 'red', '0,128,0,255': 'green', '0,0,255,255': 'blue' }
const colors = ({ frames }) => frames.map((frame) => names[frame.color] || String(frame.color))

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) || route.request().url().startsWith('blob:') ? route.continue() : route.abort(),
  )
  await page.goto('./#gif')
  await expect(status(page)).toContainText('Choose a clip')
})

for (const width of [1440, 390]) {
  test('order pictures, go back and forth and save the GIF at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await expect(page.getByRole('button', { name: 'Make GIF', exact: true })).toBeDisabled()
    await choose(page, ['red', 'blue', 'green'])
    await expect(status(page)).toHaveText('200 × 100 · 3 frames · 1.8 s')
    await page.getByLabel('Move picture 3 earlier').click()
    await field(page, 'seconds').fill('0.25')
    await field(page, 'direction').selectOption('bounce')
    await expect(status(page)).toHaveText('200 × 100 · 4 frames · 1.0 s')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await make(page)
    await expect(page.getByAltText('Finished GIF')).toBeInViewport({ ratio: 0.9 })
    const gif = await inspect(page, (await download(page)).bytes)
    expect(colors(gif)).toEqual(['red', 'green', 'blue', 'green'])
    expect(gif.frames.map((frame) => frame.ms)).toEqual([250, 250, 250, 250])
    expect(gif.frames[0].size).toEqual([200, 100])
    expect(gif.repeats).toBe(true)
    await page.getByRole('button', { name: 'Save to Files' }).click()
    await expect(page.locator('#toast')).toContainText('GIF saved to Files.')
    await page.goto('./#files')
    await page.reload()
    await page.getByLabel('Preview animation.gif').click()
    await expect(page.locator('.filePreview img')).toBeVisible()
    await expect(page.locator('.filePreview')).toContainText('200 × 100')
  })
}

test('trim, reverse and crop a clip', async ({ page }) => {
  await page.getByLabel('Clip or pictures', { exact: true }).setInputFiles({ name: 'Walk.webm', mimeType: 'video/webm', buffer: await clip(page) })
  await expect(status(page)).toContainText('320 × 180')
  await expect(field(page, 'seconds')).toBeHidden()
  await field(page, 'rate').selectOption('10')
  await field(page, 'start').fill('0.5')
  await field(page, 'end').fill('1.5')
  await field(page, 'direction').selectOption('reverse')
  await field(page, 'ratio').selectOption('1')
  await field(page, 'loop').uncheck()
  await expect(status(page)).toHaveText('180 × 180 · 10 frames · 1.0 s')
  await make(page)
  const { name, bytes } = await download(page)
  expect(name).toBe('openkrea-Walk.gif')
  const { frames, repeats } = await inspect(page, bytes)
  expect(repeats).toBe(false)
  expect(frames[0].size).toEqual([180, 180])
  expect(frames.reduce((sum, frame) => sum + frame.ms, 0)).toBeCloseTo(1000, 0)
  // The clip turns from red to blue, so its reverse starts blue and ends red.
  expect(frames[0].color[2]).toBeGreaterThan(frames[0].color[0] + 80)
  expect(frames.at(-1).color[0]).toBeGreaterThan(frames.at(-1).color[2] + 80)
  // A changed setting removes the old result, so that it cannot be saved by mistake.
  await field(page, 'speed').selectOption('2')
  await expect(page.getByRole('button', { name: 'Download GIF' })).toBeHidden()
  await expect(status(page)).toHaveText('180 × 180 · 5 frames · 0.5 s')
})

test('a largest file lowers the width and an impossible one explains why', async ({ page }) => {
  const noise = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 480
    const ctx = canvas.getContext('2d')
    const pixels = ctx.createImageData(480, 480)
    let seed = 1
    for (let i = 0; i < pixels.data.length; i++)
      pixels.data[i] = i % 4 === 3 ? 255 : (seed = (seed * 16807) % 2147483647) & 255
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL().split(',')[1]
  })
  await page.getByLabel('Clip or pictures', { exact: true }).setInputFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(noise, 'base64') })
  await expect(status(page)).toContainText('480 × 480')
  await field(page, 'limit').fill('0.1')
  await make(page)
  const { bytes } = await download(page)
  expect(bytes.length).toBeLessThanOrEqual(100000)
  expect(bytes.length).toBeGreaterThan(30000)
  const { frames } = await inspect(page, bytes)
  expect(frames[0].size[0]).toBeLessThan(480)
  await field(page, 'limit').fill('-1')
  await page.getByRole('button', { name: 'Make GIF', exact: true }).click()
  await expect(status(page)).toContainText('Enter a largest file')
})

test('a caption is part of the GIF and stopping keeps the pictures', async ({ page }) => {
  await choose(page, ['red', 'blue'])
  await field(page, 'caption').fill('████████████')
  await field(page, 'place').selectOption('top')
  await make(page)
  const { bytes } = await download(page)
  const caption = await inspect(page, bytes, 100, 15)
  expect(caption.frames[0].color.slice(0, 3).every((value) => value > 200)).toBe(true)
  expect(colors(await inspect(page, bytes, 5, 95))).toEqual(['red', 'blue'])
  // Hold the encoder to stop at a known point.
  await page.evaluate(() => {
    const send = Worker.prototype.postMessage
    window.release = () => (Worker.prototype.postMessage = send)
    Worker.prototype.postMessage = function (message, ...rest) {
      if (message.type !== 'frame') send.call(this, message, ...rest)
    }
  })
  await page.getByRole('button', { name: 'Make GIF', exact: true }).click()
  await expect(status(page)).toContainText('Making GIF')
  await page.getByRole('button', { name: 'Stop' }).click()
  await expect(status(page)).toHaveText('Stopped. Your settings are still here.')
  await expect(page.locator('.gifStrip li')).toHaveCount(2)
  await page.evaluate(() => window.release())
  await make(page)
})

test('open a saved clip from Files and skip a picture that cannot be read', async ({ page }) => {
  const data = (await clip(page)).toString('base64')
  await page.evaluate(async (data) => {
    const blob = new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], { type: 'video/webm' })
    const db = await new Promise((resolve) => {
      const request = indexedDB.open('openkrea-library')
      request.onsuccess = () => resolve(request.result)
    })
    await new Promise((resolve) => {
      const change = db.transaction('items', 'readwrite')
      change.objectStore('items').put([{ id: 'one', name: 'Beach.webm', blob, created: 1 }], 'video-library-v1')
      change.oncomplete = resolve
    })
    db.close()
  }, data)
  await page.getByRole('button', { name: 'Saved videos' }).click()
  await expect(page.locator('.gifClips section button')).toContainText('Beach.webm')
  await page.locator('.gifClips [data-close]').click()
  await page.goto('./#files')
  await page.locator('.clipShelf').getByRole('button', { name: 'Make GIF' }).click()
  await expect(status(page)).toContainText('320 × 180')
  // Pictures replace the clip. A damaged file does not stop the others.
  await page.getByLabel('Clip or pictures', { exact: true }).setInputFiles([
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
    { name: 'good.png', mimeType: 'image/png', buffer: await picture(page, 'red') },
  ])
  await expect(page.locator('.gifStrip li')).toHaveCount(1)
  await expect(page.locator('#toast')).toContainText('One picture could not be opened.')
  await expect(page.locator('.gifRange')).toBeHidden()
})
