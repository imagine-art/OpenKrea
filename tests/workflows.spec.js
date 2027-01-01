import { test, expect } from '@playwright/test'

const model = 'sd_xl_base_1.0.safetensors'
const weights = 'https://fal.media/sample.safetensors'
const button = (page, name) => page.getByRole('button', { name, exact: true })
async function mock(page) {
  const jobs = []
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 16
    c.getContext('2d').fillRect(0, 0, 16, 16)
    return c.toDataURL()
  })
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const url = route.request().url()
    if (url.endsWith('/status'))
      return route.fulfill({
        json: {
          comfy: true,
          gpu: 'Local',
          models: ['fixture.safetensors', model],
          providers: ['comfyui', 'fal'],
        },
      })
    const data = route.request().postDataJSON()
    jobs.push(data)
    if (url.endsWith('/agent'))
      return route.fulfill({
        json: data.messages
          ? { text: 'A camera tracks the morning light.' }
          : { models: ['local'] },
      })
    if (url.endsWith('/media'))
      return route.fulfill({
        json:
          data.action === 'submit'
            ? { requestId: 'example' }
            : { status: 'COMPLETED', url: weights },
      })
    return route.fulfill({ json: { image } })
  })
  return jobs
}
async function pair(page, provider = 'comfyui') {
  await page.locator('#hardwareButton').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption(provider)
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
}
async function template(page, name) {
  await page.goto('./#nodes')
  await button(page, 'Starters').click()
  await page.locator('.nodeTiles button').filter({ hasText: name }).click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Run graph')
}
test('mobile bottom navigation, brief templates and More search open real tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#home')
  await expect(page.locator('#rail a:visible')).toHaveCount(4)
  expect(await page.locator('#rail').boundingBox()).toMatchObject({
    x: 16,
    y: 780,
    width: 358,
    height: 48,
  })
  await page.locator('.briefCard').filter({ hasText: 'Lakeside shots' }).click()
  await expect(page.locator('#brief')).toHaveValue(/lakeside/)
  await page.locator('#rail [data-tool=video]').click()
  await expect(page).toHaveURL(/#video$/)
  await page.locator('#collapse').click()
  await expect(page.locator('#sidebar')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('#sidebar')).toBeHidden()
  await page.locator('#findMore').click()
  await page.locator('#query').fill('nodes')
  await page.locator('#matches [data-tool=nodes]').click()
  await expect(page.locator('#projectTabs')).toBeVisible()
})
test('model search opens settings for the installed checkpoint without submitting', async ({
  page,
}) => {
  const jobs = await mock(page)
  await page.goto('./#home')
  await expect(page.locator('.modelTile')).toHaveCount(17)
  await expect(page.locator('.modelTile').filter({ hasText: 'Kling 2.6' })).toContainText('Paid · Key required')
  await page.getByLabel('Model provider').selectOption('ComfyUI')
  await expect(page.locator('.modelTile')).toHaveCount(3)
  await expect(page.locator('.modelTile').first()).toContainText('Z-Image Turbo')
  await page.getByLabel('Model or provider').fill('sdxl')
  await page.locator('.modelTile').click()
  await expect(page.locator('#provider')).toHaveValue('comfyui')
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await expect(page.locator('#checkpoint')).toHaveValue(model)
  await page.locator('#apply').click()
  await expect(page.locator('#currentModel')).toContainText('SDXL Base')
  expect(jobs).toHaveLength(0)
})
test('Home agent brief through Ollama to an editable video draft', async ({ page }) => {
  const jobs = await mock(page)
  await page.goto('./#home')
  await pair(page)
  await page.getByLabel('Creative brief').fill('Plan a camera move')
  await page.locator('#agentSpotlight button').click()
  await page.locator('#agentConnect').click()
  await expect(page.locator('#agentModel')).toHaveValue('local')
  await page.locator('#askAgent').click()
  await page.locator('#agentFilm').click()
  await expect(page.locator('.mediaStudio textarea')).toHaveValue(
    'A camera tracks the morning light.',
  )
  expect(jobs).toHaveLength(2)
  expect(jobs[1].messages[0].content).toBe('Plan a camera move')
})
test('train rights reset and finished weights transfer with trigger, no automatic generation', async ({
  page,
}) => {
  const jobs = await mock(page)
  await page.goto('./#train')
  await pair(page, 'fal')
  await button(page, 'Learn more').click()
  await expect(page.locator('.mediaStudio dialog')).toContainText('Pick different subjects in the same style')
  await page.keyboard.press('Escape')
  await page.locator('#composeMedia').click()
  await page.locator('[name=rights]').check()
  await page
    .locator('[name=dataset]')
    .setInputFiles(
      ['docs/runs/image/output.png', 'docs/brand/hero.jpg', 'docs/runs/subject/output.png'],
    )
  await expect(page.locator('[name=rights]')).not.toBeChecked()
  await page.locator('[name=rights]').check()
  await page.locator('[name=trigger]').fill('CITRUS')
  page.once('dialog', (d) => d.accept())
  await page.locator('.mediaStudio [type=submit]').click()
  await button(page, 'Check status').click()
  await button(page, 'Generate with this LoRA').click()
  await expect(page.locator('[name=path]')).toHaveValue(weights)
  await expect(page.locator('.mediaStudio textarea')).toHaveValue('CITRUS ')
  expect(jobs.map((j) => j.action)).toEqual(['submit', 'status'])
})
test('local text nodes cache renders, save projects and run versioned apps with new prompts', async ({
  page,
}) => {
  const jobs = await mock(page)
  await template(page, 'Local prompt study')
  await pair(page)
  await page.locator('.graph-generate textarea').fill('Linen and morning light')
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved')
  await button(page, 'Restore').click()
  await expect(page.locator('.graph-generate textarea')).toHaveValue('Linen and morning light')
  expect(jobs).toHaveLength(0)
  await button(page, 'Run graph').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 3')
  expect(jobs[0]).toMatchObject({
    provider: 'comfyui',
    prompt: 'Linen and morning light',
    seed: 31,
  })
  expect(jobs[0].image).toBeUndefined()
  await page.locator('.graph-print select').selectOption('Riso')
  await button(page, 'Run graph').click()
  await button(page, 'Save as app').click()
  await page.locator('.appInputs textarea').fill('New prompt')
  expect(jobs).toHaveLength(1)
  await button(page, 'Run app').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  expect(jobs[1].prompt).toBe('New prompt')
  await button(page, 'Save to Files').click()
  await page.goto('./#files')
  await expect(page.locator('#filesList article')).toHaveCount(1)
})
test('redraw nodes never fall back to a paid engine and validate the source before running', async ({
  page,
}) => {
  const jobs = await mock(page)
  await template(page, 'Sketch variations')
  await pair(page, 'fal')
  await button(page, 'Run graph').click()
  await expect(page.locator('#provider')).toHaveValue('comfyui')
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#apply').click()
  await button(page, 'Save as app').click()
  await button(page, 'Run app').click()
  await expect(page.locator('.appOutput')).toContainText('Choose an image')
  expect(jobs).toHaveLength(0)
  await button(page, 'Select asset').click()
  await page.locator('#assetGrid button').nth(1).click()
  await expect(page.locator('.appInputs img')).toBeVisible()
  await button(page, 'Run app').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  expect(jobs).toHaveLength(1)
  expect(jobs[0]).toMatchObject({ provider: 'comfyui', strength: 0.55, seed: 12, width: 512 })
  expect(jobs[0].image).toMatch(/^data:image\/png/)
  await button(page, 'Use in Image').click()
  await expect(page.locator('#referencePanel')).toBeVisible()
})

test('mobile Video model selector opens the selected form without an upload', async ({ page }) => {
  const jobs = await mock(page)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#video')
  await page.locator('#samplePick').click()
  await expect(page.locator('.videoModels > button')).toHaveCount(7)
  await expect(page.locator('.videoModels > button').filter({ hasText: 'Seedance 2.5' })).toContainText('fal key · Paid')
  await page.locator('.videoModels button').filter({ hasText: '5B' }).click()
  await expect(page).toHaveURL(/#animate$/)
  await expect(page.locator('#mediaUpload')).toBeVisible()
  expect(jobs).toHaveLength(0)
})

test('Home featured sequence, contextual navigation and gallery handoff', async ({ page }) => {
  await page.goto('./#home')
  await page.locator('#spotlight .primary').click()
  await expect(page.locator('.seqStrip button')).toHaveCount(3)
  await page.locator('#sidebar [data-related=video]').click()
  await page.locator('#matches [data-tool=video-editor]').click()
  await expect(page.locator('.movieDesk')).toBeVisible()
  await page.goto('./#home')
  await page.locator('#homeGallery').fill('boot')
  await expect(page.locator('#homeFeed button')).toHaveCount(1)
  await page.locator('#homeFeed button').click()
  await page.locator('.galleryDetails').getByText('Use in Image').click()
  await expect(page.locator('#dropMix canvas')).toBeVisible()
})
test('Agent category selection and separate local chats survive reload', async ({ page }) => {
  const jobs = await mock(page)
  await page.goto('./#agent')
  await pair(page)
  await page.locator('#agentConnect').click()
  await expect(page.locator('#agentModel')).toHaveValue('local')
  await page.locator('.agentFilters').getByText('Campaigns').click()
  await expect(page.locator('.templateGrid button')).toHaveCount(2)
  await page.locator('.templateGrid button').first().click()
  await page.locator('#askAgent').click()
  await expect(page.locator('#conversation .assistant')).toHaveCount(1)
  await page.locator('#agentThreads button').first().click()
  await page.locator('#brief').fill('A small lighthouse')
  await page.locator('#askAgent').click()
  await expect(page.locator('#conversation .assistant')).toHaveCount(1)
  expect(jobs.at(-1).messages).toHaveLength(1)
  await page.reload()
  await expect(page.locator('#agentThreads button')).toHaveCount(3)
  await page.locator('#agentThreads button').last().click()
  await expect(page.locator('#conversation .user')).toContainText('red boot')
})
test('Enhancer renders a local detail layer and allows nondestructive mixing', async ({ page }) => {
  const jobs = await mock(page)
  await page.goto('./#enhancer')
  await pair(page)
  await page.locator('#samplePick').click()
  await page.locator('.videoModels').getByText('Creative details', { exact: false }).click()
  await page.locator('#assetGrid button').first().click()
  await page.locator('#scale').selectOption('1×')
  await page.locator('#sharp').fill('0')
  const pixel = () =>
    page.locator('#result').evaluate((c) => [...c.getContext('2d').getImageData(4, 4, 1, 1).data])
  const original = await pixel()
  await page.locator('#detailPrompt').fill('Fine grain')
  await page.locator('#enhanceDetail').click()
  await expect(page.locator('#detailInfo')).toContainText('Detail layer')
  expect(jobs[0]).toMatchObject({
    provider: 'comfyui',
    strength: 0.33,
    prompt: 'Fine grain',
    width: 512,
    height: 512,
  })
  await page.locator('#detailColor').uncheck()
  await page.locator('#resemblance').fill('0')
  expect(await pixel()).not.toEqual(original)
  await page.locator('#clearDetail').click()
  expect(await pixel()).toEqual(original)
  expect(jobs).toHaveLength(1)
})

test('An Ollama vision request includes the chosen photo once', async ({ page }) => {
  const requests = await mock(page)
  await page.goto('./#agent')
  await pair(page)
  await page.locator('#agentConnect').click()
  await expect(page.locator('#agentModel')).toHaveValue('local')
  await page.locator('#agentAdd').click()
  await page.locator('#agentAssets').click()
  await page.locator('#assetGrid button').nth(1).click()
  await expect(page.locator('#agentPhoto')).toContainText('colors')
  expect(requests).toHaveLength(1)
  await page.locator('#brief').fill('Frame the product')
  await page.locator('#askAgent').click()
  await expect(page.locator('#conversation .assistant')).toHaveCount(1)
  const image = requests[1].messages[0].images[0]
  expect(Buffer.from(image, 'base64').subarray(0, 3)).toEqual(Buffer.from([255, 216, 255]))
  expect(requests[1].messages[0].content).toContain('Reference:')
  await page.locator('#brief').fill('Add backlighting')
  await page.locator('#askAgent').click()
  await expect(page.locator('#conversation .assistant')).toHaveCount(2)
  expect(requests[2].messages.every((m) => !m.images)).toBe(true)
})
