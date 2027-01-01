import { test, expect } from '@playwright/test'
import { priceCheck, priceList, quote } from './imagineart-fixture.mjs'

const token = 'private-test-launcher-token'
const origin = 'http://127.0.0.1:43876'
const file = 'sd_xl_base_1.0.safetensors'
const turbo = {
  id: 'z-image',
  name: 'Z-Image Turbo',
  gb: 12.2,
  installed: true,
  license: 'Apache-2.0',
  url: 'https://huggingface.co/Comfy-Org/Z-Image-Turbo',
}
async function launcher(page, extra = {}) {
  const state = {
    gpu: 'Fixture',
    vramGB: 8,
    memoryGB: 16,
    diskGB: 20,
    providers: ['comfyui', 'fal'],
    comfy: true,
    models: [file],
    ...extra,
  }
  const calls = []
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    const g = c.getContext('2d')
    g.fillStyle = '#295999'
    g.fillRect(0, 0, c.width, c.height)
    return c.toDataURL()
  })
  await page.addInitScript(
    (cfg) => {
      window.__OPEN_STUDIO__ = Object.freeze(cfg)
    },
    { token, origin },
  )
  await page.route(origin + '/**', async (route) => {
    const req = route.request()
    expect(req.headers().authorization).toBe('Bearer ' + token)
    if (req.url() === origin + '/status') {
      if (state.installing && state.progress === 50 && state.sentProgress) {
        state.installing = false
        state.models.push(turbo.name)
        state.recommendation.installed = true
      }
      if (state.installing) state.sentProgress = true
      return route.fulfill({ json: state })
    }
    if (req.url() === origin + '/media') {
      expect(req.postDataJSON()).toEqual(priceCheck)
      return route.fulfill({ json: priceList })
    }
    calls.push(req.postDataJSON())
    if (req.url() === origin + '/install') {
      if (req.postDataJSON().id === 'z-image') {
        state.installing = true
        state.progress = 50
      } else {
        state.models = [file]
        const selected =
          state.manualOptions?.find((m) => m.id === req.postDataJSON().id) || state.recommendation
        selected.installed = true
      }
      return route.fulfill({ json: {} })
    }
    expect(req.url()).toBe(origin + '/generate')
    return route.fulfill({ json: { image } })
  })
  return calls
}

test('phone setup hides technical options and links to working browser and Colab tools', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#image?setup=auto')
  await expect(page.locator('#automaticChoice')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#modelConnection')).toHaveText('Browser ready')
  await expect(page.locator('#guidedName')).toHaveText('Browser filters')
  for (const id of [
    'token',
    'provider',
    'friendlyModel',
    'checkpoint',
    'setupHelp',
    'downloadReview',
  ])
    await expect(page.locator('#' + id)).toBeHidden()
  expect(await page.locator('#settings').innerText()).not.toMatch(
    /npm |token|127\.0\.0\.1|safetensors/,
  )
  await expect(page.locator('#getLocal')).toHaveAttribute(
    'href',
    'https://github.com/imagine-art/OpenKrea/releases/latest',
  )
  await page.locator('#useNotebook').click()
  await expect(page.locator('#colabDialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.locator('#pickModel').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#useModel').click()
  await expect(page.locator('#live')).toBeVisible()
  await expect(page.locator('#filters')).toBeVisible()
})

test('launcher pairs in memory on a dynamic port and renders with a manually selected restricted model', async ({
  page,
}) => {
  const calls = await launcher(page)
  await page.goto('./#image')
  await page.locator('#pickModel').click()
  await page.locator('[data-route="advanced"]').click()
  await expect(page.locator('#modelConnection')).toHaveText('Local app connected')
  await expect(page.locator('#currentModel')).toHaveText('Choose model')
  await expect(page.locator('#guidedName')).toHaveText('Browser filters')
  await page.locator('#manualChoice').click()
  await page.locator('#friendlyModel').selectOption('sdxl')
  await expect(page.locator('#modelSummary')).toContainText('OpenRAIL')
  await expect(page.locator('#guidedName')).toHaveText('SDXL Base')
  await expect(page.locator('#getLocal')).toBeHidden()
  expect(
    await page.evaluate(() => [
      window.__OPEN_STUDIO__,
      document.querySelector('#token').value,
      JSON.stringify([localStorage, sessionStorage]),
    ]),
  ).toEqual([undefined, '', expect.not.stringContaining(token)])
  await page.locator('#useModel').click()
  await expect(page.locator('#currentModel')).toHaveText('SDXL Base')
  await page.locator('#description').fill('Willow')
  await page.locator('#submit').click()
  await expect(page.locator('#imageHistory article')).toHaveCount(1)
  expect(calls).toEqual([
    expect.objectContaining({ provider: 'comfyui', model: file, width: 1024, prompt: 'Willow' }),
  ])
})
test('automatic on limited hardware stays free and choosing a paid model still requires confirmation', async ({
  page,
}) => {
  const calls = await launcher(page, { vramGB: 2 })
  await page.goto('./#image?setup=manual')
  await expect(page.locator('#modelConnection')).toHaveText('Local app connected')
  await expect(page.locator('#manualChoice')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#friendlyModel').selectOption('sdxl')
  await expect(page.locator('#nextTitle')).toContainText('more memory')
  await expect(page.locator('#useModel')).toBeHidden()
  await page.locator('#automaticChoice').click()
  await expect(page.locator('#guidedName')).toHaveText('Browser filters')
  await page.locator('#manualChoice').click()
  await page.locator('#friendlyModel').selectOption('fal')
  await expect(page.locator('#modelSummary')).toContainText('may charge')
  await page.locator('#useModel').click()
  await page.locator('#description').fill('Desert')
  await page.locator('#submit').click()
  await expect(page.locator('#bill')).toBeVisible()
  await page.locator('#cancel').click()
  expect(calls).toEqual([])
})
test('a missing compatible model requires review and consent before the mock download', async ({
  page,
}) => {
  const calls = await launcher(page, {
    models: [],
    recommendation: { ...turbo, installed: false },
    manualOptions: [
      {
        id: 'sdxl',
        name: file,
        gb: 7,
        installed: false,
        license: 'Fixture',
        url: 'https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0',
      },
    ],
  })
  await page.goto('./#image?setup=auto')
  await expect(page.locator('#downloadLocal')).toBeVisible()
  await expect(page.locator('#reviewInstall')).toBeHidden()
  await page.locator('#manualChoice').click()
  await page.locator('#friendlyModel').selectOption('sdxl')
  await expect(page.locator('#reviewInstall')).toBeVisible()
  await expect(page.locator('#downloadReview')).toBeHidden()
  await page.locator('#reviewInstall').click()
  await expect(page.locator('#downloadName')).toContainText('7 GB')
  await expect(page.locator('#install')).toBeDisabled()
  await page.locator('#consent').check()
  await page.locator('#automaticChoice').click()
  await expect(page.locator('#consent')).toBeHidden()
  await page.locator('#manualChoice').click()
  await page.locator('#friendlyModel').selectOption('sdxl')
  await page.locator('#reviewInstall').click()
  await expect(page.locator('#consent')).not.toBeChecked()
  expect(calls).toEqual([])
  await page.locator('#consent').check()
  await page.locator('#install').click()
  await expect(page.locator('#guidedName')).toHaveText('SDXL Base')
  await page.locator('#useModel').click()
  await expect(page.locator('#currentModel')).toHaveText('SDXL Base')
  expect(calls).toEqual([{ id: 'sdxl', manual: true, acceptLicense: true }])
})
test('a failed launcher connection leaves browser tools usable and gives a recovery hint', async ({
  page,
}) => {
  await page.addInitScript(
    (cfg) => {
      window.__OPEN_STUDIO__ = cfg
    },
    { origin, token },
  )
  await page.route(origin + '/**', (route) =>
    route.fulfill({ status: 403, json: { error: 'denied' } }),
  )
  await page.goto('./#image?setup=auto')
  await expect(page.locator('#modelFeedback')).toContainText('Reopen the local app')
  await page.locator('#useModel').click()
  await expect(page.locator('#filters')).toBeVisible()
})

for (const width of [1440, 390]) {
  test(
    'first launch offers two simple choices and uses the local recommendation at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      const calls = await launcher(page, {
        unified: true,
        memoryGB: 24,
        models: [file, turbo.name],
        recommendation: { ...turbo },
      })
      await page.goto('./')
      await expect(page.locator('.shortcuts a')).toHaveCount(6)
      await page.locator('#sfSetup').click()
      const choices = page.locator('#settings .ss-choice')
      await expect(choices).toHaveCount(2)
      await expect(choices.first()).toContainText('Use API')
      await expect(choices.last()).toContainText('Run on your own GPU')
      for (const link of await choices.all()) await expect(link).toBeInViewport()
      await choices.first().click()
      await expect(page.locator('.ss-rate').first()).toContainText('ImagineArt')
      await page.locator('.ss-rate').first().click()
      await expect(page.locator('.ss-command code')).toHaveText('node runtime/setup.mjs api imagineart')
      await page.locator('[data-route="start"]').click()
      await choices.last().click()
      await expect(page.locator('.ss-command code')).toHaveText('node runtime/setup.mjs image')
      await expect(page.locator('[data-use-local]')).toBeVisible()
      expect(calls).toEqual([])
      await page.locator('[data-use-local]').click()
      await expect(page.locator('#currentModel')).toHaveText(turbo.name)
      await expect(page).toHaveURL(/#image$/)
      await page.locator('#description').fill('A bowl of pears')
      await page.locator('#submit').click()
      await expect(page.locator('#imageHistory article')).toHaveCount(1)
      expect(calls).toEqual([
        expect.objectContaining({
          provider: 'comfyui',
          model: turbo.name,
          width: 512,
          height: 512,
          prompt: 'A bowl of pears',
        }),
      ])
      await page.reload()
      await expect(page.locator('#settings')).toBeHidden()
      await expect(page.locator('#currentModel')).toHaveText(turbo.name)
      await expect(page.locator('#imageHistory article')).toHaveCount(1)
    },
  )
}

test('free model setup needs one explicit download, shows progress and never sends legal consent', async ({
  page,
}) => {
  const calls = await launcher(page, { recommendation: { ...turbo, installed: false } })
  await page.goto('./#image?setup=auto')
  await expect(page.locator('#guidedName')).toHaveText(turbo.name)
  await expect(page.locator('#downloadLocal')).toHaveText('Download 12.2 GB')
  await expect(page.locator('#useModel')).toBeHidden()
  await expect(page.locator('#consent')).toBeHidden()
  await expect(page.locator('#modelGuidance')).toContainText('Apache 2.0')
  expect(calls).toEqual([])
  await page.locator('#downloadLocal').click()
  await expect(page.locator('#progress')).toBeVisible()
  await expect(page.locator('#progress')).toHaveJSProperty('value', 50)
  await expect(page.locator('#modelGuidance')).toContainText('50% complete of 12.2 GB')
  await expect(page.locator('#downloadLocal')).toBeHidden()
  await page.locator('#useModel').click()
  await expect(page.locator('#currentModel')).toHaveText(turbo.name)
  expect(calls).toEqual([{ id: 'z-image' }])
})

test('an interrupted install stays retryable, preserving the prompt and hiding low-level errors', async ({
  page,
}) => {
  const calls = await launcher(page, { models: [], recommendation: { ...turbo, installed: false } })
  await page.goto('./#image')
  await page.locator('#description').fill('A peach')
  await page.locator('#pickModel').click()
  await page.locator('[data-route="advanced"]').click()
  await page.route(
    origin + '/install',
    (route) => route.fulfill({ status: 409, json: { error: 'COMFYUI_DIR not writable' } }),
    { times: 1 },
  )
  await page.locator('#downloadLocal').click()
  await expect(page.locator('#modelFeedback')).toContainText('Check again')
  await expect(page.locator('#settings')).not.toContainText('COMFYUI_DIR not writable', {
    useInnerText: true,
  })
  await page.locator('#downloadLocal').click()
  await page.locator('#useModel').click()
  await expect(page.locator('#description')).toHaveValue('A peach')
  expect(calls).toEqual([{ id: 'z-image' }])
})

test('a full drive prevents install and offers a recovery step', async ({ page }) => {
  const calls = await launcher(page, { diskGB: 13, recommendation: { ...turbo, installed: false } })
  await page.goto('./#image?setup=auto')
  await expect(page.locator('#modelGuidance')).toContainText('14 GB')
  await expect(page.locator('#downloadLocal')).toBeHidden()
  await expect(page.locator('#useModel')).toHaveText('Use browser filters')
  expect(calls).toEqual([])
})

for (const width of [1440, 390]) {
  test(
    'Z-Image full quality is opt-in and preserves exact reference size at ' + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      const calls = await launcher(page, {
        unified: true,
        memoryGB: 24,
        models: [turbo.name],
        recommendation: { ...turbo },
      })
      await page.goto('./#image?setup=auto')
      await page.locator('#useModel').click()
      await page.locator('#description').fill('A ceramic blue teapot')
      await page.locator('#moreSettings').click()
      await expect(page.locator('#imageQuality')).toHaveValue('512')
      await page.locator('#imageQuality').selectOption('768')
      await expect(page.locator('#outputSize')).toHaveText('768 × 768')
      await page.locator('#imageSeed').fill('735104')
      await page.locator('#moreSettings').click()
      await page.locator('#submit').click()
      await expect(page.locator('#imageHistory article')).toHaveCount(1)
      expect(calls).toEqual([
        expect.objectContaining({
          width: 768,
          height: 768,
          provider: 'comfyui',
          model: turbo.name,
          quality: 'full',
          seed: 735104,
        }),
      ])
      await page.locator('#moreSettings').click()
      await page.locator('#imageQuality').selectOption('1024')
      await page.locator('#imageAspect').selectOption('4:5')
      await expect(page.locator('#outputSize')).toHaveText('816 × 1024')
      await page.locator('#pickRef').click()
      await page.locator('#assetGrid button').first().click()
      await expect(page.locator('#dropMix canvas')).toHaveAttribute('width', '816')
      await page.locator('#submit').click()
      await expect(page.locator('#imageHistory article')).toHaveCount(2)
      expect(calls[1]).toMatchObject({ width: 816, height: 1024, quality: 'full', strength: 0.6 })
      expect(Buffer.from(calls[1].image.split(',')[1], 'base64').readUInt32BE(16)).toBe(816)
      await page.locator('#imageHistory article').last().getByText('Reuse prompt').click()
      await expect(page.locator('#imageQuality')).toHaveValue('768')
      expect(await page.locator('#desk').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
      expect(calls).toHaveLength(2)
    },
  )
}

for (const [provider, name] of [
  ['fal', 'fal'],
  ['replicate', 'Replicate'],
  ['imagineart', 'ImagineArt'],
]) {
  test(
    'private launcher preselects ' + name + ' only in manual setup and requires paid review',
    async ({ page }) => {
      const calls = await launcher(page, {
        providers: ['comfyui', provider],
        preferredProvider: provider,
        models: [turbo.name],
        recommendation: { ...turbo },
      })
      await page.goto('./#image?setup=auto')
      await expect(page.locator('#modelConnection')).toHaveText('Local app connected')
      await expect(page.locator('#guidedName')).toHaveText('Z-Image Turbo')
      await page.locator('#manualChoice').click()
      await expect(page.locator('#friendlyModel')).toHaveValue(provider)
      await expect(page.locator('#guidedName')).toContainText(name)
      await expect(page.locator('#modelSummary')).toContainText('Selected in your private launcher')
      await expect(page.locator('#modelNext')).toBeHidden()
      await expect(page.locator('#modelGuidance')).toBeHidden()
      await expect(page.locator('#modelGuidance')).toHaveText('')
      expect(await page.locator('#settings').innerText()).not.toContain('Start with provider')
      await expect(page.locator('#token')).toBeHidden()
      await page.locator('#useModel').click()
      await expect(page.locator('#currentModel')).toContainText(name)
      await page.locator('#description').fill('A blue vase beside a window')
      await page.locator('#submit').click()
      await expect(page.locator('#charge')).toContainText(name)
      if (provider === 'imagineart') await expect(page.locator('#charge')).toContainText('$0.05')
      await expect(page.locator('#reviewedText')).toHaveText('A blue vase beside a window')
      await page.locator('#cancel').click()
      await expect(page.locator('#reviewedText')).toBeEmpty()
      expect(calls).toEqual([])
      expect(page.url()).not.toContain(provider)
      // The paired launcher here is a test fixture. Review still gates the request.
      await page.locator('#submit').click()
      await page.locator('#confirm').click()
      await expect(page.locator('#imageHistory article')).toHaveCount(1)
      expect(calls).toEqual([{
        provider, prompt: 'A blue vase beside a window', ...(provider === 'imagineart' && { quote }),
      }])
      await page.goto('./#files')
      await expect(page.locator('#filesList article')).toHaveCount(1)
      await page.reload()
      await expect(page.locator('#filesList article img')).toHaveJSProperty('naturalWidth', 300)
      expect(
        await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
      ).not.toContain(token)
    },
  )
}
test('phone manual setup directs users to the private launcher without requesting a key', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#image?setup=manual')
  await page.locator('#friendlyModel').selectOption('replicate')
  await expect(page.locator('#nextTitle')).toHaveText('Connect Replicate privately')
  await expect(page.locator('#modelGuidance')).toContainText('latest desktop download')
  await expect(page.locator('#modelGuidance')).toContainText('Start with provider')
  await expect(page.locator('#modelGuidance')).toContainText('arrow keys to select Replicate')
  await expect(page.locator('#modelGuidance')).toContainText('Earlier downloads')
  await expect(page.locator('#modelGuidance')).toContainText('use Advanced')
  await expect(page.locator('#getLocal')).toHaveAttribute(
    'href',
    'https://github.com/imagine-art/OpenKrea/releases/latest',
  )
  await expect(page.locator('#settings input:visible')).toHaveCount(0)
  await expect(page.locator('#useModel')).toBeHidden()
  expect(await page.locator('#settings').innerText()).not.toMatch(
    /npm |token|127\.0\.0\.1|REPLICATE_API_TOKEN/,
  )
  await page.locator('#automaticChoice').click()
  await expect(page.locator('#modelGuidance')).not.toContainText('Start with provider')
})
for (const userChoice of [false, true]) {
  test(
    'delayed launcher choice respects ' +
      (userChoice ? 'a newer selection' : 'the requested provider'),
    async ({ page }) => {
      const calls = await launcher(page, {
        providers: ['replicate'],
        preferredProvider: 'replicate',
      })
      let release
      const waiting = new Promise((resolve) => {
        release = resolve
      })
      await page.route(origin + '/status', async (route) => {
        await waiting
        await route.fallback()
      })
      try {
        await page.goto('./#image?setup=manual', { waitUntil: 'domcontentloaded' })
        await expect(page.locator('#friendlyModel')).toBeVisible()
        if (userChoice) await page.locator('#friendlyModel').selectOption('pixel')
      } finally {
        release()
      }
      await expect(page.locator('#modelConnection')).toHaveText('Local app connected')
      await expect(page.locator('#friendlyModel')).toHaveValue(userChoice ? 'pixel' : 'replicate')
      expect(calls).toEqual([])
    },
  )
}
test('a stale or unavailable launcher provider is ignored and no paid option is chosen', async ({
  page,
}) => {
  const calls = await launcher(page, { providers: ['fal'], preferredProvider: 'imagineart' })
  await page.goto('./#image?setup=manual')
  await expect(page.locator('#modelConnection')).toHaveText('Local app connected')
  await expect(page.locator('#friendlyModel')).toHaveValue('browser')
  await page.locator('#friendlyModel').selectOption('imagineart')
  await expect(page.locator('#nextTitle')).toHaveText('Connect ImagineArt privately')
  await expect(page.locator('#modelGuidance')).toContainText('Start with provider')
  await expect(page.locator('#useModel')).toBeHidden()
  expect(calls).toEqual([])
})

test('review binds the exact text, provider and launcher session before sending', async ({
  page,
}) => {
  const calls = await launcher(page, { preferredProvider: 'fal' })
  await page.goto('./#image?setup=manual')
  await expect(page.locator('#friendlyModel')).toHaveValue('fal')
  await page.locator('#useModel').click()
  await page.locator('#description').fill('Blue <b>boat</b>')
  await page.locator('#submit').click()
  await expect(page.locator('#reviewedText')).toHaveText('Blue <b>boat</b>')
  await expect(page.locator('#reviewedText b')).toHaveCount(0)
  await page.locator('#prompt').evaluate((input) => (input.value = 'Different prompt'))
  await page.locator('#confirm').click()
  await expect(page.locator('#toast')).toContainText('The request changed')
  await expect(page.locator('#reviewedText')).toBeEmpty()
  expect(calls).toEqual([])
})

for (const provider of ['fal', 'replicate', 'imagineart']) {
  test(
    'Realtime reviews text only for the ' + provider + ' fixture and saves its decoded result',
    async ({ page }) => {
      const calls = await launcher(page, {
        preferredProvider: provider,
        providers: [provider],
        models: [],
        comfy: false,
      })
      await page.goto('./#realtime')
      await page.locator('#engine').click()
      await page.locator('[data-route="advanced"]').click()
      await page.locator('#manualChoice').click()
      await expect(page.locator('#friendlyModel')).toHaveValue(provider)
      await page.locator('#useModel').click()
      await expect(page.locator('#autoWrap')).toBeHidden()
      const prompt = 'A small paper sculpture'
      await page.locator('#prompt').fill(prompt)
      await page.locator('#generate').click()
      await expect(page.locator('#reviewedText')).toHaveText(prompt)
      expect(calls).toEqual([])
      await page.keyboard.press('Escape')
      await expect(page.locator('#bill')).toBeHidden()
      await expect(page.locator('#reviewedText')).toBeEmpty()
      expect(calls).toEqual([])
      await page.locator('#generate').click()
      await page.locator('#confirm').click()
      await expect(page.locator('#mode')).toHaveText('Generated')
      expect(calls).toEqual([{ provider, prompt, ...(provider === 'imagineart' && { quote }) }])
      expect(
        await page
          .locator('#preview')
          .evaluate((c) => [...c.getContext('2d').getImageData(15, 15, 1, 1).data]),
      ).toEqual([41, 89, 153, 255])
      await page.goto('./#files')
      await expect(page.locator('#filesList article strong')).toHaveText(prompt)
      await page.reload()
      await expect(page.locator('#filesList article img')).toHaveJSProperty('naturalWidth', 300)
      expect(calls).toHaveLength(1)
    },
  )
}
