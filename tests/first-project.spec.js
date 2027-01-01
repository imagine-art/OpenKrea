import { test, expect } from '@playwright/test'

for (const width of [1440, 390]) {
  test('first project makes a square black-and-white picture locally at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.route('**/*', route => {
      const url = new URL(route.request().url())
      if (!['127.0.0.1', 'localhost'].includes(url.hostname)) return route.abort()
      return route.continue()
    })
    await page.goto('./')
    await expect(page.locator('.studioIntro')).toContainText('Free & open source')
    await expect(page.locator('.openSource')).toContainText('pictures, videos and voiceovers')
    await expect(page.locator('#firstProject')).toBeInViewport()
    await page.locator('#firstProject').click()
    const next = page.locator('.photoGuide .driver-popover-next-btn')
    await expect(page.locator('#aspect.driver-active-element')).toBeInViewport()
    await next.click()
    await expect(page.locator('#aspect')).toHaveValue('1:1')
    await expect(page.locator('#color.driver-active-element')).toBeInViewport()
    await next.click()
    await expect(page.locator('#color')).toHaveValue('0')
    await expect(page.locator('#photoUndo')).toBeEnabled()
    const edited = await page.locator('#result').evaluate(canvas => canvas.toDataURL())
    await expect(next).toHaveText('Save copy')
    await next.click()
    await expect(page).toHaveURL(/#files$/)
    await expect(page.locator('.photoGuide')).toHaveCount(0)
    const saved = page.locator('#filesList article img').first()
    await expect(saved).toBeVisible()
    await page.reload()
    await expect(saved).toBeVisible()
    const result = await saved.evaluate(async (img, expected) => {
      await img.decode()
      const c = document.createElement('canvas')
      c.width = c.height = 24
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0, 24, 24)
      const pixels = g.getImageData(0, 0, 24, 24).data
      const reds = []
      let gray = true
      for (let i = 0; i < pixels.length; i += 4) {
        reds.push(pixels[i])
        if (Math.max(Math.abs(pixels[i] - pixels[i+1]), Math.abs(pixels[i] - pixels[i+2])) > 2) gray = false
      }
      return {
        exact: img.src === expected,
        square: img.naturalWidth === img.naturalHeight && img.naturalWidth > 100,
        gray,
        visible: Math.max(...reds) - Math.min(...reds) > 30,
      }
    }, edited)
    expect(result).toEqual({ exact: true, square: true, gray: true, visible: true })
  })

  test('open an example and keep an existing prompt at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('./#image')
    const help = page.locator('.toolStart:visible')
    await expect(help).toBeInViewport()
    await help.click()
    const next = page.locator('.photoGuide .driver-popover-next-btn')
    await expect(next).toHaveText('Use this text')
    await next.click()
    await expect(page.locator('#description')).toHaveValue(/red umbrella/)
    await page.locator('#description').fill('My own draft')
    await help.click()
    await expect(next).toHaveText('Got it')
    await next.click()
    await expect(page.locator('#description')).toHaveValue('My own draft')
    await expect(page.locator('#imageHistory article')).toHaveCount(0)
    await page.goto('./#enhancer')
    await expect(page.locator('#uploadPhoto')).toBeVisible()
    await help.click()
    await expect(next).toHaveText('Open example')
    await next.click()
    await expect(page.locator('#result')).toBeVisible()
  })
}

test('the guide respects manual adjustments and closes without creating a file', async ({ page }) => {
  await page.goto('./#home')
  await page.locator('#firstProject').click()
  await page.locator('#aspect.driver-active-element').selectOption('4:5')
  await page.locator('.photoGuide .driver-popover-next-btn').click()
  await expect(page.locator('#aspect')).toHaveValue('4:5')
  await page.locator('.photoGuide .driver-popover-close-btn').click()
  await expect(page.locator('.driver-overlay')).toHaveCount(0)
  await page.locator('#photoUndo').click()
  await expect(page.locator('#aspect')).toHaveValue('Original')
  await page.goto('./#files')
  await expect(page.locator('#uploadFile')).toBeEnabled()
  await expect(page.locator('#filesList article')).toHaveCount(0)
})
