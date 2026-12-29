import { test, expect } from '@playwright/test'

for (const width of [1440, 390]) {
  test('the offline guide finds tools by name and route at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.context().setOffline(true)
    await page.goto(new URL('../docs/screens/guide.html', import.meta.url).href)
    const search = page.getByRole('searchbox')
    const heading = page.getByRole('heading')
    await expect(heading).toHaveText('Model setup')
    await expect(page.locator('#open')).toBeHidden()
    await search.fill('Workflows')
    await expect(page.locator('#list button')).toHaveCount(5)
    await page.locator('#list button').filter({ hasText: 'Starters' }).click()
    await expect(page.locator('#route')).toHaveText('#nodes?tab=templates')
    await page.reload()
    await expect(search).toHaveValue('Workflows')
    await expect(heading).toHaveText('Workflows · Starters')
    await page.keyboard.press('ArrowLeft')
    await expect(heading).toHaveText('Workflows · Demos')
    await search.fill('#nodes?tab=templates')
    await expect(heading).toHaveText('Workflows · Starters')
    await search.fill('Brand kit')
    await expect(page.locator('#route')).toHaveText('#ad-studio')
    for (const [id, w, h] of [['large', 1440, 900], ['small', 390, 844]]) {
      const image = page.locator('#' + id)
      await expect(image).toHaveAttribute('src', 'preview/ad-studio-' + w + '.jpg')
      await image.evaluate((img) => img.decode())
      // Most pictures are stored at 72% of the screen they show.
      await expect(image).toHaveJSProperty('naturalWidth', Math.round(w * 0.72))
      await expect(image).toHaveJSProperty('naturalHeight', Math.round(h * 0.72))
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    const broken = await page.evaluate(async width => {
      const failures = []
      for (const [, route, large, small, name] of globalThis.screenGuide) {
        const img = new Image()
        img.src = width === 1440 ? large : small
        await img.decode()
        const height = width === 1440 ? 900 : 844
        const size = [1, 0.72].map(scale => Math.round(width * scale) + 'x' + Math.round(height * scale))
        if (!name || !size.includes(img.naturalWidth + 'x' + img.naturalHeight)) failures.push(route)
      }
      return failures
    }, width)
    expect(broken).toEqual([])
  })
}
