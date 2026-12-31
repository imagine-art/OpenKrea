import { test, expect } from '@playwright/test'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

test('campaign previews and starter kit use the locally generated teapot', async ({
  page,
  baseURL,
}) => {
  const { calls } = await mock(page, baseURL)
  await page.goto('./#home')
  const previews = page.locator('.gallery a:is([href="#ads"], [href="#ad-studio"]) img')
  await expect(previews).toHaveCount(2)
  const [ad, kit] = await previews.evaluateAll((images) => images.map((el) => el.src))
  expect(ad).toBe(kit)
  expect(new URL(ad).origin).toBe(new URL(baseURL).origin)
  const receipt = JSON.parse(await readFile(new URL('../docs/runs/image/receipt.json', import.meta.url)))
  const response = await page.request.get(ad)
  expect(createHash('sha256').update(await response.body()).digest('hex')).toBe(receipt.sha256)
  await page.goto('./#ad-studio')
  const preview = page.locator('.kitFrames canvas').first()
  await expect(preview).toBeVisible()
  await expect(page.locator('.kitResults [data-example]')).toContainText('Teapot')
  await page.locator('.adCampaign [data-current]').click()
  await expect(page.locator('.adCampaign [data-prop=name]')).toHaveValue('Example teapot')
  const match = await preview.evaluate(async (canvas, url) => {
    const image = new Image()
    image.src = url
    await image.decode()
    const expected = document.createElement('canvas')
    expected.width = canvas.width
    expected.height = canvas.height
    const scale = Math.max(canvas.width / image.width, canvas.height / image.height)
    expected.getContext('2d').drawImage(
      image, (canvas.width - image.width * scale) / 2, (canvas.height - image.height * scale) / 2,
      image.width * scale, image.height * scale,
    )
    // This strip is above both the title and the gradient and has no saved logo.
    const strip = (c) => c.getContext('2d').getImageData(0, 0, c.width, 40).data
    const pixels = strip(expected)
    return strip(canvas).every((value, i) => value === pixels[i])
  }, ad)
  expect(match).toBe(true)
  expect(calls).toEqual([])
})

test('transparent products replace all sample pixels and focus changes persist in exports', async ({ page }) => {
  await page.goto('./#ad-studio')
  const input = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 120
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fa721a'
    ctx.fillRect(0, 75, 40, 45)
    return canvas.toDataURL().split(',')[1]
  })
  const picker = page.waitForEvent('filechooser')
  await page.locator('[data-upload]').click()
  await (await picker).setFiles({ name: 'product.png', mimeType: 'image/png', buffer: Buffer.from(input, 'base64') })
  await expect(page.locator('.kitResults [data-example]')).toBeHidden()
  const preview = page.locator('.kitFrames canvas').first()
  const alpha = () => preview.evaluate(c => c.getContext('2d').getImageData(100, 5, 1, 1).data[3])
  await page.locator('[name=focus]').fill('0')
  expect(await alpha()).toBe(0)
  await page.locator('[name=focus]').fill('100')
  expect(await alpha()).toBe(255)
  await page.locator('[name=shade]').fill('65')
  const download = page.waitForEvent('download')
  await page.locator('[data-zip]').click()
  const { unzipSync, strFromU8 } = await import('fflate')
  const archive = unzipSync(await readFile(await (await download).path()))
  expect(JSON.parse(strFromU8(archive['campaign.json']))).toMatchObject({ focus: '100', shade: '65' })
})

const html = `<title>Example</title><meta property="og:site_name" content="Cloud &amp; Sky">
<meta name=theme-color content="#39f"><meta name=description content="Summer travel">
<link rel=stylesheet href="https://other.example/styles.css">
<script src="https://other.example/run.js"></script>
<script>window.executed=true</script>
<style>body{background:rgb(222, 3, 100);background-image:url(https://other.example/image)}</style>
<h1>Travel <strong>lighter</strong></h1><a href="/about">About</a><button>Shop bags</button>
<iframe src="https://other.example/iframe"></iframe><img class=logo src="/mark.png" onerror="window.executed=true">`
const choose = async (page, text) =>
  page
    .locator('.brandImport input[type=file]')
    .setInputFiles({ name: 'page.html', mimeType: 'text/html', buffer: Buffer.from(text) })
async function mock(page, baseURL, success = true) {
  const calls = []
  const png = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = c.height = 12
    c.getContext('2d').fillRect(0, 0, 12, 12)
    return c.toDataURL()
  })
  await page.route('**/*', (route) => {
    const url = route.request().url()
    if (url.startsWith(baseURL)) return route.continue()
    calls.push({ url, headers: route.request().headers() })
    const headers = { 'access-control-allow-origin': '*' }
    if (success && url === 'https://brand.example/')
      return route.fulfill({ headers, contentType: 'text/html', body: html })
    if (success && url === 'https://brand.example/mark.png')
      return route.fulfill({
        headers,
        contentType: 'image/png',
        body: Buffer.from(png.split(',')[1], 'base64'),
      })
    return route.abort()
  })
  return { calls, png }
}

test('website and logo each require an action, imported copy persists and reaches Ad layouts', async ({
  page,
  baseURL,
}) => {
  const { calls } = await mock(page, baseURL)
  await page.goto('./#ads')
  await page.getByRole('button', { name: 'Import from website' }).click()
  await page.locator('.brandImport [type=url]').fill('https://brand.example/')
  expect(calls).toHaveLength(0)
  await page.locator('[data-read]').click()
  await expect(page.locator('[data-field=brand]')).toHaveValue('Cloud & Sky')
  await expect(page.locator('[data-field=title]')).toHaveValue('Travel lighter')
  await expect(page.locator('[data-field=cta]')).toHaveValue('Shop bags')
  await expect(page.locator('[data-address]')).toHaveText('https://brand.example/mark.png')
  expect(calls.map((c) => c.url)).toEqual(['https://brand.example/'])
  await page.locator('[data-logo-read]').click()
  await expect(page.locator('.brandImport img')).toHaveAttribute('src', /^data:image\/png/)
  await page.locator('[data-apply]').click()
  await expect(page.locator('[name=accent]')).toHaveValue('#3399ff')
  await page.locator('[data-store]').click()
  await expect(page.locator('.kitDesk [role=status]')).toContainText('saved')
  await page.reload()
  await expect(page.locator('[name=brand]')).toHaveValue('Cloud & Sky')
  await expect(page.locator('.kitForm [name=description]')).toHaveValue('Summer travel')
  await expect(page.locator('[name=website]')).toHaveValue('https://brand.example')
  await expect(page.locator('.kitForm .kitPalette button')).toHaveCount(2)
  await page.locator('[data-single]').click()
  await expect(page.locator('#headline')).toHaveValue('Travel lighter')
  await expect(page.locator('#tagline')).toHaveValue('Shop bags')
  await page.locator('#keep').click()
  await expect(page.locator('#filesList article')).toHaveCount(1)
  expect(calls.map((c) => c.url)).toEqual([
    'https://brand.example/',
    'https://brand.example/mark.png',
  ])
  for (const item of calls) expect(item.headers.referer).toBeUndefined()
})

test('offline HTML import never executes markup or fetches resources on mobile', async ({
  page,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const { calls, png } = await mock(page, baseURL)
  await page.goto('./#ad-studio')
  await page.locator('[data-import-brand]').click()
  await choose(page, html.replace('/mark.png', png))
  await expect(page.locator('[data-logo-read]')).toHaveText('Use embedded logo')
  await page.locator('[data-logo-read]').click()
  await expect(page.locator('.brandImport img')).toBeVisible()
  await page.locator('[data-field=title]').fill('Free luggage')
  await page.locator('[data-colors] button').last().click()
  expect(await page.locator('.brandImport').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(
    0,
  )
  await page.locator('[data-apply]').click()
  await expect(page.locator('[name=accent]')).toHaveValue('#de0364')
  await expect(page.locator('[name=title]')).toHaveValue('Free luggage')
  expect(await page.evaluate(() => window.executed)).toBeUndefined()
  expect(calls).toHaveLength(0)
})

test('invalid addresses are refused and a blocked website can fall back to saved HTML', async ({
  page,
  baseURL,
}) => {
  const { calls } = await mock(page, baseURL, false)
  await page.goto('./#ad-studio')
  await page.locator('[data-import-brand]').click()
  const url = page.locator('.brandImport [type=url]')
  await url.fill('https://127.0.0.1/')
  await page.locator('[data-read]').click()
  await expect(page.locator('[data-message]')).toContainText('public HTTPS')
  expect(calls).toHaveLength(0)
  await url.fill('https://brand.example/')
  await page.locator('[data-read]').click()
  await expect(page.locator('[data-message]')).toContainText('Try importing')
  await choose(page, '<title>Fallback | Studio</title><img class=logo src="javascript:alert(1)">')
  await expect(page.locator('[data-choices]')).toBeHidden()
  await page.locator('[data-apply]').click()
  await expect(page.locator('[name=brand]')).toHaveValue('Fallback')
  expect(calls).toHaveLength(1)
})

for (const width of [1440, 390]) {
  test('Brand details and campaign navigation at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
    await page.goto('./#ad-studio')
    const brand = page.locator('.kitForm [name=brand]')
    await expect(brand).toBeInViewport()
    await expect(page.locator('[data-logo]')).toBeInViewport()
    const logo = await page.locator('.kitLogo').boundingBox()
    const name = await page.locator('.kitName').boundingBox()
    if (width === 390) expect(name.y).toBeGreaterThan(logo.y + logo.height)
    else {
      expect(logo.y).toBe(name.y)
      expect(name.width).toBeGreaterThan(1.9 * logo.width)
    }
    await brand.fill('Cape')
    for (const name of ['description', 'claims', 'audience', 'voice']) {
      await page.locator('.kitForm [name=' + name + ']').fill('For review · ' + name)
    }
    await page.locator('[data-store]').click()
    await expect(page.locator('.kitDesk [role=status]')).toContainText('saved')
    await page.reload()
    await expect(brand).toHaveValue('Cape')
    for (const name of ['description', 'claims', 'audience', 'voice'])
      await expect(page.locator('.kitForm [name=' + name + ']')).toHaveValue('For review · ' + name)
    await page.locator('[data-preview]').click()
    await expect(page.locator('.kitFrames canvas').last()).toBeInViewport()
    const download = page.waitForEvent('download')
    await page.locator('[data-zip]').click()
    const { unzipSync, strFromU8 } = await import('fflate')
    const archive = unzipSync(await readFile(await (await download).path()))
    const settings = strFromU8(archive['campaign.json'])
    expect(settings).toContain('Cape')
    expect(settings).not.toContain('For review')
    await page.locator('[data-back]').click()
    await expect(brand).toBeFocused()
    await expect(brand).toBeInViewport()
    expect(await page.locator('#desk').evaluate((d) => d.scrollWidth - d.clientWidth)).toBe(0)
  })
}

test('A slow first photo cannot swallow the import action', async ({ page }) => {
  await page.addInitScript(() => {
    const decode = HTMLImageElement.prototype.decode
    let resume
    const blocked = new Promise((resolve) => {
      resume = resolve
    })
    window.loadPhotos = resume
    HTMLImageElement.prototype.decode = async function () {
      await blocked
      return decode.call(this)
    }
  })
  await page.goto('./#ad-studio')
  await expect(page.locator('.brandPending')).toBeVisible()
  await expect(page.locator('[data-import-brand]')).toHaveCount(0)
  await page.evaluate(() => window.loadPhotos())
  await page.locator('[data-import-brand]').click()
  await expect(page.locator('.brandImport [type=url]')).toBeVisible()
})

test('a saved page in an older encoding keeps its accents', async ({ page }) => {
  await page.goto('./#ad-studio')
  await page.getByRole('button', { name: 'Import from website' }).click()
  await choose(page, Buffer.from('<meta charset="windows-1252"><title>Café Zoë</title><h1>Crème brûlée</h1>', 'latin1'))
  await expect(page.locator('[data-field=brand]')).toHaveValue('Café Zoë')
  await expect(page.locator('[data-field=title]')).toHaveValue('Crème brûlée')
})
