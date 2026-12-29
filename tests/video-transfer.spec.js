import { test, expect } from '@playwright/test'
import { fixture as speech } from './sound-fixture.mjs'

// Encode a known-duration silent clip with movement and one hard cut. This
// exercises local upload, comparison and recovery without any model requests.
async function files(page) {
  await page.addScriptTag({ path: 'node_modules/mp4-muxer/build/mp4-muxer.js' })
  const data = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 720
    const context = canvas.getContext('2d')
    const target = new Mp4Muxer.ArrayBufferTarget()
    const muxer = new Mp4Muxer.Muxer({
      target, fastStart: 'in-memory',
      video: { codec: 'avc', width: 720, height: 720, frameRate: 25 },
    })
    let error
    const encoder = new VideoEncoder({
      output: (chunk, metadata) => muxer.addVideoChunk(chunk, metadata),
      error: e => { error = e },
    })
    try {
      encoder.configure({
        codec: 'avc1.42001f', width: 720, height: 720, bitrate: 600000, framerate: 25,
        avc: { format: 'avc' },
      })
      for (let i = 0; i < 80; i++) {
        context.fillStyle = i < 40 ? '#1f2359' : '#d86624'
        context.fillRect(0, 0, 720, 720)
        context.fillStyle = 'white'
        context.fillRect(8 * i, 175, 80, 80)
        const frame = new VideoFrame(canvas, { timestamp: i * 40000, duration: 40000 })
        encoder.encode(frame, { keyFrame: i % 40 === 0 })
        frame.close()
        if (encoder.encodeQueueSize > 6) await encoder.flush()
      }
      await encoder.flush()
      if (error) throw error
      muxer.finalize()
      return { video: [...new Uint8Array(target.buffer)], image: canvas.toDataURL().split(',')[1] }
    } finally {
      if (encoder.state !== 'closed') encoder.close()
    }
  })
  return {
    clip: { name: 'clip.mp4', mimeType: 'video/mp4', buffer: Buffer.from(data.video) },
    image: { name: 'portrait.png', mimeType: 'image/png', buffer: Buffer.from(data.image, 'base64') },
  }
}

async function setup(page, width, id) {
  const calls = []
  const origin = 'http://127.0.0.1:47889'
  await page.setViewportSize({ width, height: 900 })
  await page.addInitScript(origin => { window.__OPEN_STUDIO__ = { origin, token: 'transfer-test' } }, origin)
  await page.route(origin + '/**', route => {
    const req = route.request()
    if (req.url() === origin + '/status')
      return route.fulfill({ json: { providers: ['fal'], models: [], comfy: false } })
    expect(req.url()).toBe(origin + '/media')
    const body = req.postDataJSON()
    calls.push(body)
    const result = {
      submit: { requestId: 'reviewed-transfer' },
      status: { status: 'COMPLETED', url: 'https://fal.media/result.mp4' },
      cancel: { status: 'Cancellation requested' },
    }
    return route.fulfill({ json: result[body.action] })
  })
  await page.goto('./#' + id)
  const { clip, image } = await files(page)
  await page.route('https://fal.media/result.mp4', route => route.fulfill({
    headers: { 'access-control-allow-origin': '*' }, body: clip.buffer, contentType: 'video/mp4',
  }))
  const form = page.locator('form.studioPanel')
  await expect(form.locator('.transferFields')).toBeVisible()
  await form.locator('[name=video]').setInputFiles(clip)
  await expect.poll(() => form.locator('video').evaluate(v => v.videoWidth)).toBe(720)
  return { form, calls, image }
}

for (const width of [390, 1440]) {
  test('four references need fresh consent, explicit review and a playable saved result at ' + width, async ({ page }) => {
    const { form, calls, image } = await setup(page, width, 'recast')
    const rights = form.locator('[name=rights]')
    const photos = form.locator('[name=portrait]')
    const consent = form.locator('[name=portraitRights]')
    const add = form.locator('[data-add]')
    for (let i = 0; i < 4; i++) {
      if (i) await add.click()
      await photos.nth(i).setInputFiles(image)
      await form.locator('[name=target]').nth(i).fill(i < 2 ? 'the presenter' : 'the coat')
    }
    await expect(add).toBeHidden()
    await rights.check()
    await form.locator('[data-remove]').last().click()
    await expect(rights).not.toBeChecked()
    await add.click()
    await form.locator('[name=target]').last().fill('the hat')
    await consent.first().check()
    await rights.check()
    await photos.last().setInputFiles(image)
    await expect(rights).not.toBeChecked()
    await expect(consent.first()).not.toBeChecked()
    await form.locator('[type=submit]').click()
    expect(calls).toEqual([])
    for (const box of await consent.all()) await box.check()
    await rights.check()
    expect(await form.evaluate(node => node.scrollWidth <= node.clientWidth + 1)).toBe(true)
    page.once('dialog', dialog => dialog.dismiss())
    await form.locator('[type=submit]').click()
    // The review opens once the files are read. Let it finish before asking again.
    await expect(page.locator('[data-note]')).toContainText('Cancelled before sending.')
    expect(calls).toEqual([])
    page.once('dialog', dialog => dialog.accept())
    await form.locator('[type=submit]').click()
    await expect(page.locator('#mediaJobs')).toContainText('reviewed-transfer')
    expect(calls[0]).toMatchObject({ kind: 'recast', confirmed: true, rights: true, keepSound: true })
    expect(calls[0].people).toHaveLength(4)
    await page.getByRole('button', { name: 'Check status' }).click()
    const details = page.locator('.transferReview')
    await details.locator('summary').click()
    await details.locator('[data-current]').click()
    await expect(details.locator('output')).toContainText('Possible cuts — 1.', { timeout: 15000 })
    await expect(details.locator('[data-view]')).toBeVisible()
    await expect(details.locator('video')).toHaveCount(2)
    await details.getByRole('button', { name: 'Play together' }).click()
    await expect(details.getByRole('button', { name: 'Pause both' })).toBeVisible()
    await page.reload()
    await expect(page.locator('#mediaJobs video').first()).toHaveAttribute('src', /^blob:/)
    expect(calls.map(item => item.action)).toEqual(['submit', 'status'])
  })
}

for (const id of ['lipsync', 'motion-transfer']) {
  test(id + ' reviews consent and requests cancellation without a second submission', async ({ page }) => {
    const { form, calls, image } = await setup(page, 390, id)
    if (id === 'lipsync') {
      await form.locator('[name=audio]').setInputFiles(await speech())
      await expect.poll(() => form.locator('audio').evaluate(a => a.duration)).toBeGreaterThan(0)
      await form.locator('[name=syncMode]').selectOption('loop')
    } else {
      await form.locator('[name=portrait]').setInputFiles(image)
      await form.locator('[name=orientation]').selectOption('image')
      await form.locator('[name=keepSound]').uncheck()
      await form.locator('[name=portraitRights]').check()
    }
    await form.locator('[name=rights]').check()
    page.once('dialog', dialog => dialog.accept())
    await form.locator('[type=submit]').click()
    await page.getByRole('button', { name: 'Request cancellation' }).click()
    await expect(page.locator('#mediaJobs')).toContainText('Cancellation requested')
    expect(calls.map(item => item.action)).toEqual(['submit', 'cancel'])
    expect(calls[0]).toMatchObject(id === 'lipsync'
      ? { kind: id, syncMode: 'loop', rights: true }
      : { kind: id, orientation: 'image', keepSound: false, rights: true })
    expect(calls[1]).toMatchObject({ kind: id, requestId: 'reviewed-transfer' })
  })
}
