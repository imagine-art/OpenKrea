import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from '@playwright/test'
import { apps as hostApps } from '../src/tools/hosts-archive.js'
import { builtinTools } from '../src/tools/index.js'
import { createRegistry } from '../src/tools/registry.js'

const base = new URL(process.env.BASE_URL || 'http://127.0.0.1:4193/')
const output = 'artifacts/screens'
const registry = createRegistry(builtinTools)
const links = new Map()
let failures = 0

// The router silently resolves unknown hashes to Home. Check the actual mounted
// tool, including public aliases and views that have their own query string.
const aliases = new Map(Object.entries({
  app: 'hosts', bots: 'agent', feed: 'moodboards', models: 'home',
  'apps/edit/image-to-image': 'image',
  'apps/edit/remove-object': 'retouch',
  'apps/edit/remove-text': 'retouch',
  'apps/lip-sync': 'lipsync',
  'apps/video-face-swap': 'recast',
  'apps/image-to-video': 'animate',
  'apps/background-remover': 'remove',
  'apps/vectorize': 'vectorize',
  'apps/ai-3d-model-generator': '3d',
  'apps/enhance': 'enhancer',
  'apps/sketch-to-image': 'realtime',
  'apps/enhance/image-upscaler': 'enhancer',
  'nodes/apps': 'apps',
}))
const screens = [
  '', ...registry.ids, ...aliases.keys(),
  'agent?plan=1', 'agent?bots=1', 'graph?blank=1', 'hosts?tab=devices', 'home?catalog=all',
  'image?setup=auto', 'image?setup=manual', 'apps?starter=cool-blue-print',
  'mesh?provider=fal', 'speech?provider=fal', 'remove?provider=fal',
  ...hostApps.map(app => 'hosts?app=' + app.id),
  ...['effects', 'soundtrack', 'score', 'transcribe', 'clone'].map(mode => 'audio?mode=' + mode),
  ...['projects', 'apps', 'templates', 'examples', 'filters'].map(tab => 'nodes?tab=' + tab),
  ...['teams', 'projects', 'styles', 'publish', 'billing', 'organization', 'developer']
    .map(tab => 'workspace?tab=' + tab),
]

function fail(label, reason) {
  failures++
  console.error(`[${label}] ${reason}`)
}

async function collectLinks(page, label, routes, models) {
  const anchors = await page.locator('a[href], a:visible').evaluateAll(async elements => {
    const values = new Set(elements.map(a => a.getAttribute('href')?.trim() || ''))
    for (const href of values) {
      if (/^(data|blob):/i.test(href)) {
        const file = await fetch(href)
        if (!file.ok || !(await file.blob()).size) throw Error('Broken download')
        values.delete(href)
      }
    }
    return [...values]
  })
  for (const href of anchors) {
    try {
      assert(href && href !== '#', 'Empty link')
      const url = new URL(href, page.url())
      assert(['http:', 'https:'].includes(url.protocol), 'Unsupported link protocol')
      if (url.origin !== base.origin || url.pathname !== base.pathname) {
        url.hash = ''
        if (!links.has(url.href)) links.set(url.href, label)
        continue
      }
      const route = url.hash.slice(1).replace(/^\//, '')
      const [name, query] = route.split('?')
      assert(!url.hash || registry.ids.includes(name) || aliases.has(name), 'Unknown route')
      // Rates can link to dozens of models using the same task screen.
      // Capture the first one for each task and check the rest in that tab.
      const params = new URLSearchParams(query)
      const model = name === 'imagineart' ? params.get('model') : null
      if (model !== null) {
        assert(model, 'Missing model ID')
        const kind = params.get('kind')
        if (!models.has(kind)) models.set(kind, new Map())
        models.get(kind).set(route, model)
        if (models.get(kind).size > 1) continue
      }
      routes.add(route)
    } catch (error) {
      fail(label, `${error.message} (${JSON.stringify(href)})`)
    }
  }
}

async function checkScreen(page, route) {
  const [name, query] = route.split('?')
  const id = aliases.get(name) ?? (name || 'home')
  const params = new URLSearchParams(query)
  const response = await page.goto(new URL(route ? '#' + route : '', base).href)
  assert(response?.ok(), `Document HTTP ${response?.status()}`)
  await page.locator('body[data-tool]').waitFor()
  const actual = await page.locator('body').getAttribute('data-tool')
  assert.equal(actual, id, `Expected ${id}, mounted ${actual}`)
  const area = registry.resolve(id).live ? '#live' : '#screens'
  await page.waitForFunction(selector => {
    const root = document.querySelector(selector)
    if (!root?.innerText.trim() || !root.checkVisibility({ opacityProperty: true })) return false
    return [...root.querySelectorAll('button, input, select, textarea, a, canvas, iframe')].some(el => {
      const box = el.getBoundingClientRect()
      return box.width && box.height && box.top < innerHeight && box.bottom > 0 &&
        box.left < innerWidth && box.right > 0 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    })
  }, area)
  if (name === 'app' || route === 'hosts?tab=devices') await page.locator('.hostDevices').waitFor()
  if (name === 'bots' || route === 'agent?plan=1' || route === 'agent?bots=1')
    await page.locator('#agentHub .agentPane button').first().waitFor()
  if (name === 'feed') await page.locator('.community').waitFor()
  if (id === 'image' && params.has('setup')) await page.locator('#settings[open]').waitFor()
  if (id === 'edit') {
    await page.locator('.photoLab:not([inert]) #layerDesk').waitFor()
    await page.frameLocator('#layerDesk').locator('#canvas_minipaint').waitFor()
  }
  if (id === 'realtime') await page.locator('#drawing canvas').first().waitFor()
  if (['3d', 'mesh'].includes(id) && !params.has('provider')) await page.locator('#glb:enabled').waitFor()
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => document.fonts.ready)
  if (id === 'imagineart' && params.has('model'))
    assert.equal(await page.locator('.iaDesk select[name=model]').inputValue(), params.get('model'))
  if (id === 'hosts' && params.has('app'))
    assert.equal(await page.locator('.hostDesk nav [aria-pressed=true]').getAttribute('data-id'), params.get('app'))
  if (id === 'audio' && params.has('mode'))
    assert.equal(await page.locator('.soundCreate select[name=task]').inputValue(), params.get('mode'))
  if (id === 'apps' && params.has('starter'))
    assert.equal(await page.locator('.appLibrary [aria-label="App version"]').inputValue(), params.get('starter'))
  // The shell reports rejected tool mounts via a toast, even after rendering
  // part of the UI, so these failures do not always trigger a pageerror.
  const notices = await page.locator('#toast, #screens [role=alert]:visible').allTextContents()
  assert(!notices.some(text => text.trim()), notices.join(' / '))
}

async function visit(context, size, route, routes, models) {
  const page = await context.newPage()
  let label = `${size} ${route ? '#' + route : '/'}`
  const path = output + '/' + size + '-' + (route || 'launch').replace(/[^\w-]+/g, '-') + '.png'
  page.on('crash', () => fail(label, 'Chromium page crashed'))
  page.on('pageerror', error => fail(label, error.stack || error.message))
  page.on('console', message => {
    if (message.type() === 'error') fail(label, `${message.text()} ${message.location().url}`)
  })
  page.on('response', response => {
    if (response.status() >= 400) fail(label, `HTTP ${response.status()} ${response.url()}`)
  })
  try {
    console.log(label)
    await checkScreen(page, route)
    await collectLinks(page, label, routes, models)
    await page.screenshot({ path, animations: 'disabled' })
    const params = new URLSearchParams(route.split('?')[1])
    if (route.startsWith('imagineart?') && params.has('model')) {
      for (const [other, id] of models.get(params.get('kind'))) {
        if (other === route) continue
        label = `${size} #${other}`
        await page.evaluate(hash => { location.hash = hash }, other)
        await page.waitForFunction(expected =>
          document.querySelector('.iaDesk select[name=model]')?.value === expected, id)
      }
    }
    if (route === 'home') {
      await page.locator('#rail a[data-tool=image]').click()
      await page.locator('body[data-tool=image] #description').waitFor()
    }
    if (route === '3d') {
      await page.locator('#meshSplat').click()
      await page.locator('.scanStudio [data-import]:enabled').waitFor()
      await page.screenshot({ path: `${output}/${size}-scan.png` })
    }
  } catch (error) {
    fail(label, error.stack || error.message)
    await page.screenshot({ path: path.replace('.png', '-failed.png'), timeout: 5000 }).catch(() => {})
  } finally {
    await page.close()
  }
}

async function checkLink(href, source) {
  const external = new URL(href).origin !== base.origin
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(href, { signal: AbortSignal.timeout(15000) })
      await response.body?.cancel()
      if (external && [401, 403, 429, 451].includes(response.status)) {
        console.warn(`[${source}] External site refused link check (HTTP ${response.status}) ${href}`)
        return
      }
      assert(response.ok, `HTTP ${response.status}`)
      if (!external) assert(!response.headers.get('content-type')?.includes('text/html'),
        'Static link returned the app fallback')
      return
    } catch (error) {
      if (attempt) fail(source, `${href} ${error.cause || error.message}`)
      else await delay(1000)
    }
  }
}

await mkdir(output, { recursive: true })
const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] })
try {
  for (const [size, width, height] of [['desktop', 1440, 900], ['phone', 390, 844]]) {
    const mobile = size === 'phone'
    const context = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile })
    context.setDefaultTimeout(15000)
    const routes = new Set(screens)
    const models = new Map()
    // Set iteration also visits new destinations discovered in the rendered app.
    for (const route of routes) await visit(context, size, route, routes, models)
    await context.close()
  }
} finally {
  await browser.close()
}
const targets = [...links]
console.log(`Checking ${targets.length} unique HTTP destinations`)
for (let i = 0; i < targets.length; i += 4)
  await Promise.all(targets.slice(i, i + 4).map(([href, source]) => checkLink(href, source)))
if (failures) throw Error(`${failures} screen or link checks failed`)
