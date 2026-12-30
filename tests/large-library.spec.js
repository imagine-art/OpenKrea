import { expect, test } from '@playwright/test'

// Chrome refuses a value over 133 MB. This library, saved the way an earlier
// version did, is just below that size as one list.
const seed = (page, count) =>
  page.evaluate(async (count) => {
    const head = document.createElement('canvas').toDataURL()
    const rows = Array.from({ length: count }, (_, i) => ({
      // Decoders ignore what follows the last block of a PNG.
      id: 'old-' + i, title: 'Old ' + i, kind: 'upload', created: Date.now() - i,
      src: head.replace(/=+$/, '').slice(0, 400).padEnd(2_000_000, 'A' + i),
    }))
    const db = await new Promise((resolve) => {
      const open = indexedDB.open('openkrea-library')
      open.onsuccess = () => resolve(open.result)
    })
    await new Promise((resolve, reject) => {
      const change = db.transaction('items', 'readwrite')
      change.objectStore('items').put(rows, 'data')
      change.oncomplete = resolve
      change.onabort = () => reject(change.error)
    })
    db.close()
  }, count)
const stored = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-library')
        open.onsuccess = () => {
          const items = open.result.transaction('items').objectStore('items')
          items.getAllKeys(IDBKeyRange.bound('data-picture/', 'data-picture0')).onsuccess = ({ target }) => {
            const pictures = target.result.length
            items.get('data').onsuccess = ({ target }) => {
              const files = target.result
              const stars = files.filter((file) => file.star).length
              resolve({ pictures, stars, files: files.length, small: JSON.stringify(files).length < 1e6 })
              open.result.close()
            }
          }
        }
      }),
  )

// Drawing more than 100 MB of pictures takes a few seconds each time.
const slow = expect.configure({ timeout: 30000 })

test('Files keeps saving past the size limit of one stored value', async ({ page }) => {
  test.setTimeout(120000)
  await page.goto('./#home')
  await slow(page.locator('#screens')).not.toBeEmpty()
  await seed(page, 60)
  await page.reload()
  await page.goto('./#files')
  await slow(page.locator('#uploadFile')).toBeEnabled()
  const rows = page.locator('#filesList article')
  await slow(rows).toHaveCount(60)
  const picture = Buffer.concat([
    Buffer.from(await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1]), 'base64'),
    Buffer.alloc(5_000_000, 7),
  ])
  await page.locator('#filePicker').setInputFiles(
    [1, 2, 3, 4].map((i) => ({ name: 'new-' + i + '.png', mimeType: 'image/png', buffer: picture })),
  )
  await slow(rows).toHaveCount(64)
  await slow(page.locator('#importProgress')).toBeHidden()
  // Equal pictures share one record.
  expect(await stored(page)).toEqual({ pictures: 61, stars: 0, files: 64, small: true })
  await rows.filter({ hasText: 'Old 7' }).locator('[data-act=fav]').click()
  await slow.poll(async () => (await stored(page)).stars).toBe(1)
  await page.reload()
  await slow(rows).toHaveCount(64)
  await slow(rows.filter({ hasText: 'Old 7' }).locator('[data-act=fav]')).toHaveClass(/marked/)
  await slow(rows.first().locator('img')).toHaveJSProperty('naturalWidth', 300)
  page.on('dialog', (dialog) => dialog.accept())
  await rows.first().getByRole('checkbox').check()
  await page.locator('#selectPage').click()
  await page.locator('#trashFiles').click()
  await page.locator('[data-mode=trash]').click()
  await rows.first().getByRole('checkbox').check()
  await page.locator('#selectPage').click()
  await page.locator('#purgeFiles').click()
  await slow(rows).toHaveCount(0)
  await slow.poll(() => stored(page)).toEqual({ pictures: 0, stars: 0, files: 0, small: true })
})
