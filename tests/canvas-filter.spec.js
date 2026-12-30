import { expect, test } from '@playwright/test'

// Safari's canvas has no `filter`. Take it away to check what Safari users get.
test('canvas filters still apply in a browser without them', async ({ page }) => {
  await page.addInitScript(() => delete CanvasRenderingContext2D.prototype.filter)
  await page.goto('./')
  await page.locator('#firstProject').click()
  const next = page.locator('.photoGuide .driver-popover-next-btn')
  await expect(page.locator('#aspect.driver-active-element')).toBeInViewport()
  await next.click()
  await expect(page.locator('#color.driver-active-element')).toBeInViewport()
  await next.click()
  await expect(page.locator('#color')).toHaveValue('0')
  // The black-and-white step of the first project is a saturation filter.
  await expect
    .poll(() =>
      page.locator('#result').evaluate((canvas) => {
        const copy = document.createElement('canvas')
        copy.width = copy.height = 24
        const context = copy.getContext('2d')
        context.drawImage(canvas, 0, 0, 24, 24)
        const { data } = context.getImageData(0, 0, 24, 24)
        let colour = 0
        for (let i = 0; i < data.length; i += 4)
          colour = Math.max(colour, Math.abs(data[i] - data[i + 1]), Math.abs(data[i] - data[i + 2]))
        return colour
      }),
    )
    .toBeLessThanOrEqual(2)
})
