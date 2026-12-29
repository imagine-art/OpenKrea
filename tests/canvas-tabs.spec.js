import { expect, test } from '@playwright/test'

// Objects in the drawing that a reload would open.
const stored = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('openkrea-studio')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const read = open.result.transaction('project').objectStore('project').get('current')
          read.onsuccess = () => {
            resolve(read.result?.states[read.result.cursor].nodes.length)
            open.result.close()
          }
        }
      }),
  )
async function openCanvas(context) {
  const page = await context.newPage()
  await page.goto('/#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  return page
}
async function stroke(page, y) {
  await page.bringToFront()
  const box = await page.locator('#drawing').boundingBox()
  await page.mouse.move(box.x + 40, box.y + y)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, box.y + y, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('#saveState')).not.toHaveText('Saving…')
}

test('a tab that is behind does not write over newer strokes', async ({ context }) => {
  const first = await openCanvas(context)
  const second = await openCanvas(context)
  const before = await stored(first)
  await stroke(first, 60)
  await stroke(first, 100)
  await expect.poll(() => stored(first)).toBe(before + 2)

  await stroke(second, 220)
  await expect(second.locator('#canvasConflict')).toBeVisible()
  await expect(second.locator('#saveState')).toHaveText('Not saved')
  expect(await stored(second)).toBe(before + 2)

  await second.getByRole('button', { name: 'Load the newer drawing' }).click()
  await expect(second.locator('#saveState')).toHaveText('Saved locally')
  await expect(second.locator('#canvasConflict')).toBeHidden()
  await stroke(second, 220)
  await expect.poll(() => stored(second)).toBe(before + 3)
})

test('the person can keep the older tab, and the other tab is then told', async ({ context }) => {
  const first = await openCanvas(context)
  const second = await openCanvas(context)
  const before = await stored(first)
  await stroke(first, 60)
  await stroke(first, 100)
  await stroke(second, 220)
  await second.getByRole('button', { name: 'Replace it with this one' }).click()
  await expect(second.locator('#saveState')).toHaveText('Saved locally')
  await expect.poll(() => stored(second)).toBe(before + 1)

  await stroke(first, 140)
  await expect(first.locator('#canvasConflict')).toBeVisible()
  expect(await stored(first)).toBe(before + 1)
})

test('opening a second tab does not count as a change', async ({ context }) => {
  const first = await openCanvas(context)
  await stroke(first, 60)
  await openCanvas(context)
  await stroke(first, 100)
  await expect(first.locator('#saveState')).toHaveText('Saved locally')
  await expect(first.locator('#canvasConflict')).toBeHidden()
})
