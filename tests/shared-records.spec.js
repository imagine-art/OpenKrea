import { expect, test } from '@playwright/test'
import { mergeRecords } from '../src/tools/shared-records.js'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)
const names = (page) => page.locator('#filesList strong')
async function upload(page, name) {
  await page.locator('#filePicker').setInputFiles({ name, mimeType: 'image/png', buffer: png })
  await expect(names(page).filter({ hasText: name })).toBeVisible()
}
async function twoTabs(page, route, ready) {
  const other = await page.context().newPage()
  for (const tab of [page, other]) {
    tab.on('dialog', (dialog) => dialog.accept())
    await tab.goto('/' + route)
    await expect(tab.locator(ready)).toBeEnabled()
  }
  return other
}

test('a merge applies only what this tab changed', () => {
  const before = [
    { id: 'a', title: 'A' },
    { id: 'b', title: 'B' },
    { id: 'c', title: 'C' },
  ]
  // Another tab added d, renamed a and deleted c.
  const stored = [
    { id: 'd', title: 'D' },
    { id: 'a', title: 'Renamed' },
    { id: 'b', title: 'B' },
  ]
  const after = [
    { id: 'e', title: 'E' },
    { id: 'a', title: 'A', star: true },
    { id: 'c', title: 'C', star: true },
  ]
  expect(mergeRecords(stored, before, after)).toEqual([
    { id: 'e', title: 'E' },
    { id: 'd', title: 'D' },
    { id: 'a', title: 'Renamed', star: true },
  ])
  expect(mergeRecords(stored, before, before)).toEqual(stored)
  // The same record added by two tabs, such as a resumed import, appears once.
  expect(mergeRecords(stored, before, [{ id: 'd', title: 'D' }, ...before])).toHaveLength(3)
})

test('files added in two tabs are all kept and appear in both', async ({ page }) => {
  const other = await twoTabs(page, '#files', '#uploadFile')
  await upload(page, 'first.png')
  await upload(other, 'second.png')
  await upload(page, 'third.png')
  for (const tab of [page, other]) await expect(names(tab)).toHaveCount(3)
  await page.reload()
  await expect(names(page)).toHaveText(['third.png', 'second.png', 'first.png'])
})

test('a favorite and a deletion in different tabs do not undo each other', async ({ page }) => {
  const other = await twoTabs(page, '#files', '#uploadFile')
  await upload(page, 'one.png')
  await upload(page, 'two.png')
  await expect(names(other)).toHaveCount(2)
  const row = (tab, name) => tab.locator('#filesList article').filter({ hasText: name })
  await row(page, 'one.png').locator('[data-act=fav]').click()
  await row(other, 'two.png').locator('[data-act=delete]').click()
  await expect(names(page)).toHaveText(['one.png'])
  await page.reload()
  await expect(names(page)).toHaveText(['one.png'])
  await expect(row(page, 'one.png').locator('[data-act=fav]')).toHaveClass(/marked/)
})

test('a tab that missed every update still keeps the files of the others', async ({ page }) => {
  await page.addInitScript(() => {
    window.BroadcastChannel = class {
      postMessage() {}
    }
  })
  const other = await page.context().newPage()
  await other.goto('/#files')
  await expect(other.locator('#uploadFile')).toBeEnabled()
  await page.goto('/#files')
  await expect(page.locator('#uploadFile')).toBeEnabled()
  await upload(other, 'other.png')
  await expect(names(page)).toHaveCount(0)
  await upload(page, 'mine.png')
  await page.reload()
  await expect(names(page)).toHaveText(['mine.png', 'other.png'])
})

test('moodboards made in two tabs are both kept', async ({ page }) => {
  const other = await twoTabs(page, '#moodboards', '#startBoard')
  await page.locator('#startBoard').click()
  await expect(other.locator('#boardList option')).toHaveCount(1)
  await other.locator('#showPresets').click()
  await other.getByRole('button', { name: 'Still water' }).click()
  await expect(page.locator('#boardList option')).toHaveCount(2)
  await expect(page.locator('#boardList')).toHaveValue(/.+/)
  // The first tab keeps its own board open.
  await expect(page.locator('#boardName')).toHaveValue('Board 1')
  await page.locator('#newBoard').click()
  await expect(page.locator('#boardStorage')).toHaveText('Saved in this browser')
  await page.reload()
  await expect(page.locator('#boardList option')).toHaveText(['Board 3', 'Still water', 'Board 1'])
})
