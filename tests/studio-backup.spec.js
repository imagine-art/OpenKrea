import { expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { encodeBackup } from '../src/tools/studio-backup-format.js'

const canvas = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-studio')
        open.onsuccess = () => {
          const read = open.result.transaction('project').objectStore('project').get('current')
          read.onsuccess = () => {
            const { states, cursor } = read.result
            resolve(states[cursor].nodes.length)
            open.result.close()
          }
        }
      }),
  )
const panel = (page) => page.getByRole('dialog', { name: 'Studio backup' })
async function openPanel(page) {
  await page.goto('/#files')
  await page.getByRole('button', { name: 'Back up studio' }).click()
  await expect(panel(page)).toBeVisible()
}
async function choose(page, buffer) {
  await panel(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'work.okbackup', mimeType: 'application/octet-stream', buffer })
}
const titles = (page) => page.locator('#filesList article strong')

test('work moves to a new browser, and restoring twice adds nothing twice', async ({ browser }) => {
  const source = await browser.newContext({ acceptDownloads: true })
  const first = await source.newPage()
  await first.goto('/#realtime')
  await expect(first.locator('#saveState')).toHaveText('Saved locally')
  const box = await first.locator('#drawing').boundingBox()
  await first.mouse.move(box.x + 40, box.y + 60)
  await first.mouse.down()
  await first.mouse.move(box.x + 200, box.y + 60, { steps: 6 })
  await first.mouse.up()
  await expect(first.locator('#saveState')).toHaveText('Saved locally')
  const drawn = await canvas(first)

  await first.goto('/#files')
  await first.locator('#filePicker').setInputFiles({
    name: 'brief.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('shoot list'),
  })
  await expect(titles(first).filter({ hasText: 'brief.txt' })).toBeVisible()
  await openPanel(first)
  const waiting = first.waitForEvent('download')
  await panel(first).getByRole('button', { name: 'Download backup' }).click()
  const download = await waiting
  expect(download.suggestedFilename()).toMatch(/^openkrea-backup-\d{4}-\d\d-\d\d\.okbackup$/)
  const backup = await readFile(await download.path())
  await source.close()

  const target = await browser.newContext()
  const page = await target.newPage()
  await page.goto('/#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  expect(await canvas(page)).toBe(drawn - 1)
  for (const added of [/[1-9]\d* item\(s\) added/, /· [01] item\(s\) added/]) {
    await openPanel(page)
    await choose(page, backup)
    await expect(panel(page)).toContainText('1 item(s) in Files · includes a drawing')
    await expect(panel(page).getByRole('checkbox')).toBeChecked({
      checked: added.source.startsWith('[1-9]'),
    })
    await panel(page).getByRole('button', { name: 'Restore', exact: true }).click()
    await expect(panel(page).getByRole('status')).toContainText(added)
    const reloaded = page.waitForEvent('load')
    await panel(page).getByRole('button', { name: 'Reload the studio' }).click()
    await reloaded
  }
  await page.goto('/#files')
  await expect(titles(page).filter({ hasText: 'brief.txt' })).toHaveCount(1)
  await page.goto('/#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  expect(await canvas(page)).toBe(drawn)
  await target.close()
})

test('a damaged or crafted backup writes nothing', async ({ page }) => {
  await openPanel(page)
  await choose(page, Buffer.from('not a backup'))
  await expect(panel(page).getByRole('status')).toHaveText(
    'This file is not a complete OpenKrea backup.',
  )
  const crafted = await encodeBackup([
    {
      name: 'openkrea-library',
      stores: [
        {
          name: 'items',
          entries: [['data', [{ id: '"><img src=x onerror="window.broke=1">', title: 'x' }]]],
        },
      ],
    },
  ])
  await choose(page, Buffer.from(await crafted.arrayBuffer()))
  await panel(page).getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(panel(page).getByRole('status')).toContainText('did not write')
  await panel(page).getByRole('button', { name: 'Close' }).click()
  await expect(titles(page)).toHaveCount(0)
  expect(await page.evaluate(() => window.broke)).toBeUndefined()
})

// The layered editor keeps its documents in its own database, keyed inside each record.
const layered = (page, record) =>
  page.evaluate(
    (record) =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('minipaint', 1)
        open.onupgradeneeded = () => {
          open.result.createObjectStore('documents', { keyPath: 'id' })
          open.result.createObjectStore('images')
        }
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const transaction = open.result.transaction(['documents', 'images'], 'readwrite')
          const documents = transaction.objectStore('documents')
          const images = transaction.objectStore('images')
          if (record) {
            documents.put(record)
            images.put(new Blob(['layer pixels']), 'pixels')
          }
          const all = documents.getAll()
          const pixels = images.get('pixels')
          transaction.oncomplete = async () => {
            resolve([all.result, await pixels.result?.text()])
            open.result.close()
          }
        }
      }),
    record,
  )

test('layered editor documents and their pixels are restored', async ({ browser }) => {
  const source = await browser.newContext({ acceptDownloads: true })
  const first = await source.newPage()
  await openPanel(first)
  const record = { id: 'quicksave', type: 'quicksave', images: [{ id: 1, data: 'pixels' }] }
  await layered(first, record)
  const waiting = first.waitForEvent('download')
  await panel(first).getByRole('button', { name: 'Download backup' }).click()
  const backup = await readFile(await (await waiting).path())
  await source.close()

  const target = await browser.newContext()
  const page = await target.newPage()
  await openPanel(page)
  await choose(page, backup)
  await panel(page).getByRole('button', { name: 'Restore', exact: true }).click()
  await expect(panel(page).getByRole('status')).toContainText('item(s) added')
  expect(await layered(page)).toEqual([[record], 'layer pixels'])
  await target.close()
})
