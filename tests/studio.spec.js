import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { priceCheck, priceList, quote } from './imagineart-fixture.mjs'
const preview = (page) => page.evaluate(() => document.querySelector('#preview').toDataURL())
const pixel = (page) =>
  page.evaluate(() => [
    ...document.querySelector('#preview').getContext('2d').getImageData(400, 400, 1, 1).data,
  ])
test.beforeEach(async ({ page }) => {
  await page.goto('./#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  await expect.poll(async () => (await pixel(page))[3]).toBe(255)
})
test('paint, undo, redo, freeze, save and reopen without network', async ({ page, context }) => {
  await context.setOffline(true)
  const prior = await preview(page)
  await page.locator('#drawing').click({ position: { x: 20, y: 20 } })
  await expect.poll(async () => (await preview(page)) !== prior).toBe(true)
  const edited = await preview(page)
  await page.locator('#undo').click()
  await expect.poll(async () => (await preview(page)) === prior).toBe(true)
  await page.locator('#redo').click()
  await expect.poll(async () => (await preview(page)) === edited).toBe(true)
  await page.locator('#freeze').click()
  await page.locator('#clear').click()
  expect((await preview(page)) === edited).toBe(true)
  await page.locator('#freeze').click()
  await expect.poll(async () => (await preview(page)) !== edited).toBe(true)
  await page.locator('#undo').click()
  await page.locator('#project').click()
  const file = page.waitForEvent('download')
  await page.locator('#saveProject').click()
  const path = await (await file).path()
  const doc = JSON.parse(await readFile(path, 'utf8'))
  expect(doc.nodes.at(-1).type).toBe('Line')
  await page.locator('#clear').click()
  await page.locator('#project').click()
  await page.locator('#projectFile').setInputFiles(path)
  await expect.poll(async () => (await preview(page)) === edited).toBe(true)
  await context.setOffline(false)
  await page.reload()
  await expect.poll(async () => (await preview(page)) === edited).toBe(true)
})
test('move shape, recolor, remove, undo, export PNG, import image', async ({ page }) => {
  await page.locator('#clear').click()
  await page.locator('#circle').click()
  await page.locator('#drawing').click()
  const before = await pixel(page)
  await page.locator('#select').click()
  const box = await page.locator('#drawing').boundingBox()
  const x = box.x + box.width / 2,
    y = box.y + box.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 50, y + 50, { steps: 10 })
  await page.mouse.up()
  await expect(page.locator('#remove')).toBeEnabled()
  await page.locator('#ink').fill('#ff0000')
  await page.locator('#remove').click()
  await page.locator('#undo').click()
  expect(await pixel(page)).toEqual(before)
  await page.locator('#download').click()
  await page.locator('#resolution').selectOption('2048')
  const file = page.waitForEvent('download')
  await page.locator('#savePng').click()
  const bytes = await readFile(await (await file).path())
  expect(bytes.readUInt32BE(16)).toBe(2048)
  expect(bytes.readUInt32BE(20)).toBe(2048)
  await page
    .locator('#imageFile')
    .setInputFiles({ name: 'image.png', mimeType: 'image/png', buffer: bytes })
  await expect(page.locator('#remove')).toBeEnabled()
})
test('mobile canvas stays within viewport', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(375)
  await page.locator('#examples').click()
  await page.getByText('Dunes', { exact: true }).click()
  await page.getByRole('button', { name: 'Mono' }).click()
  await expect(page.locator('#undo')).toBeEnabled()
})
for (const provider of ['comfyui', 'fal', 'replicate', 'imagineart']) {
  test('paired runner via ' + provider, async ({ page }) => {
    const calls = []
    let installed = false
    const image = await preview(page)
    await page.route('http://127.0.0.1:8789/**', async (route) => {
      const req = route.request()
      expect(req.headers().authorization).toBe('Bearer test-token')
      const url = new URL(req.url())
      if (url.pathname === '/status')
        return route.fulfill({
          json: {
            gpu: 'Test GPU',
            memoryGB: 16,
            vramGB: 6,
            diskGB: 20,
            providers: [provider],
            comfy: true,
            models: installed ? ['available.safetensors'] : [],
            recommendation: {
              id: 'sample',
              name: 'available.safetensors',
              gb: 4,
              license: 'Test',
              url: 'https://example.org/',
              installed,
            },
          },
        })
      if (url.pathname === '/install') {
        expect(req.postDataJSON()).toEqual({ id: 'sample', acceptLicense: true })
        installed = true
        return route.fulfill({ status: 202, json: { installing: true } })
      }
      if (provider === 'imagineart' && url.pathname === '/media') {
        expect(req.postDataJSON()).toEqual(priceCheck)
        return route.fulfill({ json: priceList })
      }
      expect(url.pathname).toBe('/generate')
      calls.push(req.postDataJSON())
      return route.fulfill({ json: { image } })
    })
    await page.locator('#connect').click()
    await page.locator('[data-route="advanced"]').click()
    await page.locator('#modelAdvanced summary').click()
    await page.locator('#provider').selectOption(provider)
    await page.locator('#token').fill('test-token')
    await page.locator('#pair').click()
    await expect(page.locator('#gpu')).toContainText('Test GPU')
    if (provider === 'comfyui') {
      await expect(page.locator('#install')).toBeDisabled()
      await expect(page.locator('#setupHelp')).toBeHidden()
      await expect(page.locator('#checkpointChoice')).toBeHidden()
      await page.locator('#consent').check()
      await page.locator('#install').click()
      await expect(page.locator('#checkpoint')).toHaveValue('available.safetensors')
    }
    await page.locator('#apply').click()
    await page.locator('#prompt').fill('A jug')
    await page.locator('#generate').click()
    if (provider !== 'comfyui') {
      await page.locator('#cancel').click()
      expect(calls).toHaveLength(0)
      await page.locator('#generate').click()
      await page.locator('#confirm').click()
    }
    await expect(page.locator('#mode')).toHaveText('Generated')
    expect(calls).toHaveLength(1)
    if (provider === 'comfyui') {
      expect(calls[0].image).toMatch(/^data:image\/png/)
      expect(calls[0].model).toBe('available.safetensors')
    } else expect(calls[0]).toEqual({
      provider, prompt: 'A jug', ...(provider === 'imagineart' && { quote }),
    })
    expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain('test-token')
  })
}
test('auto redraw coalesces local edits and discards stale results', async ({ page }) => {
  let release
  const gate = new Promise((resolve) => {
    release = resolve
  })
  const calls = []
  const image = await preview(page)
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('status'))
      return route.fulfill({
        json: {
          gpu: 'Test',
          memoryGB: 16,
          vramGB: 8,
          diskGB: 20,
          providers: ['comfyui'],
          comfy: true,
          models: ['custom.safetensors'],
          recommendation: null,
          reason: 'Test',
        },
      })
    calls.push(route.request().postDataJSON().prompt)
    if (calls.length === 1) await gate
    return route.fulfill({ json: { image } })
  })
  await page.locator('#connect').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption('comfyui')
  await page.locator('#token').fill('test-token')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  await page.locator('#prompt').fill('Poppies')
  await page.locator('#auto').check()
  await expect.poll(() => calls.length).toBe(1)
  await page.locator('#prompt').fill('A vase')
  await page.locator('#prompt').fill('A blue vase')
  await page.waitForTimeout(800)
  expect(calls).toHaveLength(1)
  release()
  await expect(page.locator('#mode')).toHaveText('Generated')
  expect(calls).toEqual(['Poppies', 'A blue vase'])
})
