import { test, expect } from '@playwright/test'
import { Input, BufferSource, ALL_FORMATS } from 'mediabunny'
import { readFile } from 'node:fs/promises'

async function sampleClip(page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 90
    const ctx = canvas.getContext('2d'),
      stream = canvas.captureStream(20)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm' }),
      chunks = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    const stop = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let i = 0; i < 18; i++) {
      ctx.fillStyle = i < 8 ? '#043561' : '#d94723'
      ctx.fillRect(0, 0, 160, 90)
      ctx.fillStyle = 'white'
      ctx.fillRect(i * 8, 12, 14, 50)
      await new Promise((resolve) => setTimeout(resolve, 60))
    }
    recorder.stop()
    await stop
    stream.getTracks().forEach((t) => t.stop())
    return [...new Uint8Array(await new Blob(chunks).arrayBuffer())]
  })
  return { name: 'demo.webm', mimeType: 'video/webm', buffer: Buffer.from(bytes) }
}

test('video editing exports playable trimmed footage and persists clips and stills', async ({
  page,
}) => {
  await page.goto('./#video-enhancer')
  await page.getByLabel('Choose video', { exact: true }).setInputFiles(await sampleClip(page))
  await expect(page.locator('[data-size]')).toContainText('320 × 180')
  await page.locator('[name=ratio]').selectOption('1')
  await page.locator('[name=title]').fill('Demo')
  await page.locator('[name=end]').fill('0.6')
  await page.locator('[data-still]').click()
  await page.locator('[data-export]').click()
  await expect(page.locator('.movieProps [role=status]')).toContainText('Ready · ', {
    timeout: 12000,
  })
  const download = page.locator('.movieActions').getByRole('button', { name: 'Download', exact: true })
  await expect(download).toBeVisible()
  const incoming = page.waitForEvent('download')
  await download.click()
  const file = await incoming
  const input = new Input({
    source: new BufferSource(await readFile(await file.path())),
    formats: ALL_FORMATS,
  })
  const track = await input.getPrimaryVideoTrack()
  expect(await track.getDisplayWidth()).toBe(180)
  expect(await track.getDisplayHeight()).toBe(180)
  expect(await input.computeDuration()).toBeLessThan(0.8)
  input.dispose()
  await page.locator('[data-keep]').click()
  await expect(page.locator('.movieProps [role=status]')).toContainText('Saved')
  await page.goto('./#files')
  await expect(page.locator('#filesList article')).toHaveCount(1)
  await page.locator('.clipShelf').getByRole('button', { name: 'Edit' }).click()
  await expect(page.locator('[data-size]')).toContainText('180 × 180')
})

test('named projects publish local app versions without embedding private pictures', async ({
  page,
}) => {
  await page.goto('./#graph')
  await page.getByLabel('Project name').fill('Catalog')
  await page.getByRole('button', { name: 'Save graph' }).click()
  await expect(page.locator('#toast')).toContainText('Graph saved')
  await page.getByRole('button', { name: 'Save as app' }).click()
  await expect(page.locator('[aria-label="App version"] option:checked')).toHaveText('Catalog · v1')
  await page.getByRole('button', { name: 'Select asset' }).click()
  await page.locator('#assetGrid button').nth(1).click()
  await page.locator('.appInputs img').waitFor()
  await page.locator('[data-run]').click()
  await expect(page.locator('.appOutput canvas')).toBeVisible()
  const incoming = page.waitForEvent('download')
  await page.locator('[data-export]').click()
  const text = await readFile(await (await incoming).path(), 'utf8')
  expect(text).not.toContain('data:image')
  expect(JSON.parse(text).entries.length).toBe(3)
  await page.goto('./#nodes')
  await page.locator('.nodeTiles button').filter({ hasText: 'Catalog' }).click()
  await expect(page.getByLabel('Project name')).toHaveValue('Catalog')
  await page.getByRole('button', { name: 'Save as app' }).click()
  await expect(page.locator('[aria-label="App version"] option:checked')).toHaveText('Catalog · v2')
  await expect(page.locator('[aria-label="App version"] option')).toHaveCount(2)
})

test('brand palette persists and exports three PNG campaigns', async ({ page }) => {
  await page.goto('./#ad-studio')
  await page.locator('.kitPalette button').first().click()
  const accent = await page.locator('[name=accent]').inputValue()
  await page.locator('[name=brand]').fill('Brand 65')
  await page.locator('[data-store]').click()
  await expect(page.locator('.kitDesk [role=status]')).toContainText('saved')
  await page.reload()
  await expect(page.locator('[name=brand]')).toHaveValue('Brand 65')
  await expect(page.locator('[name=accent]')).toHaveValue(accent)
  const download = page.waitForEvent('download')
  await page.locator('[data-zip]').click()
  const { unzipSync } = await import('fflate')
  const data = unzipSync(await readFile(await (await download).path()))
  expect(Object.keys(data).sort()).toEqual([
    'Landscape.png',
    'Post.png',
    'Story.png',
    'campaign.json',
  ])
  await page.locator('[data-all]').click()
  await expect(page.locator('#filesList article')).toHaveCount(3)
})

test('lip sync requires permission again when files change and recast alias is reachable', async ({
  page,
}) => {
  await page.goto('./#lipsync')
  const file = { name: 'voice.wav', mimeType: 'audio/wav', buffer: Buffer.from('sample') }
  await page.locator('[name=audio]').setInputFiles(file)
  await page.locator('[name=rights]').check()
  await page.locator('[name=audio]').setInputFiles({ ...file, name: 'new.wav' })
  await expect(page.locator('[name=rights]')).not.toBeChecked()
  await page.goto('./#apps/video-face-swap')
  await expect(page.locator('[name=portraitRights]')).toBeVisible()
})
