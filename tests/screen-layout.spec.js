import { test, expect } from '@playwright/test'

// CSS pixel landmarks from the signed-out desktop and phone layout comparison.
// The content, artwork, fonts and tools belong to the local studio.
const sizes = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]
async function landmark(page, selector, expected) {
  const element = page.locator(selector).first()
  await expect(element).toBeVisible()
  const bounds = await element.boundingBox()
  for (const [key, value] of Object.entries(expected)) {
    expect(
      Math.abs(bounds[key] - value),
      selector + ' ' + key + ' measured ' + bounds[key] + ' expected ' + value,
    ).toBeLessThanOrEqual(2)
  }
}
for (const viewport of sizes) {
  const phone = viewport.width === 390
  test('Home layout and transitions at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./#home')
    await page.evaluate(() => document.fonts.ready)
    const panel = phone
      ? { x: 16, y: 80, width: 358, height: 384 }
      : { x: 388, y: 104, width: 996, height: 585 }
    await landmark(page, '#hero', panel)
    await expect(page.locator('#sfSetup')).toBeInViewport()
    await expect(page.locator('#hero .lookActions a')).toHaveAttribute('href', '#realtime')
    const slider = page.getByRole('slider', { name: 'Compare original and cyanotype' })
    await expect(slider).toBeVisible()
    await slider.press('ArrowRight')
    await expect(slider).toHaveAttribute('aria-valuetext', '47% original')
    await expect(page.locator('.lookPreview canvas')).toHaveCount(2)
    await page.getByRole('button', { name: 'Next tool', exact: true }).click()
    await expect(page.locator('#hero .lookActions a')).toHaveAttribute('href', '#video')
    await page.getByRole('button', { name: 'Previous tool', exact: true }).click()
    await expect(page.locator('#hero .lookActions a')).toHaveAttribute('href', '#realtime')
    if (phone) {
      await landmark(page, '#rail', { x: 16, y: 780, width: 358, height: 48 })
      await landmark(page, '#collapse', { x: 16, y: 16, width: 40, height: 40 })
      await landmark(page, '.mobileWordmark', { x: 131, y: 20, width: 128 })
      await landmark(page, '.shortcuts a', { x: 16, y: 512, width: 171, height: 128 })
    } else {
      await landmark(page, '#desk', { x: 340, y: 8, width: 1092, height: 884 })
      await landmark(page, '#agentSpotlight', { x: 388, y: 737, width: 996 })
      await landmark(page, '#agentSpotlight form', { x: 502, y: 821, width: 768 })
    }
    await expect(page.locator('#rail a[aria-current=page]')).toHaveAttribute('href', '#home')
    await page.locator('#rail [data-tool=image]').click()
    await expect(page.locator('#rail a[aria-current=page]')).toHaveAttribute('href', '#image')
    await page.goBack()
    await expect(page.locator('#hero')).toBeVisible()
  })
  test('Image layout and usable controls at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./#image')
    await page.evaluate(() => document.fonts.ready)
    await landmark(
      page,
      '#pickModel',
      phone ? { x: 118, y: 12, width: 154, height: 40 } : { x: 364, y: 20, width: 154, height: 40 },
    )
    const choice = await page.locator('#pickModel').boundingBox()
    const notebook = await page.locator('#openColab').boundingBox()
    expect(choice.x + choice.width).toBeLessThan(notebook.x)
    await expect(page.locator('#submit')).toBeInViewport()
    await page.locator('#description').fill('A copper kettle')
    await page.locator('#pickModel').click()
    await expect(page.locator('#settings')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#description')).toHaveValue('A copper kettle')
  })
}

for (const viewport of sizes) {
  const phone = viewport.width === 390
  test('Video selector and draft at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./#video')
    await page.evaluate(() => document.fonts.ready)
    await landmark(
      page,
      '#samplePick',
      phone ? { x: 106, y: 12, width: 179, height: 40 } : { x: 364, y: 20, width: 179, height: 40 },
    )
    await expect(page.locator('#samplePick')).toHaveCSS('white-space', 'nowrap')
    expect(
      await page.locator('#samplePick').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBeTruthy()
    await page.locator('#samplePick').click()
    await expect(page.locator('.videoModels')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('.videoModels')).toBeHidden()
    await expect(page.locator('.videoComposer textarea')).toBeInViewport()
  })
  test('Enhancer upload and picker at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./#enhancer')
    await page.evaluate(() => document.fonts.ready)
    await landmark(
      page,
      '#samplePick',
      phone ? { x: 90, y: 12, width: 210, height: 40 } : { x: 364, y: 20, width: 210, height: 40 },
    )
    await landmark(
      page,
      '.intro.enhance-photo',
      phone
        ? { x: 39, y: 189, width: 312, height: 561 }
        : { x: 694, y: 145, width: 384, height: 610 },
    )
    await landmark(
      page,
      '.intro.enhance-photo h1',
      phone ? { y: 389, height: 40 } : { y: 409, height: 48 },
    )
    await landmark(
      page,
      '#savedAsset',
      phone
        ? { x: 201, y: 541, width: 126, height: 56 }
        : { x: 892, y: 545, width: 146, height: 56 },
    )
    await page.locator('#savedAsset').click()
    await expect(page.locator('#assets')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#samplePick')).toHaveCSS('white-space', 'nowrap')
    expect(
      await page.locator('#samplePick').evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBeTruthy()
    await page.locator('#samplePick').click()
    await expect(page.locator('.videoModels')).toBeVisible()
  })
}

for (const viewport of sizes)
  for (const section of ['nodes', 'train']) {
    test(section + ' overview geometry and navigation at ' + viewport.width, async ({ page }) => {
      const phone = viewport.width === 390
      const graph = section === 'nodes'
      await page.setViewportSize(viewport)
      await page.goto('./#' + section)
      await page.evaluate(() => document.fonts.ready)
      await landmark(
        page,
        '.nodeLanding .banner',
        phone
          ? { x: 24, y: 152, width: 342, height: 490 }
          : { x: 364, y: 32, width: 1044, height: 412 },
      )
      await landmark(
        page,
        '.nodeLanding .banner h1',
        phone ? { x: 44, y: graph ? 458 : 438, height: 40 } : { x: 404, y: 212, height: 56 },
      )
      const start = graph ? '#workflow' : '#composeMedia'
      await landmark(
        page,
        start,
        phone
          ? { x: 44, y: 582, width: graph ? 302 : 147, height: 40 }
          : { x: 404, y: 364, width: graph ? 179 : 187, height: 40 },
      )
      if (graph) {
        for (const [name, tab] of [
          ['Run apps', 'apps'],
          ['Demos', 'examples'],
          ['Starters', 'templates'],
        ]) {
          const nav = page.locator('.nodeTabs').getByRole('button', { name, exact: true })
          await nav.click()
          await expect(page).toHaveURL(new RegExp('#nodes\\?tab=' + tab + '$'))
          await expect(nav).toHaveAttribute('aria-pressed', 'true')
        }
        await page.locator(start).click()
        await expect(page.locator('.graphDesk')).toBeVisible()
      } else {
        await landmark(
          page,
          '.learnTraining',
          phone
            ? { x: 199, y: 582, width: 147, height: 40 }
            : { x: 603, y: 364, width: 154, height: 40 },
        )
        await page.locator('.learnTraining').click()
        await expect(page.locator('.banner dialog')).toBeVisible()
        await page.keyboard.press('Escape')
        await page.locator(start).click()
        await expect(page.locator('input[name=dataset]')).toBeAttached()
      }
    })
  }

for (const viewport of sizes)
  test('Ad layouts entry and manual kit at ' + viewport.width, async ({ page }) => {
    const phone = viewport.width === 390
    await page.setViewportSize(viewport)
    await page.goto('./#ads')
    await page.evaluate(() => document.fonts.ready)
    await landmark(
      page,
      '.campaignStart h1',
      phone ? { y: 452, height: 36 } : { y: 396, height: 40 },
    )
    await landmark(page, '#brandWebsite', phone ? { y: 554, height: 28 } : { y: 506, height: 28 })
    await landmark(page, '#openKit', phone ? { y: 620, height: 52 } : { y: 572, height: 52 })
    await page.locator('#savedAsset').click()
    await expect(page.locator('#assets')).toBeVisible()
    await page.keyboard.press('Escape')
    await page.locator('#openKit').click()
    await expect(page.locator('.kitForm input[name=brand]')).toBeVisible()
    await expect(page.locator('.kitFrames canvas')).toHaveCount(3)
    await expect(page.locator('.brandImport')).toBeHidden()
  })

for (const viewport of sizes)
  test('Agent attachments, composer and template layout at ' + viewport.width, async ({ page }) => {
    const phone = viewport.width === 390
    await page.setViewportSize(viewport)
    await page.goto('./#agent')
    await page.locator('#conversation h2').waitFor()
    await page.evaluate(() => document.fonts.ready)
    await landmark(
      page,
      '#conversation h2',
      phone ? { y: 394, height: 64 } : { y: 349, height: 32 },
    )
    await landmark(
      page,
      '#conversation img',
      phone
        ? { x: 20, y: 229, width: 350, height: 150 }
        : { x: 695, y: 170, width: 382, height: 165 },
    )
    await landmark(
      page,
      '.agentView .composer',
      phone
        ? { x: 16, y: 483, width: 358, height: 118 }
        : { x: 490, y: 406, width: 792, height: 118 },
    )
    await landmark(page, '#askAgent', phone ? { y: 551, height: 36 } : { y: 474, height: 36 })
    await landmark(page, '.agentFilters', phone ? { y: 704, height: 36 } : { y: 688, height: 36 })
    await landmark(
      page,
      '.templateGrid button',
      phone
        ? { x: 16, y: 760, width: 84, height: 148 }
        : { x: 356, y: 744, width: 259, height: 460 },
    )
    await page.locator('#agentAdd').click()
    await expect(page.locator('#agentAssets')).toBeVisible()
    await expect(page.locator('#agentFile')).toBeVisible()
    await expect(page.locator('#agentLength')).toBeVisible()
    expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  })

for (const viewport of sizes) {
  const phone = viewport.width === 390
  test('Moodboard starters and palette handoff at ' + viewport.width, async ({ page }) => {
    await page.setViewportSize(viewport)
    await page.goto('./#moodboards')
    await landmark(
      page,
      '.boardWelcome .banner',
      phone
        ? { x: 24, y: 152, width: 342, height: 490 }
        : { x: 364, y: 32, width: 1044, height: 412 },
    )
    await landmark(
      page,
      '.boardWelcome h1',
      phone
        ? { x: 44, y: 418, width: 302, height: 40 }
        : { x: 404, y: 184, width: 672, height: 56 },
    )
    await landmark(
      page,
      '#startBoard',
      phone
        ? { x: 44, y: 582, width: 302, height: 40 }
        : { x: 404, y: 364, width: 162, height: 40 },
    )
    await landmark(
      page,
      '.boardStarters h2',
      phone
        ? { x: 24, y: 698, width: 342, height: 28 }
        : { x: 404, y: 500, width: 964, height: 28 },
    )
    await expect(page.locator('#boardPresets button')).toHaveCount(6)
    await page.locator('#boardPresets button').first().click()
    await expect(page.locator('#boardName')).toHaveValue('Still water')
    await expect(page.locator('.boardGrid article')).toHaveCount(4)
    await page.locator('#boardAnalyze').click()
    const colors = page.locator('#boardColors span')
    await expect(colors.first()).toHaveText(/^#[0-9a-f]{6}$/)
    const palette = await colors.allTextContents()
    await page.locator('#boardColors button').click()
    await expect(page.locator('#description')).toHaveValue(
      'A still life using the colors ' + palette.join(', '),
    )
    await expect(page.locator('#dropMix canvas')).toBeVisible()
  })
}

test('tool gallery shows the speech recording, timeline and cutout examples', async ({ page }) => {
  await page.goto('./#home')
  const gallery = page.locator('.welcome .gallery')
  await expect(gallery.locator('a[data-tool="audio"] .voicePeaks i')).toHaveCount(64)
  await expect(gallery.locator('a[data-tool="video-editor"] .clipStrip img')).toHaveCount(4)
  await expect(gallery.locator('a[data-tool="nodes"] img')).toHaveCount(2)
  await gallery.locator('img').evaluateAll(images => Promise.all(images.map(img => {
    img.loading = 'eager'
    return img.decode()
  })))
})
