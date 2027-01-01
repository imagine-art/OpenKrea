import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
const fixture = async (page) =>
  Buffer.from(
    await page.evaluate(() => {
      const canvas = document.createElement('canvas')
      canvas.width = 48
      canvas.height = 36
      const c = canvas.getContext('2d')
      c.fillStyle = '#de7231'
      c.fillRect(0, 0, 48, 36)
      c.fillStyle = '#362848'
      c.fillRect(12, 14, 16, 12)
      return canvas.toDataURL().split(',')[1]
    }),
    'base64',
  )
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) =>
    route.request().url().startsWith(baseURL) ? route.continue() : route.abort(),
  )
})
test('local neural enhancement uses bundled RDN and outputs a 2× image', async ({ page }) => {
  await page.goto('./#enhancer')
  await page.locator('#uploadPhoto').click()
  await page
    .locator('#upload')
    .setInputFiles({ name: 'small.png', mimeType: 'image/png', buffer: await fixture(page) })
  await page.locator('#superResolution').click()
  await expect(page.locator('#aiInfo')).toContainText('RDN', { timeout: 20000 })
  await expect(page.locator('#resolutionInfo')).toContainText('96 × 72')
  await page.locator('#keep').click()
  await expect(page.locator('.mediaGrid article')).toHaveCount(2)
})
test('freeform graph branches, restores a project and saves a rendered output', async ({
  page,
}) => {
  await page.goto('./#nodes')
  await page.locator('#freeform').click()
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 3')
  await page.getByRole('button', { name: '+ Image output' }).click()
  await page.locator('.graph-print .output').dragTo(page.locator('.graph-output .input').last())
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 4')
  await page.getByRole('button', { name: 'Save graph' }).click()
  await expect(page.locator('#toast')).toContainText('Graph saved')
  await page.reload()
  await page.getByRole('button', { name: 'Restore' }).click()
  await expect(page.locator('.graph-output')).toHaveCount(2)
  await page.getByRole('button', { name: 'Save image' }).first().click()
  await expect(page.locator('#filesList article')).toHaveCount(1)
})
test('3D and vector tools export real GLB, STL and SVG files', async ({ page }) => {
  await page.goto('./#3d')
  await expect(page.locator('#meshInfo')).toContainText('triangles')
  for (const [selector, header] of [
    ['#glb', 'glTF'],
    ['#stl', null],
    ['#svgSave', '<svg'],
  ]) {
    if (selector === '#svgSave') {
      await page.goto('./#vectorize')
      await expect(page.locator('#vectorInfo')).toContainText('paths')
    }
    const download = page.waitForEvent('download')
    await page.locator(selector).click()
    const bytes = await readFile(await (await download).path())
    if (header) expect(bytes.subarray(0, 4).toString()).toBe(header)
    else expect(bytes.readUInt32LE(80)).toBe(32768)
  }
})
test('local audio selection exports the selected PCM duration', async ({ page }) => {
  await page.goto('./#audio')
  const buffer = Buffer.alloc(88244)
  buffer.write('RIFF')
  buffer.writeUInt32LE(buffer.length - 8, 4)
  buffer.write('WAVEfmt ', 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(44100, 24)
  buffer.writeUInt32LE(88200, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(88200, 40)
  await page
    .locator('#soundFile')
    .setInputFiles({ name: 'silence.wav', mimeType: 'audio/wav', buffer })
  await expect(page.locator('#saveAudio')).toBeEnabled()
  await page.locator('#endAt').fill('0.5')
  const download = page.waitForEvent('download')
  await page.locator('#saveAudio').click()
  const out = await readFile(await (await download).path())
  expect(out.readUInt32LE(40)).toBe(44100)
})
test('camera capture adds a layer and releases tracks after navigation', async ({ page }) => {
  await page.addInitScript(() => {
    const source = document.createElement('canvas')
    source.getContext('2d').fillRect(0, 0, 20, 20)
    navigator.mediaDevices.getUserMedia = async () => {
      window.stream = source.captureStream(10)
      const timer = setInterval(() => {
        if (!window.stream.active) return clearInterval(timer)
        source.getContext('2d').fillRect(10, 10, 80, 80)
      }, 40)
      return window.stream
    }
  })
  await page.goto('./#realtime')
  await page.locator('#webcam').click()
  await expect(page.locator('#cameraFeed')).toBeVisible()
  await page.locator('#useFrame').click()
  await expect(page.locator('#remove')).toBeEnabled()
  await page.goto('./#image')
  await expect
    .poll(() => page.evaluate(() => window.stream.getTracks()[0].readyState))
    .toBe('ended')
})
test('hosted video requires confirmation and recovers the request after reload', async ({
  page,
}) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    if (route.request().url().endsWith('status'))
      return route.fulfill({ json: { providers: ['fal'], models: [] } })
    const data = route.request().postDataJSON()
    calls.push(data)
    return route.fulfill({
      json:
        data.action === 'submit'
          ? { requestId: 'abc' }
          : { status: 'COMPLETED', url: 'https://fal.media/video.mp4' },
    })
  })
  async function pair() {
    await page.locator('#composeMedia').click()
    await page.locator('#pairMedia').click()
    await page.locator('[data-route="advanced"]').click()
    await page.locator('#modelAdvanced summary').click()
    await page.locator('#token').fill('test')
    await page.locator('#pair').click()
    await expect(page.locator('#apply')).toBeEnabled()
    await page.locator('#apply').click()
  }
  await page.goto('./#film')
  await pair()
  await page.locator('.mediaStudio textarea').fill('A mountain at sunrise')
  page.once('dialog', (d) => d.dismiss())
  await page.locator('form [type=submit]').click()
  expect(calls).toHaveLength(0)
  page.once('dialog', (d) => d.accept())
  await page.locator('form [type=submit]').click()
  await expect(page.locator('#mediaJobs')).toContainText('abc')
  await page.reload()
  await pair()
  await page.getByRole('button', { name: 'Check status' }).click()
  await expect(page.locator('#mediaJobs video')).toHaveAttribute(
    'src',
    'https://fal.media/video.mp4',
  )
  expect(calls.map((c) => c.action)).toEqual(['submit', 'status'])
})

test('training checks image count and builds a local ZIP without any provider', async ({
  page,
}) => {
  await page.goto('./#train')
  await page.locator('#composeMedia').click()
  const file = { name: 'fixture.png', mimeType: 'image/png', buffer: await fixture(page) }
  await page.locator('[name=dataset]').setInputFiles(file)
  await page.locator('#zipDataset').click()
  await expect(page.locator('#toast')).toContainText('3–30')
  await page.locator('[name=dataset]').setInputFiles([file, file, file])
  const downloading = page.waitForEvent('download')
  await page.locator('#zipDataset').click()
  const bytes = await readFile(await (await downloading).path())
  expect(bytes.subarray(0, 2).toString()).toBe('PK')
  expect(bytes.includes(Buffer.from('2.png'))).toBe(true)
})

test('Files stores collection names and exports selected assets', async ({ page }) => {
  await page.goto('./#files')
  await page.locator('#saveCanvas').click()
  page.once('dialog', (d) => d.accept('Product shots'))
  await page.getByRole('button', { name: 'Add to collection' }).click()
  await page.locator('#collection').selectOption('Product shots')
  const download = page.waitForEvent('download')
  await page.locator('#exportFiles').click()
  const bytes = await readFile(await (await download).path())
  expect(bytes.includes(Buffer.from('Product shots'))).toBe(true)
})

test('creative agent sends a local brief and transfers the draft without generation', async ({
  page,
}) => {
  const paths = []
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    paths.push(path)
    if (path === '/status')
      return route.fulfill({
        json: {
          providers: [],
          models: [],
          gpu: 'CPU',
          memoryGB: 16,
          vramGB: 0,
          diskGB: 0,
          comfy: false,
        },
      })
    return route.fulfill({
      json: request.postDataJSON().model
        ? { text: 'Moonlight over the river' }
        : { models: ['art'] },
    })
  })
  await page.goto('./#agent')
  await page.locator('#agentConnect').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await expect(page.locator('#gpu')).toContainText('CPU')
  await page.locator('#settings .close').click()
  await page.locator('#agentConnect').click()
  await expect(page.locator('#agentModel')).toHaveValue('art')
  await page.locator('#brief').fill('Describe a landscape')
  await page.locator('#askAgent').click()
  await page.locator('#agentImage').click()
  await expect(page.locator('#description')).toHaveValue('Moonlight over the river')
  expect(paths).toEqual(['/status', '/agent', '/agent'])
})
