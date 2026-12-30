import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { unzipSync, strFromU8 } from 'fflate'

async function installMock(page, delay) {
  const calls = []
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 32
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 32, 32)
    return canvas.toDataURL()
  })
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({
        json: {
          providers: ['comfyui', 'fal'],
          comfy: true,
          gpu: 'Mock',
          models: ['sd_xl_base_1.0.safetensors'],
        },
      })
    expect(route.request().url()).toMatch(/\/generate$/)
    calls.push(route.request().postDataJSON())
    if (delay) await delay
    return route.fulfill({ json: { image } })
  })
  return calls
}
async function pair(page, provider = 'comfyui') {
  const phone = page.viewportSize().width <= 800
  if (phone) await page.locator('#collapse').click()
  await page.locator(phone ? '#setup' : '#hardwareButton').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption(provider)
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  if (phone) await expect(page.locator('#collapse')).toHaveAttribute('aria-expanded', 'false')
}
async function reference(page, i) {
  await page.locator('#pickRef').click()
  await page.locator('#assetGrid button').nth(i).click()
  await expect(page.locator('#dropMix canvas')).toBeVisible()
}

test('two image prompts blend locally and produce a reproducible batch of variations', async ({
  page,
}) => {
  await page.goto('./#apps/edit/image-to-image')
  const calls = await installMock(page)
  await reference(page, 1)
  await reference(page, 2)
  const mix = () => page.locator('#dropMix canvas').evaluate((c) => c.toDataURL().slice(-150))
  const previous = await mix()
  await page.locator('#referenceMix').fill('10')
  expect(await mix()).not.toBe(previous)
  await page.locator('#referenceStrength').fill('38')
  await page.locator('#description').fill('Foggy harbor')
  await page.locator('#imageStyle').selectOption('Ink')
  await page.locator('#imageAspect').selectOption('16:9')
  await page.locator('#moreSettings').click()
  await page.locator('#imageCount').selectOption('3')
  await page.locator('#imageSeed').fill('314')
  await pair(page)
  await page.locator('#submit').click()
  await expect(page.locator('#imageHistory article')).toHaveCount(3)
  expect(calls.map((c) => c.seed)).toEqual([314, 315, 316])
  expect(calls[0]).toMatchObject({ provider: 'comfyui', width: 1024, height: 576, strength: 0.38 })
  expect(calls[0].prompt).toContain('Foggy harbor, black ink')
  expect(calls[0].image).toMatch(/^data:image\/png/)
  await page.reload()
  await page.getByRole('button', { name: 'Reuse prompt' }).first().click()
  await expect(page.locator('#description')).toHaveValue('Foggy harbor')
  await expect(page.locator('#imageStyle')).toHaveValue('Ink')
  await expect(page.locator('#imageSeed')).toHaveValue('316')
  await page.locator('[data-act=image]').first().click()
  await expect(page.locator('#references img')).toHaveCount(1)
})
test('switching from an image prompt to a paid provider never uploads references or batches', async ({
  page,
}) => {
  await page.goto('./#image')
  const calls = await installMock(page)
  await reference(page, 1)
  await page.locator('#description').fill('Test clouds')
  await pair(page, 'fal')
  await page.locator('#submit').click()
  await expect(page.locator('#provider')).toHaveValue('comfyui')
  await page.keyboard.press('Escape')
  await page.locator('#references button').click()
  await page.locator('#submit').click()
  await page.locator('#cancel').click()
  expect(calls).toEqual([])
  await page.locator('#submit').click()
  await page.locator('#confirm').click()
  await expect(page.locator('#imageHistory article')).toHaveCount(1)
  expect(calls).toEqual([{ provider: 'fal', prompt: 'Test clouds' }])
})
test('leaving the image workspace keeps a pending result and prevents more local jobs', async ({
  page,
}) => {
  await page.goto('./#image')
  let resume
  const calls = await installMock(page, new Promise((resolve) => (resume = resolve)))
  await pair(page)
  await page.locator('#description').fill('Test')
  await page.locator('#moreSettings').click()
  await page.locator('#imageCount').selectOption('4')
  await page.locator('#submit').click()
  await expect.poll(() => calls.length).toBe(1)
  await page.locator('#rail [data-tool=files]').click()
  await expect(page.locator('#filesList')).toBeVisible()
  resume()
  await expect(page.locator('#filesList article')).toHaveCount(1)
  expect(calls.length).toBe(1)
})
test('image to private notebook and back to Files contains no pairing token', async ({ page }) => {
  await page.goto('./#image')
  await reference(page, 1)
  await page.locator('#description').fill('Morning sun')
  await page.locator('#imageStyle').selectOption('Studio')
  await page.locator('#imageAspect').selectOption('9:16')
  await page.locator('#openColab').click()
  const download = async (id) => {
    const incoming = page.waitForEvent('download')
    await page.locator(id).click()
    return JSON.parse(await readFile(await (await incoming).path(), 'utf8'))
  }
  const notebook = await download('#colabDialog a[download]')
  expect(notebook.cells[3].source.join('')).toContain('import_openkrea_job')
  const job = await download('#exportJob')
  expect(job).toMatchObject({ format: 'openkrea-image/1', width: 576, height: 1024, redraw: 60 })
  expect(Object.keys(job).sort()).toEqual([
    'format',
    'height',
    'prompt',
    'redraw',
    'reference',
    'seed',
    'width',
  ])
  expect(job.prompt).toContain('Morning sun, product photography')
  const result = Buffer.from(job.reference, 'base64')
  expect(result.readUInt32BE(16)).toBe(576)
  await page.locator('#returnColab').click()
  await page
    .locator('#upload')
    .setInputFiles({ name: 'Result.png', mimeType: 'image/png', buffer: result })
  await expect(page.locator('#filesList strong')).toHaveText('Result.png')
  await page.reload()
  await page.locator('#fileSearch').fill('Colab')
  await expect(page.locator('#filesList strong')).toHaveText('Result.png')
  await page.locator('#filesList article img').click()
  const metadata = page.locator('.filePreview small')
  await expect(metadata).toContainText('Imported via Colab · 576 × 1024 · Model unverified')
  await expect(metadata).not.toContainText('Morning sun')
})
test('local brush and rectangle edits preserve outside pixels and retain original revisions', async ({
  page,
}) => {
  await page.goto('./#apps/edit/remove-object')
  const region = page.locator('#regionCanvas')
  const sample = () =>
    region.evaluate((c) => {
      const at = (x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data]
      return [at(c.width / 2, c.height / 2), at(2, 2)]
    })
  const first = await sample()
  await region.click()
  expect((await sample())[0]).not.toEqual(first[0])
  await page.locator('#maskUndo').click()
  expect(await sample()).toEqual(first)
  await page.getByRole('button', { name: 'Rectangle' }).click()
  const box = await region.boundingBox()
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.4)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.6)
  await page.mouse.up()
  await page.locator('#regionEffect').selectOption('Monochrome')
  await page.locator('#regionMix').fill('100')
  await page.locator('#applyRegion').click()
  const after = await sample()
  expect(after[0][0]).toBe(after[0][1])
  expect(after[0]).not.toEqual(first[0])
  expect(after[1]).toEqual(first[1])
  await page.locator('.regionVersions button').first().click()
  expect(await sample()).toEqual(first)
  await region.click()
  await page.getByRole('button', { name: 'Brush' }).click()
  await region.click()
  await page.locator('#regionEffect').selectOption('Heal')
  await page.locator('#applyRegion').click()
  await expect(page.locator('.regionVersions button')).toHaveCount(3)
  await page.locator('#regionKeep').click()
  await page.locator('#regionEnhance').click()
  await expect(page.locator('#before')).toBeVisible()
})
test('local AI region change composites the requested mask', async ({ page }) => {
  await page.goto('./#retouch')
  const calls = await installMock(page)
  await pair(page)
  const region = page.locator('#regionCanvas')
  await region.click()
  await page.locator('#regionEffect').selectOption('AI redraw')
  await page.locator('#regionPrompt').fill('A sprig of mint')
  await page.locator('#applyRegion').click()
  await expect(page.locator('.regionVersions button')).toHaveCount(2)
  expect(calls[0]).toMatchObject({ provider: 'comfyui', prompt: 'A sprig of mint', strength: 0.7 })
  const pixels = await region.evaluate((c) => {
    const at = (x, y) => [...c.getContext('2d').getImageData(x, y, 1, 1).data]
    return [at(c.width / 2, c.height / 2), at(4, 4)]
  })
  expect(pixels[0]).toEqual([0, 255, 0, 255])
  expect(pixels[1]).not.toEqual(pixels[0])
})
test('mobile home search, visual matching, board persistence, ordering and Image handoff', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await page.locator('#homeGallery').fill('portrait')
  await page.locator('#homeGallery').press('Enter')
  const tiles = page.locator('.boardGrid article')
  await expect(tiles).toHaveCount(4)
  await tiles.last().getByText('Similar').click()
  await expect(tiles.first().locator('strong')).toHaveText('Cobalt face')
  for (const i of [0, 1]) await tiles.nth(i).getByText('+ Add').click()
  await page.locator('#browseBoards').click()
  await page.locator('#boardName').fill('Blue')
  await page.locator('#boardName').blur()
  await tiles.first().getByText('Later').click()
  await expect(tiles.last().locator('strong')).toHaveText('Cobalt face')
  await expect(page.locator('#boardStorage')).toHaveText('Saved in this browser')
  await page.reload()
  await expect(page.locator('#boardName')).toHaveValue('Blue')
  await expect(tiles.last().locator('strong')).toHaveText('Cobalt face')
  await page.locator('#boardSave').click()
  await expect(page.locator('#toast')).toContainText('Saved board')
  const file = page.waitForEvent('download')
  await page.locator('#boardDownload').click()
  const png = await readFile(await (await file).path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([2048, 1024])
  await page.locator('#boardSend').click()
  await expect(page.locator('#dropMix canvas')).toBeVisible()
  await page.locator('#editMix').click()
  await expect(page.locator('.photoLab')).not.toHaveAttribute('aria-busy', 'true')
  await expect(page.locator('#photoLayers')).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Change region' }).click()
  await page.locator('#regionCanvas').click()
  await page.locator('#applyRegion').click()
  await expect(page.locator('.regionVersions button')).toHaveCount(2)
  expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
})

async function flatArtwork(page) {
  const base64 = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 180
    c.height = 120
    const context = c.getContext('2d')
    context.fillStyle = '#dd7a1c'
    context.fillRect(0, 0, 180, 120)
    context.fillStyle = '#114499'
    context.fillRect(60, 0, 60, 120)
    return c.toDataURL().split(',')[1]
  })
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#regionUpload').click()
  await (
    await chooser
  ).setFiles({ name: 'stripes.png', mimeType: 'image/png', buffer: Buffer.from(base64, 'base64') })
  await expect(page.locator('#regionCanvas')).toHaveAttribute('width', '180')
}

test('Wand follows connected colors and preserves every unselected pixel after local AI redraw', async ({
  page,
}) => {
  await page.goto('./#retouch')
  const calls = await installMock(page)
  await pair(page)
  await flatArtwork(page)
  const stage = page.locator('#regionCanvas')
  await page.getByRole('button', { name: 'Wand', exact: true }).click()
  await stage.click({ position: { x: 16, y: 44 } })
  await page.locator('#regionEffect').selectOption('AI redraw')
  await page.locator('#regionPrompt').fill('A green strip')
  await page.locator('#applyRegion').click()
  await expect(page.locator('.regionVersions button')).toHaveCount(2)
  expect(calls).toHaveLength(1)
  const { width, height, mask } = calls[0]
  expect(mask).toMatch(/^data:image\/png;base64,/)
  const stencil = await page.evaluate(
    async ({ mask, width, height }) => {
      const image = new Image()
      image.src = mask
      await image.decode()
      const c = document.createElement('canvas')
      c.width = width
      c.height = height
      const g = c.getContext('2d')
      g.drawImage(image, 0, 0)
      const at = (x) => Array.from(g.getImageData(x, height / 2, 1, 1).data)
      return [
        image.naturalWidth,
        image.naturalHeight,
        at(width / 6),
        at(width / 2),
        at((5 * width) / 6),
      ]
    },
    { mask, width, height },
  )
  expect(stencil).toEqual([width, height, [255, 255, 255, 255], [0, 0, 0, 255], [0, 0, 0, 255]])
  const mismatches = await stage.evaluate((c) => {
    const pixels = c.getContext('2d').getImageData(0, 0, 180, 120).data
    let differences = 0
    for (let i = 0; i < 180 * 120; i++) {
      const x = i % 180
      const expected =
        x < 60 ? [0, 255, 0, 255] : x < 120 ? [17, 68, 153, 255] : [221, 122, 28, 255]
      if (expected.some((v, k) => v !== pixels[i * 4 + k])) differences++
    }
    return differences
  })
  expect(mismatches).toBe(0)
})

test('Queue two region prompts on a phone and retry only the failed edit', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#retouch')
  const calls = await installMock(page)
  await pair(page)
  await flatArtwork(page)
  await page.getByRole('button', { name: 'Wand', exact: true }).click()
  await page.locator('#regionEffect').selectOption('AI redraw')
  for (const [x, prompt] of [
    [10, 'Mint'],
    [150, 'Thyme'],
  ]) {
    await page.locator('#regionCanvas').click({ position: { x, y: 46 } })
    await page.locator('#regionPrompt').fill(prompt)
    await page.locator('#queueRegion').click()
  }
  expect(calls).toHaveLength(0)
  await expect(page.locator('#regionBatch li')).toHaveCount(2)
  expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  let attempt = 0
  await page.route('http://127.0.0.1:8789/generate', (route) =>
    ++attempt === 2 ? route.fulfill({ status: 409, json: { error: 'Busy' } }) : route.fallback(),
  )
  await page.locator('#runRegions').click()
  await expect(page.locator('#regionInfo')).toContainText('retry')
  await expect(page.locator('#regionBatch li')).toHaveCount(1)
  await expect(page.locator('.regionVersions button')).toHaveCount(2)
  await page.locator('#runRegions').click()
  await expect(page.locator('#regionBatch')).toBeHidden()
  await expect(page.locator('.regionVersions button')).toHaveCount(3)
  expect(calls.map((call) => call.prompt)).toEqual(['Mint', 'Thyme'])
  expect(calls[1].mask).not.toEqual(calls[0].mask)
  expect(calls[1].image).not.toEqual(calls[0].image)
})

async function stripedPhoto(page) {
  await page.goto('./#edit')
  const bytes = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 120
    c.height = 80
    const g = c.getContext('2d')
    g.fillStyle = '#ae5432'
    g.fillRect(0, 0, 60, 80)
    g.fillStyle = '#3687dd'
    g.fillRect(60, 0, 60, 80)
    return c.toDataURL().split(',')[1]
  })
  const chooser = page.waitForEvent('filechooser')
  await page.locator('#uploadPhoto').click()
  await (
    await chooser
  ).setFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(bytes, 'base64') })
  await expect(page.locator('#resolutionInfo')).toHaveText('120 × 80')
}
const pixels = (p) => p.locator('#result').evaluate((c) => c.toDataURL())

test('Camera, lighting and sampled palette remain editable after save and reload', async ({
  page,
}) => {
  await stripedPhoto(page)
  const original = await pixels(page)
  await page.locator('#temperature').fill('58')
  const warm = await pixels(page)
  expect(warm).not.toBe(original)
  await page.locator('#photoUndo').click()
  expect(await pixels(page)).toBe(original)
  await page.locator('#photoRedo').click()
  expect(await pixels(page)).toBe(warm)
  await page.getByRole('button', { name: 'Reset Temperature' }).click()
  expect(await pixels(page)).toBe(original)
  await page.locator('#photoUndo').click()
  expect(await pixels(page)).toBe(warm)
  await page.locator('#lighting summary').click()
  await page.locator('[data-place=key]').click()
  const stage = await page.locator('#result').boundingBox()
  await page.mouse.move(stage.x + 0.45 * stage.width, stage.y + 0.5 * stage.height)
  await page.mouse.down()
  await page.mouse.move(stage.x + 0.65 * stage.width, stage.y + 0.48 * stage.height, { steps: 3 })
  await page.mouse.up()
  await expect(page.locator('#keyPower')).toHaveValue('60')
  expect(Number(await page.locator('#keyX').inputValue())).toBeGreaterThan(58)
  const bright = await pixels(page)
  expect(bright).not.toBe(warm)
  await page.locator('#cameraPanel summary').click()
  await page.locator('#turn').fill('34')
  const angle = await pixels(page)
  expect(angle).not.toBe(bright)
  expect(
    await page.locator('#result').evaluate((c) => {
      const g = c.getContext('2d')
      // A right turn pulls the left edge toward the lens and the right away.
      return [g.getImageData(0, 0, 1, 1).data[3], g.getImageData(c.width - 1, 0, 1, 1).data[3]]
    }),
  ).toEqual([255, 0])
  await page.locator('#palettePanel summary').click()
  await page.locator('#samplePalette').click()
  await page.locator('#assetGrid button').last().click()
  await expect(page.locator('#sampledColors button').nth(2)).toBeVisible()
  await page.locator('#sampledColors button').first().click()
  await expect(page.locator('#photoMix')).toHaveValue('60')
  const tinted = await pixels(page)
  expect(tinted).not.toBe(angle)
  await page.locator('#savePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Edits saved')
  await page.reload()
  await page.locator('#resumePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('controls restored')
  await expect(page.locator('#turn')).toHaveValue('34')
  expect(await pixels(page)).toBe(tinted)
  await page.locator('#resetPhoto').click()
  expect(await pixels(page)).toBe(original)
  await page.locator('#photoUndo').click()
  expect(await pixels(page)).toBe(tinted)
})

test('Photo extension masks only added edges and restores precise center pixels', async ({
  page,
}) => {
  await stripedPhoto(page)
  const calls = await installMock(page)
  await pair(page)
  await page.locator('#expandPanel summary').click()
  await page.locator('#left').fill('50')
  await page.locator('#bottom').fill('25')
  await expect(page.locator('#resolutionInfo')).toHaveText('180 × 100')
  const preview = await pixels(page)
  await page.locator('#photoAI summary').click()
  await page.locator('#editPrompt').fill('Extend with sea grass')
  await page.locator('#editStrength').fill('88')
  await page.locator('#redrawPhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Redraw ready')
  expect(calls).toHaveLength(1)
  const { width, height, strength, mask, image } = calls[0]
  expect(strength).toBe(0.88)
  expect(
    await page.evaluate(
      async ({ width, height, mask, image }) => {
        const c = document.createElement('canvas')
        c.width = width
        c.height = height
        const g = c.getContext('2d')
        const samples = []
        for (const url of [mask, image]) {
          const img = new Image()
          img.src = url
          await img.decode()
          if (img.naturalWidth !== width || img.naturalHeight !== height) return null
          g.drawImage(img, 0, 0)
          samples.push(
            [
              [0.1, 0.5],
              [0.5, 0.5],
              [0.85, 0.5],
              [0.8, 0.95],
            ].map(([x, y]) => g.getImageData(x * width, y * height, 1, 1).data[0]),
          )
        }
        return samples
      },
      { width, height, mask, image },
    ),
  ).toEqual([
    [255, 0, 0, 255],
    [174, 174, 54, 54],
  ])
  const rendered = await pixels(page)
  expect(rendered).not.toBe(preview)
  const wrong = await page.locator('#result').evaluate((c) => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
    let errors = 0
    for (let i = 0; i < c.width * c.height; i++) {
      const x = i % c.width,
        y = Math.floor(i / c.width)
      const expected =
        x < 60 || y >= 80 ? [0, 255, 0, 255] : x < 120 ? [174, 84, 50, 255] : [54, 135, 221, 255]
      if (expected.some((n, k) => data[i * 4 + k] !== n)) errors++
    }
    return errors
  })
  expect(wrong).toBe(0)
  await page.locator('#photoUndo').click()
  expect(await pixels(page)).toBe(preview)
  await page.locator('#photoRedo').click()
  expect(await pixels(page)).toBe(rendered)
  await page.locator('#savePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Edits saved')
  await page.reload()
  await page.locator('#resumePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('controls restored')
  expect(await pixels(page)).toBe(rendered)
  expect(calls).toHaveLength(1)
})

test('Phone photo editor adjusts crop, sends a reference redraw and stops a new request', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await stripedPhoto(page)
  const calls = await installMock(page)
  await pair(page)
  await page.locator('#aspect').selectOption('1:1')
  await expect(page.locator('#resolutionInfo')).toHaveText('80 × 80')
  await page.locator('#photoAI summary').click()
  await page.locator('#editPrompt').fill('Change the light')
  await page.locator('#redrawPhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Redraw ready')
  expect(calls).toHaveLength(1)
  expect(calls[0].image).toMatch(/^data:image\/png/)
  expect(calls[0].mask).toBeUndefined()
  const previous = await pixels(page)
  let release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  await page.route('http://127.0.0.1:8789/generate', async (route) => {
    await pending
    await route.abort().catch(() => {})
  })
  await page.locator('#redrawPhoto').click()
  await page.locator('#cancelPhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Stopped')
  release()
  expect(await pixels(page)).toBe(previous)
  expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
})

for (const width of [1440, 390]) {
  test(
    'sessions group variations and restore rows independently from Files at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      await page.goto('./#image')
      const calls = await installMock(page)
      await expect(page.locator('#currentModel')).toHaveText('Choose model')
      expect(
        await page.locator('#currentModel').evaluate((el) => el.scrollWidth <= el.clientWidth),
      ).toBe(true)
      await pair(page)
      const sessions = page.getByLabel('Image session', { exact: true })
      const group = page.locator('#imageHistory .promptGroup')
      page.once('dialog', (dialog) => dialog.accept('Harbor sketches'))
      await page.locator('#newImageSession').click()
      await expect(sessions.locator('option:checked')).toHaveText('Harbor sketches')
      await page.locator('#description').fill('Coastal city')
      await page.locator('#moreSettings').click()
      await page.locator('#imageCount').selectOption('3')
      await page.locator('#imageSeed').fill('125')
      await page.locator('#submit').click()
      await expect(group.locator('article')).toHaveCount(3)
      await expect(group).toHaveCount(1)
      await expect(group.locator('h3')).toHaveText('Coastal city')
      await expect(group.locator('article small')).toHaveText([/Seed 127/, /Seed 126/, /Seed 125/])
      page.once('dialog', (dialog) => dialog.accept('Finals'))
      await page.locator('#renameImageSession').click()
      await expect(sessions.locator('option:checked')).toHaveText('Finals')
      await sessions.selectOption({ label: 'My images' })
      await expect(group).toHaveCount(0)
      await sessions.selectOption({ label: 'Finals' })
      await group.getByText('Remove row').click()
      await expect(group).toHaveCount(0)
      await page.reload()
      await expect(sessions.locator('option:checked')).toHaveText('Finals')
      await expect(group).toHaveCount(0)
      await page.locator('#showRemoved').check()
      await expect(group.locator('article')).toHaveCount(3)
      await page.goto('./#files')
      await expect(page.locator('#filesList article')).toHaveCount(3)
      await page.goto('./#image')
      await page.locator('#showRemoved').check()
      await group.getByText('Restore row').click()
      await expect(group).toHaveCount(0)
      await page.reload()
      await expect(group.locator('article')).toHaveCount(3)
      expect(calls.map((c) => c.seed)).toEqual([125, 126, 127])
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width + 1,
      )
    },
  )
}

async function saveResult(page, button) {
  const downloading = page.waitForEvent('download')
  await button.click()
  return readFile(await (await downloading).path())
}

test('image actions retry original inputs, export a batch and share only reviewed settings', async ({
  page,
}) => {
  await page.goto('./#image')
  const calls = await installMock(page)
  await reference(page, 0)
  await reference(page, 2)
  await page.locator('#referenceMix').fill('27')
  await page.locator('#referenceStrength').fill('74')
  await page.locator('#description').fill('Two piers at sunset')
  await page.locator('#imageStyle').selectOption('Clay')
  await page.locator('#imageAspect').selectOption('4:5')
  await page.locator('#moreSettings').click()
  await page.locator('#imageSeed').fill('987')
  await page.locator('#imageCount').selectOption('2')
  await pair(page)
  await page.locator('#submit').click()
  const results = page.locator('#imageHistory article')
  await expect(results).toHaveCount(2)
  await results.first().locator('[data-act=fav]').click()
  const bytes = await saveResult(page, page.getByText('Download ZIP', { exact: true }))
  const images = Object.values(unzipSync(bytes))
  expect(images).toHaveLength(2)
  for (const image of images)
    expect([...image.slice(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  const settings = JSON.parse(await saveResult(page, results.first().getByText('Share settings')))
  expect(settings).toEqual({
    format: 'openkrea-settings/1',
    prompt: 'Two piers at sunset',
    model: 'SDXL Base',
    style: 'Clay',
    aspect: '4:5',
    seed: 988,
    referenceCount: 2,
    quality: null,
    mix: 27,
    redraw: 74,
  })
  await page.reload()
  await expect(results.first().locator('[data-act=fav]')).toHaveClass(/marked/)
  await results.first().getByText('Retry').click()
  await expect(page.locator('#toast')).toContainText('Choose SDXL Base')
  expect(calls).toHaveLength(2)
  await pair(page)
  await results.first().getByText('Retry').click()
  await expect(results).toHaveCount(3)
  expect(calls[2]).toEqual(calls[1])
  await expect(page.locator('#references img')).toHaveCount(2)
  await page.locator('#description').fill('Unchanged draft')
  async function load(parameters) {
    const picker = page.waitForEvent('filechooser')
    await page.locator('#loadImageSettings').click()
    await (
      await picker
    ).setFiles({
      name: 'settings.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(parameters)),
    })
  }
  await load({ ...settings, image: 'https://untrusted.invalid/secret' })
  await expect(page.locator('#toast')).toContainText('valid OpenKrea')
  await expect(page.locator('#description')).toHaveValue('Unchanged draft')
  await load(settings)
  await expect(page.locator('#description')).toHaveValue('Two piers at sunset')
  await expect(page.locator('#imageSeed')).toHaveValue('988')
  await expect(page.locator('#references img')).toHaveCount(0)
  await expect(page.locator('#toast')).toContainText('Add 2 reference')
  await page.goto('./#files')
  await expect(page.locator('#filesList article')).toHaveCount(3)
  const project = unzipSync(await saveResult(page, page.locator('#exportFiles')))
  const meta = strFromU8(project['index.json'])
  expect(meta).not.toMatch(/generationContext|snapshot|data:image|safetensors|\.jpg/)
  expect(JSON.parse(meta)).toHaveLength(3)
  expect(calls).toHaveLength(3)
})

test('retrying a hosted result always reopens review without billing on cancellation', async ({
  page,
}) => {
  await page.goto('./#image')
  const calls = await installMock(page)
  await pair(page, 'fal')
  await page.locator('#description').fill('Sailing at dusk')
  await page.locator('#submit').click()
  await page.locator('#confirm').click()
  await page.locator('#imageHistory').getByText('Retry').click()
  await expect(page.locator('#bill')).toBeVisible()
  await page.locator('#cancel').click()
  expect(calls).toEqual([{ provider: 'fal', prompt: 'Sailing at dusk' }])
})

test('mobile retry waits for a missing Files reference to be restored', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#image')
  const calls = await installMock(page)
  await pair(page)
  await page.locator('#description').fill('First')
  await page.locator('#submit').click()
  const rows = page.locator('#imageHistory article')
  await expect(rows).toHaveCount(1)
  await rows.first().locator('[data-act=image]').click()
  await expect(page.locator('#dropMix canvas')).toBeVisible()
  await page.locator('#description').fill('Second')
  await page.locator('#submit').click()
  await expect(rows).toHaveCount(2)
  page.once('dialog', (d) => d.accept())
  await rows.last().locator('[data-act=delete]').click()
  await expect(rows).toHaveCount(1)
  await rows.first().getByText('Retry').click()
  await expect(page.locator('#toast')).toContainText('Restore the reference in Files')
  expect(calls).toHaveLength(2)
  await page.goto('./#files')
  await page.locator('[data-mode=trash]').click()
  await page.locator('#filesList article').getByText('Restore').click()
  await expect(page.locator('#filesList article')).toHaveCount(0)
  await page.goto('./#image')
  await rows.first().getByText('Retry').click()
  await expect(rows).toHaveCount(3)
  expect(calls[2]).toEqual(calls[1])
})

test('opening storage and receiving a background result preserve live composer controls', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const mount = new MutationObserver(() => {
      const button = document.querySelector('#pickModel')
      if (button) {
        window.originalPicker = button
        mount.disconnect()
      }
    })
    mount.observe(document, { childList: true, subtree: true })
  })
  await page.goto('./#image')
  await expect(page.locator('#imageSessions option')).toHaveCount(1)
  await expect(page.locator('#pickModel')).toBeVisible()
  expect(
    await page.evaluate(() => window.originalPicker === document.querySelector('#pickModel')),
  ).toBe(true)
  await page.locator('#description').fill('Draft in progress')
  await page.evaluate(() => {
    const image = document.createElement('canvas')
    window.dispatchEvent(
      new CustomEvent('new-image', {
        detail: { title: 'Previous request', src: image.toDataURL() },
      }),
    )
  })
  await expect(page.locator('#imageHistory article')).toHaveCount(1)
  await expect(page.locator('#description')).toBeFocused()
  await expect(page.locator('#description')).toHaveValue('Draft in progress')
  expect(
    await page.evaluate(() => window.originalPicker === document.querySelector('#pickModel')),
  ).toBe(true)
})

test('retry preserves exact crop bytes and purging a linked source clears private crops', async ({
  page,
}) => {
  await page.goto('./#image')
  const calls = await installMock(page)
  await pair(page)
  const rows = page.locator('#imageHistory article')
  await page.locator('#description').fill('Source')
  await page.locator('#submit').click()
  await expect(rows).toHaveCount(1)
  await rows.first().locator('[data-act=image]').click()
  await expect(page.locator('#dropMix canvas')).toBeVisible()
  await page.locator('#description').fill('Variation')
  await page.locator('#submit').click()
  await expect(rows).toHaveCount(2)
  await page.reload()
  await pair(page)
  // Reproduces a rounding difference in a second rasterization. A faithful
  // retry reuses the submitted image even when fresh canvas bytes would differ.
  await page.evaluate(() => {
    const encode = HTMLCanvasElement.prototype.toDataURL
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      if (this.width === 1024 && this.height === 1024) {
        const ctx = this.getContext('2d')
        if (ctx) {
          ctx.fillStyle = 'red'
          ctx.fillRect(0, 0, 1, 1)
        }
      }
      return encode.apply(this, args)
    }
  })
  await rows.first().getByText('Retry').click()
  await expect(rows).toHaveCount(3)
  expect(calls[1].image).toMatch(/^data:image\/png;base64,/)
  expect(calls[2]).toEqual(calls[1])
  const savedCrops = () =>
    page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open('openkrea-library')
        req.onsuccess = () => resolve(req.result)
        req.onerror = () => reject(req.error)
      })
      try {
        const files = await new Promise((resolve, reject) => {
          const req = db.transaction('items').objectStore('items').get('data')
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })
        const crops = files.flatMap((file) => file.generationContext?.referenceMix?.png || [])
        return await Promise.all(crops.map((crop) => new Promise((resolve, reject) => {
          const req = db.transaction('items').objectStore('items').get(crop.pictureRecord)
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        })))
      } finally {
        db.close()
      }
    })
  // Search every record, since a crop must not stay behind outside the list.
  const cropRecords = () =>
    page.evaluate((crop) => new Promise((resolve, reject) => {
      const open = indexedDB.open('openkrea-library')
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const req = open.result.transaction('items').objectStore('items').getAll()
        req.onerror = () => reject(req.error)
        req.onsuccess = () => {
          open.result.close()
          resolve(req.result.filter((value) => JSON.stringify(value).includes(crop)).length)
        }
      }
    }), calls[1].image)
  await expect.poll(savedCrops).toEqual([calls[1].image, calls[1].image])
  expect(await cropRecords()).toBe(1)
  // The mock produces identical green files. Both retries must remain linked to
  // the actual source, even though a newer result happens to have the same PNG.
  page.once('dialog', (d) => d.accept())
  await rows.last().locator('[data-act=delete]').click()
  await expect(rows).toHaveCount(2)
  await page.goto('./#files')
  await page.locator('[data-mode=trash]').click()
  await page.getByLabel('Select Source', { exact: true }).check()
  page.once('dialog', (d) => d.accept())
  await page.locator('#purgeFiles').click()
  await expect(page.locator('#filesList article')).toHaveCount(0)
  expect(await savedCrops()).toEqual([])
  expect(await cropRecords()).toBe(0)
  await page.goto('./#image')
  await rows.first().getByText('Retry').click()
  await expect(page.locator('#toast')).toContainText('Restore the reference in Files')
  expect(calls).toHaveLength(3)
})
