import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function studio(page) {
  await page.addInitScript(() => {
    const getFeed = async (constraints) => {
      window.wanted = constraints
      const source = document.createElement('canvas')
      source.width = 160
      source.height = 96
      const ctx = source.getContext('2d')
      window.liveStream = source.captureStream(12)
      const stream = window.liveStream
      const interval = setInterval(() => {
        if (!stream.active) return clearInterval(interval)
        ctx.fillStyle = '#0080ff'
        ctx.fillRect(0, 0, source.width, source.height)
      }, 50)
      return stream
    }
    navigator.mediaDevices.getUserMedia = getFeed
    navigator.mediaDevices.getDisplayMedia = getFeed
  })
  await page.goto('./#realtime')
  await page.locator('#webcam').waitFor()
}

async function local(page) {
  const jobs = []
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 480
    c.getContext('2d').fillRect(0, 0, 320, 480)
    return c.toDataURL()
  })
  await page.route('http://127.0.0.1:8789/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({
        json: {
          gpu: 'Local',
          models: ['fixture.safetensors'],
          providers: ['comfyui'],
          comfy: true,
        },
      })
    jobs.push(route.request().postDataJSON())
    return route.fulfill({ json: { image } })
  })
  await page.locator('#engine').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption('comfyui')
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  return jobs
}

test('Realtime preview-only, cropped PNG and original canvas keep their dimensions on mobile', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await studio(page)
  await page.locator('#liveAspect').selectOption('3:2')
  await expect(page.locator('#preview')).toHaveAttribute('height', '683')
  await page.locator('#soloPreview').click()
  await expect(page.locator('#drawing')).toBeHidden()
  await expect(page.locator('#preview')).toBeVisible()
  await page.locator('#download').click()
  await expect(page.locator('#resolution option:checked')).toHaveText('1024 × 683')
  await page.locator('#target').selectOption('source')
  await expect(page.locator('#resolution option:checked')).toHaveText('1024 × 1024')
  await page.locator('#target').selectOption('preview')
  const incoming = page.waitForEvent('download')
  await page.locator('#savePng').click()
  const png = await readFile(await (await incoming).path())
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1024, 683])
  await page.locator('#soloPreview').click()
  await expect(page.locator('#drawing')).toBeVisible()
  expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  await page.locator('#enhanceLive').click()
  await expect(page.locator('#resolutionInfo')).toContainText('2048 × 1366')
})

test('a shared screen feeds the main browser preview and stops when a frame is kept', async ({
  page,
}) => {
  await studio(page)
  await page.getByRole('button', { name: 'Original', exact: true }).click()
  await page.locator('#shareScreen').click()
  await expect(page.locator('#drawing')).toBeHidden()
  await expect(page.locator('#captureSource')).toHaveText('Screen')
  await expect
    .poll(() =>
      page
        .locator('#preview')
        .evaluate((c) => c.getContext('2d').getImageData(20, 20, 1, 1).data[2]),
    )
    .toBeGreaterThan(230)
  expect(await page.evaluate(() => window.wanted)).toEqual({ video: true, audio: false })
  await page.locator('#saveLive').click()
  await page.locator('#useFrame').click()
  await expect(page.locator('#drawing')).toBeVisible()
  await expect(page.locator('#remove')).toBeEnabled()
  expect(await page.evaluate(() => window.liveStream.active)).toBe(false)
  await page.goto('./#files')
  await expect(page.locator('#filesList article')).toHaveCount(1)
})

test('ComfyUI prompt-only redraw omits visual input and preserves generated dimensions', async ({
  page,
}) => {
  await studio(page)
  const jobs = await local(page)
  await page.locator('#textSource').click()
  await page.locator('#prompt').fill('Glass jars')
  await page.locator('#shuffleSeed').click()
  await page.locator('#liveAspect').selectOption('2:3')
  await page.locator('#generate').click()
  await expect(page.locator('#mode')).toHaveText('Generated')
  expect(jobs[0]).toEqual({
    provider: 'comfyui',
    model: 'fixture.safetensors',
    prompt: 'Glass jars',
    seed: +(await page.locator('#seed').inputValue()),
    width: 344,
    height: 512,
  })
  await expect(page.locator('#preview')).toHaveAttribute('height', '480')
  await expect(page.locator('#strengthWrap')).toBeHidden()
  await page.locator('#toCanvas').click()
  await expect(page.locator('#drawing')).toBeVisible()
  await expect(page.locator('#remove')).toBeEnabled()
  await page.locator('#generate').click()
  await expect.poll(() => jobs.length).toBe(2)
  expect(jobs[1].image).toMatch(/^data:image\/png/)
})

test('camera redraw requires a new opt-in, updates between jobs and does not archive frames', async ({
  page,
}) => {
  await studio(page)
  const jobs = await local(page)
  await page.locator('#auto').check()
  await page.locator('#webcam').click()
  await expect(page.locator('#cameraFeed')).toBeVisible()
  await expect(page.locator('#auto')).not.toBeChecked()
  await page.locator('#prompt').fill('Ice')
  await page.locator('#liveAspect').selectOption('3:2')
  expect(jobs).toHaveLength(0)
  await page.locator('#auto').check()
  await expect.poll(() => jobs.length).toBeGreaterThanOrEqual(2)
  await page.locator('#stopCapture').click()
  await expect(page.locator('#auto')).not.toBeChecked()
  const count = jobs.length
  await page.waitForTimeout(800)
  expect(jobs.length).toBe(count)
  const png = Buffer.from(jobs[0].image.split(',')[1], 'base64')
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([512, 344])
  await page.goto('./#files')
  await expect(page.locator('#filesList')).toContainText('No files')
})

test('paint with shortcuts, reorder layers, preserve transforms, export and animate', async ({
  page,
}) => {
  await page.goto('./#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  await page.locator('#clear').click()
  await page.getByRole('button', { name: 'Original', exact: true }).click()
  await page.locator('#paper').fill('#ffffff')
  await page.locator('#ink').fill('#000000')
  await page.locator('#liveOpacity').evaluate((input) => {
    input.value = '50'
    input.dispatchEvent(new Event('input'))
    input.dispatchEvent(new Event('change'))
  })
  await page.locator('#layersButton').click()
  const box = await page.locator('#drawing').boundingBox()
  const stroke = async (x, y, dx, dy) => {
    const px = (v) => box.x + box.width * v
    const py = (v) => box.y + box.height * v
    await page.mouse.move(px(x), py(y))
    await page.mouse.down()
    await page.mouse.move(px(x + dx), py(y + dy), { steps: 5 })
    await page.mouse.up()
  }
  const color = () =>
    page
      .locator('#preview')
      .evaluate((canvas) => [...canvas.getContext('2d').getImageData(512, 512, 1, 1).data])
  await page.keyboard.press('b')
  await expect(page.locator('#brush')).toHaveAttribute('aria-pressed', 'true')
  await stroke(0.25, 0.5, 0.5, 0)
  await expect.poll(color).toEqual([127, 127, 127, 255])
  await page.keyboard.press('r')
  await stroke(0.4, 0.4, 0.2, 0.2)
  await expect(page.locator('#layerList option')).toHaveCount(3)
  await page.keyboard.press('Control+z')
  await expect(page.locator('#layerList option')).toHaveCount(2)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('#layerList option')).toHaveCount(3)
  await page.locator('#layerList').selectOption('1')
  await page.locator('#liveOpacity').press('End')
  await expect.poll(color).toEqual([0, 0, 0, 255])
  await page.locator('#backLayer').click()
  await expect(page.locator('#layerList')).toHaveValue('0')
  await expect(page.locator('#backLayer')).toBeDisabled()
  await page.locator('#frontLayer').click()
  await expect(page.locator('#layerList')).toHaveValue('1')
  await stroke(0.5, 0.5, -0.2, -0.2)
  await expect.poll(color).toEqual([127, 127, 127, 255])
  const frame = () => page.locator('#preview').evaluate((canvas) => canvas.toDataURL())
  const painted = await frame()
  const latency = await page.locator('#previewTime').textContent()
  expect(latency).toMatch(/^(?:<1|[1-9]\d*) ms$/)
  console.log('Realtime browser preview after layer drag', latency)
  await page.locator('#project').click()
  const saved = page.waitForEvent('download')
  await page.locator('#saveProject').click()
  const path = await (await saved).path()
  const doc = JSON.parse(await readFile(path, 'utf8'))
  expect(doc.nodes[0]).toMatchObject({ type: 'Line', opacity: 0.5 })
  expect(doc.nodes[1]).toMatchObject({ type: 'Rect', opacity: 1 })
  expect(doc.nodes[1].x).toBeCloseTo(205, -1)
  await page.locator('#clear').click()
  await expect.poll(color).toEqual([255, 255, 255, 255])
  await page.locator('#project').click()
  await page.locator('#projectFile').setInputFiles(path)
  await expect.poll(async () => (await frame()) === painted).toBe(true)
  await page.locator('#download').click()
  const png = page.waitForEvent('download')
  await page.locator('#savePng').click()
  expect(await readFile(await (await png).path())).toEqual(
    Buffer.from(painted.split(',')[1], 'base64'),
  )
  await page.locator('#animateLive').click()
  await expect(page.locator('#mediaThumb')).toBeVisible()
  expect((await page.locator('#mediaThumb').getAttribute('src')) === painted).toBe(true)
})

test('assets from Files become independent editable layers on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./#realtime')
  await expect(page.locator('#previewTime')).toContainText('ms')
  await page.locator('#saveLive').click()
  await page.locator('#clear').click()
  await page.locator('#assetLive').click()
  await page.locator('#assetGrid button').nth(1).click()
  await page.locator('#layersButton').click()
  await expect(page.locator('#layerList option:checked')).toHaveText('1 · Image')
  await page.locator('#assetLive').click()
  await page.locator('#assetGrid button').last().click()
  await expect(page.locator('#layerList option:checked')).toHaveText('2 · Image')
  await expect(page.locator('#remove')).toBeEnabled()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390)
})

test('late permission and user-ended screen tracks cannot outlive a Realtime session', async ({ page }) => {
  await studio(page)
  await page.evaluate(() => {
    const open = navigator.mediaDevices.getUserMedia
    navigator.mediaDevices.getUserMedia = () => new Promise((resolve) => {
      window.releasePermission = () => resolve(open({ video: true, audio: false }))
    })
  })
  await page.locator('#webcam').click()
  await expect(page.locator('#captureNote')).toContainText('Allow camera')
  await page.goto('./#files')
  await page.evaluate(() => window.releasePermission())
  await expect.poll(() => page.evaluate(() => window.liveStream.active)).toBe(false)
  await page.goto('./#realtime')
  await page.locator('#shareScreen').click()
  await expect(page.locator('#cameraFeed')).toBeVisible()
  await page.evaluate(() => window.liveStream.getVideoTracks()[0].dispatchEvent(new Event('ended')))
  await expect(page.locator('#cameraFeed')).toBeHidden()
  expect(await page.evaluate(() => window.liveStream.active)).toBe(false)
  await page.locator('#shareScreen').click()
  await expect(page.locator('#cameraFeed')).toBeVisible()
  await page.goto('./#files')
  expect(await page.evaluate(() => window.liveStream.active)).toBe(false)
})

test('example prompt, fast and HD, local latency, stop and editable project survive switching modes', async ({ page }) => {
  await studio(page)
  const jobs = []
  const img = await page.locator('#preview').evaluate((canvas) => canvas.toDataURL())
  await page.route('http://127.0.0.1:8789/**', async (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: {
        gpu: 'Local', models: ['Z-Image Turbo'], providers: ['comfyui'], comfy: true,
      } })
    jobs.push(route.request().postDataJSON())
    if (jobs.length === 3) return
    return route.fulfill({ json: { image: img } })
  })
  await page.locator('#engine').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#provider').selectOption('comfyui')
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  await page.locator('#examples').click()
  await page.locator('#sampleList button').filter({ hasText: 'Dunes' }).click()
  await expect(page.locator('#prompt')).toHaveValue(/Wind-swept dunes/)
  await expect(page.locator('#livePower')).toHaveText('65%')
  await page.locator('#generate').click()
  await expect(page.locator('#mode')).toHaveText('Generated')
  expect(jobs[0]).toMatchObject({ width: 512, height: 512, strength: 0.65 })
  await expect(page.locator('#previewTime')).toHaveText(/^\d+ ms$/)
  await page.locator('#liveSize').selectOption('1024')
  await page.locator('#liveAspect').selectOption('2:3')
  await page.locator('#generate').click()
  await expect.poll(() => jobs.length).toBe(2)
  await expect(page.locator('#mode')).toHaveText('Generated')
  expect(jobs[1]).toMatchObject({ width: 688, height: 1024, quality: 'full' })
  const bytes = Buffer.from(jobs[1].image.split(',')[1], 'base64')
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([688, 1024])
  await page.locator('#textSource').click()
  await page.locator('#auto').check()
  await page.locator('#liveDelay').press('Home')
  await expect(page.locator('#liveWait')).toHaveText('150 ms')
  await expect.poll(() => jobs.length).toBe(3)
  expect(jobs[2].image).toBeUndefined()
  await page.locator('#stopRedraw').click()
  await expect(page.locator('#auto')).not.toBeChecked()
  await expect(page.locator('#mode')).toHaveText('Stopped')
  await page.locator('#drawSource').click()
  await page.locator('#project').click()
  const download = page.waitForEvent('download')
  await page.locator('#saveProject').click()
  const path = await (await download).path()
  await page.locator('#liveSize').selectOption('512')
  await page.locator('#prompt').fill('Changed')
  await page.locator('#project').click()
  await page.locator('#projectFile').setInputFiles(path)
  await expect(page.locator('#prompt')).toHaveValue(/Wind-swept dunes/)
  await expect(page.locator('#liveSize')).toHaveValue('1024')
  await expect(page.locator('#liveAspect')).toHaveValue('2:3')
  await expect(page.locator('#auto')).not.toBeChecked()
})
