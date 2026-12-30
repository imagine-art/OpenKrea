import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

const dialog = (page) => page.locator('.batchExport')
const field = (page, name) => dialog(page).locator('[name=' + name + ']')
const status = (page) => dialog(page).getByRole('status')
const picture = (page, width, height, color, type = 'image/png') =>
  page.evaluate(([width, height, color, type]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL(type).split(',')[1]
  }, [width, height, color, type]).then((data) => Buffer.from(data, 'base64'))
const upload = async (page, files) => {
  await page.locator('#filePicker').setInputFiles(
    files.map(([name, buffer, mimeType = 'image/png']) => ({ name, buffer, mimeType })),
  )
  await expect(page.locator('#filesList article')).toHaveCount(files.length)
  await expect(page.locator('#importProgress')).toBeHidden()
}
const open = async (page, count) => {
  await page.locator('#filesList article input[type=checkbox]').first().check()
  if (count > 1) await page.locator('#selectPage').click()
  await expect(page.locator('#selectedCount')).toHaveText(count + ' selected')
  await page.locator('#batchFiles').click()
  await expect(dialog(page)).toBeVisible()
}
const downloadZip = async (page) => {
  const pending = page.waitForEvent('download')
  await dialog(page).getByText('Download ZIP').click()
  return unzipSync(await readFile(await (await pending).path()))
}
// Decode a file and read some of its pixels.
const inspect = (page, bytes, points = []) =>
  page.evaluate(async ([data, points]) => {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes]))
    const canvas = new OffscreenCanvas(image.width, image.height)
    const ctx = canvas.getContext('2d')
    ctx.drawImage(image, 0, 0)
    return {
      size: [image.width, image.height],
      pixels: points.map(([x, y]) => [...ctx.getImageData(x, y, 1, 1).data]),
    }
  }, [Buffer.from(bytes).toString('base64'), points])
const near = (actual, expected) =>
  expected.forEach((value, i) => expect(Math.abs(actual[i] - value)).toBeLessThan(12))

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) ? route.continue() : route.abort(),
  )
  await page.goto('./#files')
  await expect(page.locator('#uploadFile')).toBeEnabled()
})

for (const width of [1440, 390]) {
  test('resize, convert and rename a selection at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await upload(page, [
      ['Wide.png', await picture(page, 1600, 800, '#ff0000')],
      ['Small.png', await picture(page, 100, 50, '#0000ff')],
    ])
    await open(page, 2)
    const box = await dialog(page).boundingBox()
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    expect(await dialog(page).evaluate((node) => node.scrollWidth - node.clientWidth)).toBe(0)
    await field(page, 'edge').fill('400')
    await field(page, 'format').selectOption('webp')
    await field(page, 'name').fill('{name}-{width}x{height}')
    const info = dialog(page).locator('[data-info]')
    await expect(info).toContainText(/(400 × 200|100 × 50) · .*KB/)
    await dialog(page).getByLabel('Next picture').click()
    await expect(dialog(page).locator('.batchPager')).toContainText('2 of 2')
    const files = await downloadZip(page)
    expect(Object.keys(files).sort()).toEqual(['Small-100x50.webp', 'Wide-400x200.webp'])
    const wide = await inspect(page, files['Wide-400x200.webp'], [[200, 100]])
    expect(wide.size).toEqual([400, 200])
    near(wide.pixels[0], [255, 0, 0])
    expect(Buffer.from(files['Wide-400x200.webp'].slice(8, 12)).toString()).toBe('WEBP')
    await expect(status(page)).toContainText('Downloaded 2 pictures')
    // The next batch starts with the same settings.
    await dialog(page).getByText('Close').click()
    await expect(dialog(page)).toHaveCount(0)
    await page.reload()
    await open(page, 2)
    await expect(field(page, 'edge')).toHaveValue('400')
    await expect(field(page, 'format')).toHaveValue('webp')
    await dialog(page).getByText('Reset').click()
    await expect(field(page, 'edge')).toHaveValue('2048')
  })
}

test('an exact frame has a background and a watermark', async ({ page }) => {
  await upload(page, [['Wide.png', await picture(page, 800, 400, '#ff0000')]])
  await open(page, 1)
  await field(page, 'size').selectOption('square')
  await field(page, 'fit').selectOption('contain')
  await field(page, 'background').fill('#00ff00')
  await field(page, 'format').selectOption('png')
  await expect(field(page, 'quality')).toBeHidden()
  let files = await downloadZip(page)
  let result = await inspect(page, files['Wide.png'], [[540, 50], [540, 540]])
  expect(result.size).toEqual([1080, 1080])
  expect(result.pixels).toEqual([[0, 255, 0, 255], [255, 0, 0, 255]])
  await field(page, 'mark').selectOption('text')
  await dialog(page).getByText('Download ZIP').click()
  await expect(status(page)).toHaveText('Enter the watermark text.')
  await field(page, 'text').fill('████')
  await field(page, 'position').selectOption('center')
  await field(page, 'opacity').fill('100')
  files = await downloadZip(page)
  result = await inspect(page, files['Wide.png'], [[540, 540], [540, 50]])
  near(result.pixels[0], [255, 255, 255, 255])
  expect(result.pixels[1]).toEqual([0, 255, 0, 255])
})

test('a logo from Files repeats across the picture', async ({ page }) => {
  await upload(page, [['Red.png', await picture(page, 600, 600, '#ff0000')]])
  await open(page, 1)
  await field(page, 'mark').selectOption('logo')
  await dialog(page).getByText('Save to Files').click()
  await expect(status(page)).toHaveText('Choose a logo for the watermark.')
  await dialog(page).getByText('Choose logo').click()
  // The first choice is the current canvas, which has no plain red.
  await page.locator('#assetGrid button').first().click()
  await expect(dialog(page).getByText('Change logo')).toBeVisible()
  await field(page, 'position').selectOption('tile')
  await field(page, 'opacity').fill('100')
  await field(page, 'format').selectOption('png')
  const files = await downloadZip(page)
  const result = await inspect(page, files['Red.png'], [[30, 30], [222, 30], [5, 5]])
  expect(result.pixels[0]).not.toEqual([255, 0, 0, 255])
  expect(result.pixels[1]).toEqual(result.pixels[0])
  expect(result.pixels[2]).toEqual([255, 0, 0, 255])
})

test('a rotated photo is upright and its camera details are removed', async ({ page }) => {
  const photo = await picture(page, 300, 200, '#808080', 'image/jpeg')
  // Orientation 6 in a short EXIF block, followed by text in place of a location.
  const exif = Buffer.concat([
    Buffer.from('Exif\0\0MM\0*\0\0\0\x08\0\x01\x01\x12\0\x03\0\0\0\x01\0\x06\0\0\0\0\0\0', 'latin1'),
    Buffer.from('SECRET LOCATION'),
  ])
  const head = Buffer.from([0xff, 0xe1, 0, exif.length + 2])
  const tagged = Buffer.concat([photo.subarray(0, 2), head, exif, photo.subarray(2)])
  await upload(page, [['Phone.jpg', tagged, 'image/jpeg']])
  await open(page, 1)
  const files = await downloadZip(page)
  expect((await inspect(page, files['Phone.jpg'])).size).toEqual([200, 300])
  const text = Buffer.from(files['Phone.jpg']).toString('latin1')
  expect(text).not.toContain('SECRET')
  expect(text).not.toContain('Exif')
})

test('a file size limit applies to every picture', async ({ page }) => {
  const noise = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 500
    const ctx = canvas.getContext('2d')
    const pixels = ctx.createImageData(500, 500)
    let seed = 1
    for (let i = 0; i < pixels.data.length; i++)
      pixels.data[i] = i % 4 === 3 ? 255 : (seed = (seed * 16807) % 2147483647) & 255
    ctx.putImageData(pixels, 0, 0)
    return canvas.toDataURL().split(',')[1]
  })
  await upload(page, [['Noise.png', Buffer.from(noise, 'base64')]])
  await open(page, 1)
  await field(page, 'limit').fill('100')
  const files = await downloadZip(page)
  expect(files['Noise.jpg'].length).toBeLessThanOrEqual(100000)
  expect(files['Noise.jpg'].length).toBeGreaterThan(80000)
  await field(page, 'limit').fill('10')
  await dialog(page).getByText('Download ZIP').click()
  await expect(status(page)).toHaveText('No picture could be exported.')
  await expect(dialog(page).locator('.batchProblems')).toContainText('Noise.png: Does not fit in 10 KB')
})

test('save to Files keeps the originals and lists a picture that cannot be opened', async ({ page }) => {
  await upload(page, [
    ['Good.png', await picture(page, 60, 40, '#ff0000')],
    ['Broken.gif', Buffer.from('GIF89a but not a picture'), 'image/gif'],
    ['Notes.txt', Buffer.from('Notes'), 'text/plain'],
  ])
  await open(page, 3)
  // Text files are left out of the batch.
  await expect(dialog(page).locator('.batchPager')).toContainText('of 2')
  await dialog(page).getByText('Save to Files').click()
  await expect(status(page)).toHaveText('Saved 1 picture in Exports. 1 picture could not be exported.')
  await expect(dialog(page).locator('.batchProblems li')).toHaveText('Broken.gif: Could not open this picture.')
  await dialog(page).getByText('Close').click()
  await page.reload()
  await expect(page.locator('#folders')).toContainText('Exports')
  await expect(page.getByLabel('Select Good.jpg')).toBeVisible()
  await expect(page.getByLabel('Select Good.png')).toBeVisible()
})

test('stop leaves Files unchanged and an unavailable format has a clear message', async ({ page }) => {
  await upload(page, [
    ['A.png', await picture(page, 60, 40, '#ff0000')],
    ['B.png', await picture(page, 60, 40, '#ff0000')],
  ])
  await open(page, 2)
  await expect(dialog(page).locator('[data-info]')).toContainText('KB')
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    window.restoreEncoder = () => (HTMLCanvasElement.prototype.toBlob = encode)
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.finishPicture = () => encode.apply(this, args)
    }
  })
  await dialog(page).getByText('Save to Files').click()
  await page.waitForFunction(() => window.finishPicture)
  await dialog(page).getByText('Stop').click()
  await page.evaluate(() => window.finishPicture())
  await expect(status(page)).toHaveText('Export stopped. Nothing was saved.')
  await expect(page.locator('#filesList article')).toHaveCount(2)
  // Safari writes a PNG when it does not support the requested type.
  await page.evaluate(() => {
    window.restoreEncoder()
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      encode.call(this, callback, 'image/png')
    }
  })
  await field(page, 'format').selectOption('webp')
  await expect(status(page)).toHaveText('This browser cannot write WebP files. Choose another format.')
})
