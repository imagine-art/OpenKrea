import { test, expect } from '@playwright/test'
import { sample } from './video-playback.mjs'
import { fixture } from './sound-fixture.mjs'

const click = (page, name) => page.getByRole('button', { name, exact: true }).click()

for (const edit of [true, false]) test((edit ? 'Reference edit' : 'Lip sync') + ' resumes the same receipt after a polling failure', async ({ page }) => {
  await page.setViewportSize({ width: edit ? 390 : 1440, height: 890 })
  await page.goto('./#graph?blank=1')
  const jobs = []
  const clip = edit ? null : Buffer.from((await sample(page)).split(',')[1], 'base64')
  await page.route('http://127.0.0.1:8789/status', r => r.fulfill({ json: { providers: ['fal'], graphPricing: true } }))
  await page.route('http://127.0.0.1:8789/media', r => {
    const payload = r.request().postDataJSON()
    jobs.push(payload)
    if (payload.action === 'rate') return r.fulfill({ json: { rate: 0.04, currency: 'USD', unit: edit ? 'image' : 'minute' } })
    if (payload.action === 'submit') return r.fulfill({ json: { requestId: 'same-job' } })
    if (jobs.filter(j => j.action === 'status').length === 1)
      return r.fulfill({ status: 503, json: { error: 'Interrupted' } })
    return r.fulfill({ json: { status: 'COMPLETED', url: 'https://fal.media/result' } })
  })
  await page.route('https://fal.media/result', r => r.fulfill(edit
    ? { path: 'docs/runs/image/output.png', contentType: 'image/png' }
    : { body: clip, contentType: 'video/mp4' }))
  const step = edit ? 'Reference edit' : 'Lip sync'
  const add = async name => { await click(page, '+ Media'); await click(page, '+ ' + name) }
  if (edit) await click(page, '+ Image input')
  else {
    await add('Video input')
    await page.getByLabel('Choose video').setInputFiles({ name: 'test.mp4', mimeType: 'video/mp4', buffer: clip })
    await expect(page.locator('.graph-clip video')).toBeVisible()
  }
  await click(page, 'Connect from ' + (edit ? 'Image input' : 'Video input'))
  await click(page, 'Add ' + step)
  if (edit) await click(page, '+ Text')
  else {
    await add('Audio input')
    await page.getByLabel('Choose sound').setInputFiles(await fixture())
    await expect(page.locator('.graph-recording audio')).toBeVisible()
  }
  await click(page, 'Connect from ' + (edit ? 'Text' : 'Audio input'))
  await page.getByRole('dialog').getByText(step + ' · input 2').click()
  await click(page, 'Connect from ' + step)
  await click(page, edit ? 'Add Image output' : 'Add Video output')
  await click(page, 'Run graph')
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('test-only')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  await click(page, 'Run graph')
  const dialog = page.locator('.hostedReview')
  await expect(dialog).toContainText('USD 0.04')
  await expect(dialog.locator('[value=send]')).toBeDisabled()
  await click(page, 'Cancel')
  expect(jobs.map(j => j.action)).toEqual(['rate'])
  await click(page, 'Run graph')
  await dialog.getByRole('checkbox').check()
  await click(page, 'Send paid request')
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Interrupted')
  await click(page, 'Retry failed step')
  await expect(page.locator('.graphDesk [role=status]')).toContainText('Rendered 4')
  expect(jobs.map(j => j.action)).toEqual(['rate', 'rate', 'submit', 'status', 'status'])
  expect(jobs.at(-1).requestId).toBe('same-job')
  expect(jobs[2].rights).toBe(true)
  if (edit) expect(jobs[2].image).toMatch(/^data:image/)
  else {
    expect(jobs[2].audio).toMatch(/^data:audio\/wav/)
    await expect(page.locator('.graph-videoOut video')).toHaveJSProperty('videoWidth', 512)
  }
})

test('motion transfer lists reviewed endpoints and obtains permission before sending portrait and motion', async ({ page }) => {
  const calls = []
  await page.route('http://127.0.0.1:8789/status', r => r.fulfill({ json: { providers: ['fal'] } }))
  await page.route('http://127.0.0.1:8789/media', r => {
    const data = r.request().postDataJSON()
    calls.push(data)
    if (data.action === 'rate') return r.fulfill({ json: { rate: 0.1, unit: 'second', currency: 'USD' } })
    if (data.action === 'submit') return r.fulfill({ json: { requestId: 'motion' } })
    return r.fulfill({ json: { status: 'COMPLETED', url: 'https://fal.media/motion' } })
  })
  await page.route('https://fal.media/motion', r => r.fulfill({
    body: Buffer.from(calls[1].video.split(',')[1], 'base64'), contentType: 'video/webm'
  }))
  await page.goto('./#graph?blank=1')
  await click(page, '+ Image input')
  for (const step of ['Motion transfer', 'Camera clip']) {
    await click(page, 'Connect from Image input')
    await click(page, 'Add ' + step)
  }
  await click(page, 'Connect from Camera clip')
  await page.getByRole('dialog').getByText('Motion transfer · input 2').click()
  await click(page, 'Connect from Motion transfer')
  await click(page, 'Add Video output')
  await page.locator('.graph-transfer select').selectOption({ index: 1 })
  await click(page, 'Run graph')
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('test-only')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  await click(page, 'Run graph')
  await expect(page.locator('.hostedReview')).toContainText('v3/pro/motion-control', {timeout: 12000})
  expect(calls[0].image).toBeUndefined()
  await page.locator('.hostedReview input').check()
  await click(page, 'Send paid request')
  await expect(page.locator('.graph-videoOut video')).toHaveJSProperty('videoWidth', 1024)
  expect(calls[1].image).toMatch(/^data:image/)
  expect(calls[1].video).toMatch(/^data:video/)
  expect(calls[1].endpoint).toBe('fal-ai/kling-video/v3/pro/motion-control')
})
