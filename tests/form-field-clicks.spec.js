import { test, expect } from '@playwright/test'

test('a mood board card takes the first press after renaming the board', async ({ page }) => {
  await page.goto('./#moodboards')
  const cards = page.locator('.boardGrid article')
  for (const i of [0, 1]) await cards.nth(i).getByText('+ Add').click()
  await page.locator('#browseBoards').click()
  await expect(cards).toHaveCount(2)
  const title = await cards.first().locator('strong').textContent()
  await page.locator('#boardName').fill('Blue')
  await cards.first().getByText('Later').click()
  await expect(cards.last().locator('strong')).toHaveText(title)
  await expect(page.locator('#boardList option:checked')).toHaveText('Blue')
})

// WebKit drops a click when the pressed button's text is replaced under it.
test('typing in the ad builder leaves its buttons untouched', async ({ page }) => {
  await page.goto('./#ad-studio')
  await page.locator('[data-catalog]').click()
  await page.locator('.adCampaign [data-current]').click()
  await page.locator('.adCampaign [data-current]').click()
  await page.locator('[data-prop=name]').fill('Red shoe')
  await page.locator('[data-prop=name]').blur()
  await page.locator('[data-prop=name]').fill('Travel case')
  await page.evaluate(() => {
    window.rewrites = []
    const watch = (element) => new MutationObserver(() => window.rewrites.push(element.dataset.key || 'make'))
      .observe(element, { childList: true })
    watch(document.querySelector('.adCampaign [data-make]'))
    document.querySelectorAll('.adCampaign [data-shelf] button[aria-pressed=false]').forEach(watch)
  })
  await page.locator('[data-prop=name]').blur()
  expect(await page.evaluate(() => window.rewrites)).toEqual([])
})
