import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'

test('a renamed upload keeps its extension in downloads and ZIP exports', async ({ page }) => {
  let answer
  page.on('dialog', (dialog) => dialog.accept(answer))
  await page.goto('./#files')
  await expect(page.locator('#uploadFile')).toBeEnabled()
  const picture = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  await page.locator('#filePicker').setInputFiles([
    { name: 'cat.png', mimeType: 'image/png', buffer: Buffer.from(picture, 'base64') },
    { name: 'notes.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') },
  ])
  const viewer = page.locator('.filePreview')
  const download = async (button) => {
    const incoming = page.waitForEvent('download')
    await button.click()
    return incoming
  }
  for (const [from, to, expected] of [
    ['cat.png', 'Holiday cat', 'Holiday cat.png'],
    ['notes.pdf', 'Plan v1.2 final', 'Plan v1.2 final.pdf'],
  ]) {
    await page.getByLabel('Preview ' + from, { exact: true }).click()
    answer = to
    await viewer.getByRole('button', { name: 'Rename', exact: true }).click()
    await expect(viewer.locator('b')).toHaveText(expected)
    const file = await download(viewer.getByRole('button', { name: 'Download', exact: true }))
    expect(file.suggestedFilename()).toBe('openkrea-' + expected)
    await viewer.getByLabel('Close preview').click()
  }
  const zip = unzipSync(await readFile(await (await download(page.locator('#exportFiles'))).path()))
  const files = JSON.parse(strFromU8(zip['index.json']))
  expect(files.map(({ id, filename }) => filename.replace(id, '')).sort()).toEqual(['.pdf', '.png'])
  for (const { filename } of files) expect(zip[filename]).toBeTruthy()
})
