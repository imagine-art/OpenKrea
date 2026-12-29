// Capture the routes in the media credits without changing the gallery.
import { createServer } from 'node:http'
import { readFileSync, realpathSync, mkdtempSync, statSync, createReadStream, copyFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { extname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const { chromium } = createRequire(import.meta.url)('playwright-core')
const root = realpathSync(fileURLToPath(new URL('../dist', import.meta.url)))
const output = mkdtempSync(join(tmpdir(), 'OpenKrea-screens-'))
const rows = readFileSync(new URL('media-sources.md', import.meta.url), 'utf8')
const inventory = [...rows.matchAll(/^\| `(#[^`]+|#)` \|/gm)].map((m) => m[1])
const refresh = process.argv.includes('--refresh-guide')
const requested = process.argv.slice(2).filter(arg => arg !== '--refresh-guide')
const routes = requested.length ? requested : inventory
const captures = []
if (!routes.length || routes.some((route) => !inventory.includes(route)))
  throw Error('Use an exact route from the screen table including its # prefix.')
const types = {
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.html': 'text/html',
  '.json': 'application/json',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.mp4': 'video/mp4',
}
const prefix = '/OpenKrea/'
const server = createServer((req, res) => {
  try {
    const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname)
    if (!path.startsWith(prefix)) throw Error()
    const file = realpathSync(join(root, path.slice(prefix.length) || 'index.html'))
    if (!file.startsWith(root + sep) || !statSync(file).isFile()) throw Error()
    res.setHeader('Content-Type', types[extname(file)] || 'application/octet-stream')
    createReadStream(file)
      .on('error', () => res.destroy())
      .pipe(res)
  } catch {
    res.writeHead(404)
    res.end()
  }
})
const browser = await chromium.launch({ channel: process.env.SCREEN_BROWSER || 'chrome', headless: true })
try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const base = 'http://127.0.0.1:' + server.address().port + prefix
  const issues = []
  // Navigate at the target width so phone-specific initial layouts and tab links run.
  async function inspect(width) {
    const page = await browser.newPage({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      deviceScaleFactor: 1,
      isMobile: width === 390,
      hasTouch: width === 390,
    })
    let current
    page.on('pageerror', (e) => issues.push([current, width, e.message]))
    for (const route of routes) {
      current = route
      await page.goto(base + route, { waitUntil: 'domcontentloaded' })
      const tool = route.slice(1).split('?')[0] || 'home'
      await page.locator('body[data-tool="' + tool + '"]').waitFor({ timeout: 8000 })
      await page.waitForTimeout(360)
      await page.evaluate(() => {
        window.scrollTo(0, 0)
        return document.fonts.ready
      })
      const result = await page.evaluate(() => ({
        text: document.querySelector('#desk')?.innerText.trim().slice(0, 180),
        width: document.documentElement.scrollWidth,
      }))
      if (!result.text || /This page (stopped working|does not exist)/i.test(result.text))
        issues.push([route, width, 'Check rendering'])
      if (result.width > width + 1) issues.push([route, width, 'Horizontal overflow', result.width])
      const label =
        route
          .slice(1)
          .replace(/^\//, '')
          .replace(/[^a-z0-9-]/gi, '-') || 'landing'
      const picture = label + '-' + width + '.jpg'
      await page.screenshot({
        path: join(output, picture),
        quality: 85,
        animations: 'disabled',
      })
      captures.push(picture)
    }
    await page.close()
  }
  await inspect(1440)
  await inspect(390)
  console.log(routes.length + ' routes at 1440 and 390 pixels. Captures in ' + output)
  if (issues.length) {
    console.error(issues)
    process.exitCode = 1
  } else if (refresh) {
    for (const picture of captures)
      if (!rows.includes('(screens/preview/' + picture + ')'))
        throw Error('No gallery entry for ' + picture)
    for (const picture of captures)
      copyFileSync(join(output, picture), new URL('screens/preview/' + picture, import.meta.url))
  }
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
}
