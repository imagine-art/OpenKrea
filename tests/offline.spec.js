import { expect, test } from '@playwright/test'

const panel = (page) => page.getByRole('dialog', { name: 'Offline copy' })
async function open(page) {
  await page.getByRole('button', { name: 'Offline copy', exact: true }).click()
  await expect(panel(page)).toBeVisible()
}

test('a saved copy opens, reloads and loads unvisited tools without a connection', async ({
  page,
  context,
}) => {
  test.setTimeout(120000)
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/#home')
  // Nothing is installed until someone asks for it.
  expect(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length)).toBe(0)
  await open(page)
  await expect(panel(page).getByRole('status')).toHaveText(/Downloads \d+ MB/)
  await panel(page).getByRole('button', { name: 'Save for offline use' }).click()
  await expect(panel(page).getByRole('status')).toContainText('Ready to open offline', {
    timeout: 90000,
  })
  await panel(page).getByRole('button', { name: 'Close' }).click()
  await page.evaluate(() => navigator.serviceWorker.ready)

  await context.setOffline(true)
  await page.reload()
  await page.goto('/#realtime')
  await page.reload()
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  // Neither of these was opened while online, so their code comes from the copy.
  await page.goto('/#graph')
  await expect(page.locator('.drawflow-node')).toHaveCount(3)
  await page.goto('/minipaint/index.html')
  await expect(page.locator('#canvas_minipaint')).toBeVisible()
  expect(errors).toEqual([])

  await context.setOffline(false)
  await page.goto('/#home')
  await open(page)
  await panel(page).getByRole('button', { name: 'Remove the copy' }).click()
  await expect(panel(page).getByRole('status')).toHaveText(/Downloads \d+ MB/)
  expect(await page.evaluate(() => caches.has('openkrea-offline'))).toBe(false)
})
