import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { priceCheck, priceList, quote } from './imagineart-fixture.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })

async function runner(page, baseURL, providers = ['fal', 'replicate', 'imagineart', 'comfyui']) {
  const jobs = []
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 32
    const context = c.getContext('2d')
    context.fillStyle = '#dd8712'
    context.fillRect(0, 0, 32, 32)
    return c.toDataURL()
  })
  await page.route('**/*', (route) => {
    const request = route.request()
    if (request.url().startsWith(baseURL)) return route.continue()
    if (request.url() === 'http://127.0.0.1:8789/status')
      return route.fulfill({
        json: { gpu: 'Fixture', comfy: true, models: ['fixture.safetensors'], providers },
      })
    if (request.url() === 'http://127.0.0.1:8789/media') {
      expect(request.postDataJSON()).toEqual(priceCheck)
      return route.fulfill({ json: priceList })
    }
    if (request.url() !== 'http://127.0.0.1:8789/generate') return route.abort()
    const data = request.postDataJSON()
    jobs.push(data)
    return route.fulfill({ json: { image } })
  })
  return jobs
}

async function connect(page, provider = 'fal') {
  await expect(page.locator('#provider')).toHaveValue(provider)
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('private-test-pairing')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
}
async function template(page, name) {
  await page.goto('./#nodes')
  await button(page, 'Starters').click()
  const tile = page.locator('.nodeTiles button').filter({ hasText: name })
  await expect(tile).toContainText('Paid images')
  await tile.click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('paid image')
}
async function importApp(page, rows) {
  await page.goto('./#apps')
  await page.locator('.appLibrary [type=file]').setInputFiles({
    name: 'workflow.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        name: 'Imported print',
        format: 'openkrea-app/1',
        entries: rows,
      }),
    ),
  })
}

const hosted = {
  id: 1,
  type: 'hosted',
  provider: 'replicate',
  value: 'Sunrise',
  x: 45,
  y: 35,
  parents: [],
}
const output = { id: 2, type: 'output', parents: [[1]], x: 320, y: 40 }

test('paid graph requires review after pairing and caches results across downstream changes', async ({
  page,
  baseURL,
}) => {
  const jobs = await runner(page, baseURL)
  await template(page, 'Hosted print')
  await page.locator('.graph-hosted textarea').fill('Illustration of a mossy wall')
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved')
  await button(page, 'Save image').click()
  await expect(page.locator('.hostedReview')).toHaveCount(0)
  await button(page, 'Run graph').click()
  await connect(page)
  expect(jobs).toHaveLength(0)
  await button(page, 'Run graph').click()
  await expect(page.locator('.hostedReview strong')).toHaveText('fal · FLUX.1 Schnell')
  await expect(page.locator('.hostedReview pre')).toHaveText('Illustration of a mossy wall')
  await button(page, 'Cancel').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Cancelled')
  expect(jobs).toHaveLength(0)
  await button(page, 'Run graph').click()
  await button(page, 'Send paid request').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 3')
  await page.locator('.graph-print select').selectOption('Cyanotype')
  await button(page, 'Run graph').click()
  await expect(page.locator('.hostedReview')).toHaveCount(0)
  await button(page, 'Save image').click()
  await expect(page.locator('#filesList article')).toHaveCount(2)
  expect(jobs).toEqual([{ provider: 'fal', prompt: 'Illustration of a mossy wall' }])
})

test('phone prompt editor can switch hosted providers without generation and save a reusable app', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const jobs = await runner(page, baseURL)
  await template(page, 'Hosted print')
  await button(page, 'Prompts').click()
  await page.locator('.graphPrompts select').selectOption('imagineart')
  await page.locator('.graphPrompts textarea').fill('Red flowers')
  await button(page, 'Apply edits').click()
  await button(page, 'Save as app').click()
  await expect(page.locator('.appInputs select')).toHaveValue('imagineart')
  await expect(page.locator('.appInputs textarea')).toHaveValue('Red flowers')
  await page.locator('.appInputs textarea').fill('Red glass sculpture')
  expect(jobs).toHaveLength(0)
  await button(page, 'Run app').click()
  await connect(page, 'imagineart')
  await button(page, 'Run app').click()
  await expect(page.locator('.hostedReview')).toContainText('ImagineArt 1.5 · $0.05 for one image')
  await expect(page.locator('.hostedReview pre')).toHaveText('Red glass sculpture')
  expect(
    await page
      .locator('.hostedReview')
      .evaluate((dialog) => dialog.scrollWidth - dialog.clientWidth),
  ).toBe(0)
  await button(page, 'Send paid request').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  await button(page, 'Run app').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  await button(page, 'New image on next run').click()
  expect(jobs).toEqual([{ provider: 'imagineart', prompt: 'Red glass sculpture', quote }])
  await button(page, 'Run app').click()
  await expect(page.locator('.hostedReview')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.appOutput')).toContainText('Cancelled')
  const download = page.waitForEvent('download')
  await button(page, 'Export app').click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(JSON.parse(text).entries[0]).toMatchObject({
    provider: 'imagineart',
    value: 'Red flowers',
  })
  expect(text).not.toContain('private-test-pairing')
  expect(text).not.toContain('data:image')
  expect(jobs).toHaveLength(1)
  expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
})

test('two-provider comparison checks every key first, then requests one confirmation per uncached node', async ({
  page,
  baseURL,
}) => {
  const jobs = await runner(page, baseURL)
  await template(page, 'Provider comparison')
  await button(page, 'Run graph').click()
  await connect(page, 'replicate')
  await button(page, 'Run graph').click()
  await expect(page.locator('.hostedReview small')).toContainText('1 of 2')
  await button(page, 'Send paid request').click()
  await expect(page.locator('.hostedReview small')).toContainText('2 of 2')
  await button(page, 'Cancel').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Cancelled')
  expect(jobs.map((job) => job.provider)).toEqual(['replicate'])
  await button(page, 'Run graph').click()
  await expect(page.locator('.hostedReview small')).toContainText('1 of 1')
  await expect(page.locator('.hostedReview strong')).toContainText('ImagineArt')
  await button(page, 'Send paid request').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 4')
  expect(jobs.map((job) => job.provider)).toEqual(['replicate', 'imagineart'])
  await page.goto('./#files')
  await expect(page.locator('#filesList article')).toHaveCount(2)
})

test('a missing key blocks the entire comparison before payment', async ({ page, baseURL }) => {
  const jobs = await runner(page, baseURL, ['replicate'])
  await template(page, 'Provider comparison')
  await button(page, 'Run graph').click()
  await connect(page, 'replicate')
  await button(page, 'Run graph').click()
  await expect(page.locator('#provider')).toHaveValue('imagineart')
  await expect(page.locator('#apply')).toBeDisabled()
  await expect(page.locator('.hostedReview')).toHaveCount(0)
  expect(jobs).toHaveLength(0)
})

test('imported paid prompts stay inert, strip unknown parameters, and stop on navigation', async ({
  page,
  baseURL,
}) => {
  const jobs = await runner(page, baseURL)
  const prompt = '<img src=x onerror="window.injected=true">'
  await importApp(page, [
    { ...hosted, value: prompt, image: 'private', token: 'other', url: 'https://other.example' },
    output,
  ])
  await expect(page.locator('.appInputs textarea')).toHaveValue(prompt)
  const download = page.waitForEvent('download')
  await button(page, 'Export app').click()
  const text = await readFile(await (await download).path(), 'utf8')
  expect(JSON.parse(text).entries[0]).toEqual({ ...hosted, value: prompt })
  await button(page, 'Run app').click()
  await connect(page, 'replicate')
  await button(page, 'Run app').click()
  await expect(page.locator('.hostedReview pre')).toHaveText(prompt)
  await expect(page.locator('.hostedReview img')).toHaveCount(0)
  await page.goto('./#home')
  await expect(page.locator('.hostedReview')).toHaveCount(0)
  expect(jobs).toHaveLength(0)
})

test('hosted output passes into local redraw with independent engine settings', async ({
  page,
  baseURL,
}) => {
  const jobs = await runner(page, baseURL)
  const redraw = {
    id: 3,
    type: 'redraw',
    parents: [[1]],
    x: 260,
    y: 35,
    value: 'Wash in ink',
    strength: 44,
    seed: 35,
  }
  await importApp(page, [hosted, redraw, { ...output, parents: [[3]] }])
  await button(page, 'Run app').click()
  await connect(page, 'replicate')
  await button(page, 'Run app').click()
  await expect(page.locator('#provider')).toHaveValue('comfyui')
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#apply').click()
  expect(jobs).toHaveLength(0)
  await button(page, 'Run app').click()
  await button(page, 'Send paid request').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  expect(jobs[0]).toEqual({ provider: 'replicate', prompt: 'Sunrise' })
  expect(jobs[1]).toMatchObject({
    provider: 'comfyui',
    strength: 0.44,
    seed: 35,
    prompt: 'Wash in ink',
  })
  expect(jobs[1].image).toMatch(/^data:image\/png/)
  expect(jobs).toHaveLength(2)
})

test('leaving a comparison during an approved job preserves its original and stops the next node', async ({
  page,
  baseURL,
}) => {
  const jobs = await runner(page, baseURL)
  let resume
  const hold = new Promise((resolve) => (resume = resolve))
  await page.route('http://127.0.0.1:8789/generate', async (route) => {
    await hold
    await route.fallback()
  })
  await template(page, 'Provider comparison')
  await button(page, 'Run graph').click()
  await connect(page, 'replicate')
  await button(page, 'Run graph').click()
  const submitted = page.waitForRequest('http://127.0.0.1:8789/generate')
  await button(page, 'Send paid request').click()
  await submitted
  await page.evaluate(() => (location.hash = 'files'))
  await expect(page.locator('#filesList')).toBeAttached()
  resume()
  await expect(page.locator('#filesList article')).toHaveCount(1)
  await expect(page.locator('.hostedReview')).toHaveCount(0)
  expect(jobs.map((job) => job.provider)).toEqual(['replicate'])
})
