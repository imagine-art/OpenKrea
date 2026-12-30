import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzlibSync } from 'fflate'

const desk = (page) => page.locator('.bookDesk')
const status = (page) => desk(page).getByRole('status')
const field = (page, name) => desk(page).locator('.bookOptions [name=' + name + ']')
const picture = (page, color, width, height) =>
  page.evaluate(([color, width, height]) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    return canvas.toDataURL().split(',')[1]
  }, [color, width, height]).then((data) => Buffer.from(data, 'base64'))
const upload = async (page, items) => {
  const files = []
  for (const [name, color, width = 400, height = 200] of items)
    files.push({ name, mimeType: 'image/png', buffer: await picture(page, color, width, height) })
  await page.getByLabel('Lookbook pictures', { exact: true }).setInputFiles(files)
  await expect(desk(page).locator('.bookList li')).toHaveCount(items.length)
}
const make = async (page) => {
  await desk(page).locator('.bookOptions .primary').click()
  await expect(status(page)).toContainText('Ready', { timeout: 20000 })
  const pending = page.waitForEvent('download')
  await desk(page).getByRole('button', { name: 'Download PDF' }).click()
  const file = await pending
  return { name: file.suggestedFilename(), ...parse(await readFile(await file.path())) }
}
// Read pages, pictures and text through the file's own index.
function parse(file) {
  const text = file.toString('latin1')
  const table = +text.match(/startxref\n(\d+)\n%%EOF\n$/)[1]
  const objects = text.slice(table).match(/^\d{10} 00000 n $/gm).map((row, i) => {
    const from = parseInt(row, 10)
    expect(text.slice(from, from + 12)).toContain(i + 1 + ' 0 obj')
    const start = text.indexOf('stream\n', from), end = text.indexOf('endobj', from)
    const head = text.slice(from, start > 0 && start < end ? start : end)
    const length = head.match(/\/Length (\d+)/)
    return { head, data: length && file.subarray(start + 7, start + 7 + +length[1]) }
  })
  const at = (id) => objects[id - 1]
  const pages = at(2).head.match(/\d+ 0 R/g).map((ref) => {
    const { head } = at(parseInt(ref, 10))
    const drawing = unzlibSync(at(+head.match(/\/Contents (\d+)/)[1]).data)
    const content = Buffer.from(drawing).toString()
    return {
      size: head.match(/MediaBox \[0 0 (\S+) (\S+)\]/).slice(1).map(Number),
      text: [...content.matchAll(/<([\da-f]+)> Tj/g)].map((match) => Buffer.from(match[1], 'hex').toString('latin1')),
      images: [...content.matchAll(/\/I(\d+) Do/g)].map((match) => {
        const { head, data } = at(+match[1])
        return { width: +head.match(/Width (\d+)/)[1], height: +head.match(/Height (\d+)/)[1], jpeg: head.includes('DCTDecode'), data }
      }),
    }
  })
  return { pages, size: file.length }
}
const color = (page, data) =>
  page.evaluate(async (data) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))]))
    const ctx = new OffscreenCanvas(image.width, image.height).getContext('2d')
    ctx.drawImage(image, 0, 0)
    return [...ctx.getImageData(image.width >> 1, image.height >> 1, 1, 1).data].slice(0, 3).map((value) => Math.round(value / 51) * 51)
  }, Buffer.from(data).toString('base64'))

test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) || route.request().url().startsWith('blob:') ? route.continue() : route.abort(),
  )
  await page.goto('./#lookbook')
  await expect(status(page)).toHaveText('Choose up to 250 pictures.')
})

for (const width of [1440, 390]) {
  test('arrange pictures with captions and a cover and save the PDF at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await upload(page, [['Red coat.png', '#ff0000'], ['Green hat.png', '#00ff00'], ['Blue shoe.png', '#0000ff', 200, 400]])
    await expect(status(page)).toHaveText('3 pages · 3 pictures')
    await page.getByLabel('Move picture 3 earlier').click()
    await page.getByLabel('Caption 1', { exact: true }).fill('Coat – “wool” €90')
    await page.getByLabel('Caption 3', { exact: true }).fill('')
    await field(page, 'title').fill('Winter: 2026')
    await field(page, 'subtitle').fill('Café Studio')
    await desk(page).getByLabel('Next page').click()
    await expect(desk(page).locator('.bookPager')).toContainText('Page 2 of 3')
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const { name, pages } = await make(page)
    expect(name).toBe('openkrea-Winter- 2026.pdf')
    expect(pages.map((item) => item.size)).toEqual(Array(3).fill([595.28, 841.89]))
    expect(pages.map((item) => item.text)).toEqual([
      ['Winter: 2026', 'Café Studio'], ['Coat \x96 \x93wool\x94 \x8090', 'Blue shoe', '2'], ['3'],
    ])
    const colors = []
    for (const image of pages.flatMap((item) => item.images)) colors.push(await color(page, image.data))
    expect(colors).toEqual([[255, 0, 0], [255, 0, 0], [0, 0, 255], [0, 255, 0]])
    await desk(page).getByRole('button', { name: 'Save to Files' }).click()
    await expect(page.locator('#toast')).toContainText('PDF saved to Files.')
    await page.goto('./#files')
    await page.reload()
    await expect(page.getByLabel('Select Winter- 2026.pdf')).toBeVisible()
  })
}

test('page settings change the size, the crop and the resolution', async ({ page }) => {
  await upload(page, [['a.png', '#ff0000', 3000, 2000], ['b.png', '#00ff00', 300, 200]])
  await field(page, 'cover').uncheck()
  await field(page, 'numbers').uncheck()
  await field(page, 'captions').uncheck()
  await field(page, 'paper').selectOption('slides')
  await field(page, 'direction').selectOption('landscape')
  await field(page, 'perPage').selectOption('1')
  await field(page, 'margin').selectOption('none')
  await field(page, 'fit').selectOption('crop')
  await field(page, 'quality').selectOption('screen')
  const screen = await make(page)
  expect(screen.pages.map((item) => [item.size, item.text])).toEqual([[[960, 540], []], [[960, 540], []]])
  const [large, small] = screen.pages.map((item) => item.images[0])
  // 960 points at 110 dpi. The small picture keeps its own pixels.
  expect([large.width, large.height]).toEqual([1467, 825])
  expect([small.width, small.height]).toEqual([300, 169])
  await field(page, 'quality').selectOption('print')
  await expect(desk(page).getByRole('button', { name: 'Download PDF' })).toBeHidden()
  const print = await make(page)
  expect(print.pages[0].images[0].width).toBe(3000)
  expect(print.size).toBeGreaterThan(screen.size)
})

test('text outside Western European languages is kept as a picture', async ({ page }) => {
  await upload(page, [['東京.png', '#ff0000']])
  await field(page, 'cover').uncheck()
  await field(page, 'background').fill('#000000')
  const { pages } = await make(page)
  expect(pages[0].text).toEqual(['1'])
  const [photo, line] = pages[0].images
  expect([photo.jpeg, line.jpeg]).toEqual([true, false])
  const pixels = unzlibSync(line.data)
  expect(pixels.length).toBe(line.width * line.height * 3)
  // Light text on the dark page color.
  expect([...pixels.slice(0, 3)]).toEqual([0, 0, 0])
  expect(pixels.some((value) => value > 240)).toBe(true)
})

test('open a photo board, pick from Files, skip a damaged picture and stop', async ({ page }) => {
  await page.goto('./#moodboards')
  await page.locator('#boardPresets button').first().click()
  await page.locator('#boardPdf').click()
  await expect(field(page, 'title')).toHaveValue('Still water')
  await expect(desk(page).locator('.bookList li')).toHaveCount(4)
  await expect(page.getByLabel('Caption 1', { exact: true })).toHaveValue('Floating studio')
  await page.goto('./#files')
  await page.locator('#saveCanvas').click()
  await expect(page.locator('#filesList article')).toHaveCount(1)
  await page.goto('./#lookbook')
  await desk(page).getByRole('button', { name: 'Add from Files' }).click()
  await page.locator('.bookPicker label').click()
  await page.getByRole('button', { name: 'Add 1 picture' }).click()
  await expect(page.getByLabel('Caption 1', { exact: true })).toHaveValue('Canvas')
  await page.getByLabel('Lookbook pictures', { exact: true }).setInputFiles([
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not a picture') },
    { name: 'good.png', mimeType: 'image/png', buffer: await picture(page, '#00ff00', 50, 50) },
  ])
  await expect(page.locator('#toast')).toContainText('One picture could not be opened.')
  await expect(desk(page).locator('.bookList li')).toHaveCount(2)
  await expect(status(page)).toContainText('2 pictures')
  // Hold the picture encoder to stop at a known point.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function (...args) {
      window.finish = () => {
        HTMLCanvasElement.prototype.toBlob = encode
        encode.apply(this, args)
      }
    }
  })
  await desk(page).locator('.bookOptions .primary').click()
  await page.waitForFunction(() => window.finish)
  await desk(page).getByRole('button', { name: 'Stop' }).click()
  await page.evaluate(() => window.finish())
  await expect(status(page)).toHaveText('Stopped. Your pages are still here.')
  await expect(desk(page).locator('.bookList li')).toHaveCount(2)
  expect((await make(page)).pages).toHaveLength(2)
})
