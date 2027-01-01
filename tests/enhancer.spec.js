import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function start(page, w, h) {
  await page.goto('./#enhancer')
  const bytes = await page.evaluate(([width, height]) => {
    const c = document.createElement('canvas')
    c.width = width
    c.height = height
    const g = c.getContext('2d')
    const ramp = g.createLinearGradient(0, 0, width, height)
    ramp.addColorStop(0, '#d78629')
    ramp.addColorStop(1, '#2b61ab')
    g.fillStyle = ramp
    g.fillRect(0, 0, width, height)
    return c.toDataURL()
  }, [w, h])
  await page.locator('#uploadPhoto').click()
  await page.locator('#upload').setInputFiles({
    name: 'input.png', mimeType: 'image/png', buffer: Buffer.from(bytes.split(',')[1], 'base64'),
  })
  await expect(page.locator('#result')).toBeVisible()
}

const pixels = (page) => page.locator('#result').evaluate((canvas) => canvas.toDataURL())

async function connect(page) {
  await page.locator('#hardwareButton').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption('comfyui')
  await page.locator('#token').fill('local-test-session')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
}

for (const width of [1440, 390]) {
  test('restore and export a layered enhancement at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 840 })
    await start(page, 67, 43)
    await page.locator('#scale').selectOption('8×')
    await expect(page.locator('#resolutionInfo')).toHaveText('536 × 344')
    const raw = await pixels(page)
    await page.locator('#soften').fill('35')
    await page.locator('#texture').fill('51')
    await page.locator('#facePanel summary').click()
    const textured = await pixels(page)
    expect(textured).not.toBe(raw)
    await page.locator('#faceRestore').fill('95')
    const protectedFace = await pixels(page)
    expect(protectedFace).not.toBe(textured)
    await page.locator('#undoEnhance').click()
    expect(await pixels(page)).toBe(textured)
    await page.locator('#redoEnhance').click()
    expect(await pixels(page)).toBe(protectedFace)
    await page.locator('#enhanceColors summary').click()
    await page.locator('#sceneSource').click()
    await page.locator('#assetGrid button').last().click()
    await expect(page.locator('#sceneControls')).toBeVisible()
    await page.locator('#sceneMix').fill('74')
    await page.locator('#enhanceView').selectOption('Side by side')
    await expect(page.locator('#before')).toBeVisible()
    const expected = await pixels(page)
    expect(expected).not.toBe(protectedFace)
    await page.locator('#saveEnhance').click()
    await expect(page.locator('#enhanceStatus')).toContainText('Saved on this device')
    await page.reload()
    await page.locator('#resumeEnhance').click()
    await page.locator('.enhanceSaved').getByText('Saved edit').click()
    await expect(page.locator('#sceneMix')).toHaveValue('74')
    await expect(page.locator('#enhanceView')).toHaveValue('Side by side')
    expect(await pixels(page)).toBe(expected)
    const download = page.waitForEvent('download')
    await page.locator('#exportArt').click()
    const bytes = await readFile(await (await download).path())
    expect(bytes.readUInt32BE(16)).toBe(536)
    expect(bytes.readUInt32BE(20)).toBe(344)
    const exported = await page.evaluate(async (png) => {
      const img = new Image()
      img.src = png
      await img.decode()
      const copy = document.createElement('canvas')
      copy.width = img.width
      copy.height = img.height
      copy.getContext('2d').drawImage(img, 0, 0)
      return copy.toDataURL()
    }, 'data:image/png;base64,' + bytes.toString('base64'))
    expect(exported).toBe(expected)
  })
}

test('tiled jobs use a single seed, blend seams and stop without replacing good pixels', async ({ page }) => {
  const inputs = []
  await start(page, 301, 211)
  let block
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status')) return route.fulfill({
      json: { providers: ['comfyui', 'fal'], models: ['Z-Image Turbo'], comfy: true, gpu: 'Test' },
    })
    const input = route.request().postDataJSON()
    inputs.push(input)
    if (block) await block
    const image = await page.evaluate((n) => {
      const c = document.createElement('canvas')
      const ctx = c.getContext('2d')
      ctx.fillStyle = n === 1 ? '#444' : '#bbb'
      ctx.fillRect(0, 0, c.width, c.height)
      return c.toDataURL()
    }, inputs.length)
    await route.fulfill({ json: { image } }).catch(() => {})
  })
  await connect(page)
  await page.locator('#creativeDetail summary').click()
  await page.locator('#enhanceModel').selectOption('tiles')
  await page.locator('#scene').selectOption('Landscape')
  await page.locator('#sharp').fill('0')
  await page.locator('#enhanceDetail').click()
  await expect(page.locator('#detailInfo')).toContainText('602 × 422')
  await page.locator('#detailColor').uncheck()
  await page.locator('#resemblance').fill('0')
  expect(inputs).toHaveLength(2)
  expect(inputs[0].prompt).toContain('foliage')
  expect(inputs[0].seed).toBe(inputs[1].seed)
  expect(inputs[0].image).not.toBe(inputs[1].image)
  const ramp = await page.locator('#result').evaluate((c) => {
    const ctx = c.getContext('2d')
    return [200, 300, 400].map((x) => ctx.getImageData(x, 100, 1, 1).data[0])
  })
  expect(ramp[0]).toBeLessThan(ramp[1])
  expect(ramp[1]).toBeLessThan(ramp[2])
  const good = await pixels(page)
  await page.locator('#showSeams').check()
  await expect(page.locator('#tileGuides i')).toHaveCount(1)
  let resume
  block = new Promise((resolve) => { resume = resolve })
  await page.locator('#enhanceDetail').click()
  await expect.poll(() => inputs.length).toBe(3)
  await page.locator('#stopEnhance').click()
  await expect(page.locator('#enhanceStatus')).toContainText('Stopped')
  resume()
  expect(await pixels(page)).toBe(good)
  await page.locator('#enhanceModel').selectOption('fal')
  page.once('dialog', (d) => d.dismiss())
  await page.locator('#enhanceDetail').click()
  expect(inputs).toHaveLength(3)
})

test('a reviewed paid enhancement job survives reload and can be cancelled without another upload', async ({ page }) => {
  const calls = []
  await start(page, 104, 88)
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status')) return route.fulfill({
      json: { providers: ['comfyui', 'fal'], models: ['Z-Image Turbo'], comfy: true, gpu: 'Test' },
    })
    const input = route.request().postDataJSON()
    calls.push(input)
    const json = input.action === 'submit' ? { requestId: 'confirmed-1' }
      : { status: input.action === 'cancel' ? 'Cancellation requested' : 'IN_QUEUE' }
    return route.fulfill({ json })
  })
  await connect(page)
  await page.locator('#creativeDetail summary').click()
  await page.locator('#enhanceModel').selectOption('fal')
  await page.locator('#detailPrompt').fill('Soft linen')
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('Soft linen')
    await dialog.accept()
  })
  await page.locator('#enhanceDetail').click()
  await expect(page.locator('#enhanceStatus')).toContainText('Queued at fal')
  await page.reload()
  await page.locator('#resumeEnhance').click()
  await page.locator('.enhanceSaved').getByText('Check fal job').click()
  await expect(page.locator('#enhanceDetail')).toHaveText('Set up fal key')
  await connect(page)
  await expect(page.locator('#enhanceDetail')).toHaveText('Check paid job')
  await page.locator('#stopEnhance').click()
  await expect(page.locator('#enhanceStatus')).toContainText('Cancellation requested')
  expect(calls.filter((call) => call.action === 'submit')).toHaveLength(1)
  expect(calls[0]).toMatchObject({ confirmed: true, factor: 2, prompt: 'Soft linen' })
  expect(calls.at(-1)).toEqual({ kind: 'enhance', requestId: 'confirmed-1', action: 'cancel' })
})
