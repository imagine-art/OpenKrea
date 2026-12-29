import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { STLLoader } from 'three/addons/loaders/STLLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js'

const button = (p, name) => p.getByRole('button', { name, exact: true })
async function file(p, name) {
  const key = button(p, 'Download ' + name)
  await expect(key).toBeEnabled()
  const [d] = await Promise.all([p.waitForEvent('download', { timeout: 15000 }), key.click()])
  expect(d.suggestedFilename()).toMatch(new RegExp('\\.' + name.toLowerCase() + '$'))
  return readFile(await d.path())
}
function inspect(bytes) {
  expect(bytes.toString('ascii', 0, 4)).toBe('glTF')
  expect(bytes.readUInt32LE(8)).toBe(bytes.length)
  const info = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  const { indices } = info.meshes[0].primitives[0]
  expect(info.accessors[indices].count).toBe(32768 * 3)
  expect(info.images[0].mimeType).toMatch(/^image\/(png|jpeg)$/)
  expect(info.images[0].bufferView).toBeGreaterThanOrEqual(0)
}
function shape(geometry, scale = 1) {
  const vertices = geometry.getAttribute('position')
  expect((geometry.index?.count ?? vertices.count) / 3).toBe(32768)
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  expect((max.x - min.x) / (max.y - min.y)).toBeCloseTo(2, 3)
  expect((max.z - min.z) / scale).toBeCloseTo(0.8, 3)
  expect((max.x - min.x) / scale).toBeCloseTo(3, 3)
}
// The model is saved with its camera. For a camera, FBXLoader reads the size of
// the browser window, which does not exist in this process.
function readFBX(buf) {
  globalThis.window = { innerWidth: 1440, innerHeight: 900 }
  try {
    return new FBXLoader().parse(buf, '')
  } finally {
    delete globalThis.window
  }
}
async function load(format, bytes) {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  if (format === 'PLY') return new PLYLoader().parse(buf)
  if (format === 'STL') return new STLLoader().parse(buf)
  const scene =
    format === 'GLB'
      ? (await new GLTFLoader().parseAsync(buf, '')).scene
      : format === 'FBX'
        ? readFBX(buf)
        : new OBJLoader().parse(bytes.toString())
  scene.updateMatrixWorld(true)
  const meshes = [], cameras = []
  scene.traverse((n) => {
    if (n.isMesh) meshes.push(n)
    if (n.isPerspectiveCamera) cameras.push(n)
  })
  expect(meshes).toHaveLength(1)
  expect(cameras).toHaveLength(format === 'OBJ' ? 0 : 1)
  const obj = meshes[0]
  return obj.geometry.applyMatrix4(obj.matrixWorld)
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (r) =>
    r.request().url().startsWith(baseURL) ? r.continue() : r.abort(),
  )
})
test('upload a 2:1 picture and read the exported relief geometry in five formats', async ({
  page: p,
}) => {
  test.setTimeout(60000)
  await p.setViewportSize({ width: 1440, height: 900 })
  await p.goto('./#apps/ai-3d-model-generator')
  await expect(p.locator('#meshInfo')).toContainText('triangles')
  const bounds = await p.locator('#meshStage').boundingBox()
  expect(bounds).toMatchObject({ x: 732, y: 112, width: 504, height: 504 })
  const image = await p.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 320
    c.height = 160
    const g = c.getContext('2d')
    g.fillStyle = 'black'
    g.fillRect(0, 0, 320, 160)
    g.fillStyle = 'white'
    g.fillRect(0, 0, 160, 160)
    return c.toDataURL().split(',')[1]
  })
  const upload = p.waitForEvent('filechooser')
  await p.locator('#meshUpload').click()
  await (
    await upload
  ).setFiles({ name: 'step.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
  await expect(p.locator('#meshInfo')).toContainText('320 × 160')
  await p.locator('#depth').fill('80')
  inspect(await file(p, 'GLB'))
  const textured = await file(p, 'FBX')
  expect(textured.toString('ascii', 0, 18)).toBe('Kaydara FBX Binary')
  expect(textured.includes(Buffer.from('Video'))).toBe(true)
  await p.locator('#material').selectOption('Clay')
  for (const format of ['GLB', 'STL', 'PLY', 'OBJ', 'FBX']) {
    const geometry = await load(format, await file(p, format))
    shape(geometry)
  }
  await p.locator('#trellis').click()
  await expect(p.locator('#mediaThumb')).toHaveAttribute('src', 'data:image/png;base64,' + image)
  await expect(p.locator('#mediaThumb')).toBeVisible()
})
test('phone relief preview compares the source, resets the camera and sends words to an unsent Image draft', async ({
  page: p,
}) => {
  await p.setViewportSize({ width: 390, height: 844 })
  await p.goto('./#3d')
  await expect(p.locator('#meshInfo')).toContainText('triangles')
  await p.evaluate(() => document.fonts.ready)
  const bounds = await p.locator('#meshStage').boundingBox()
  expect(bounds).toMatchObject({ x: 16, width: 358, height: 358 })
  expect(Math.abs(bounds.y - 281)).toBeLessThan(3)
  if (await p.locator('#meshStage canvas').count()) {
    await p.locator('#meshCompare').fill('31')
    await expect(p.locator('#meshBefore')).toHaveCSS('clip-path', 'inset(0px 69% 0px 0px)')
    await p.locator('#meshHandle').click()
    await expect(p.locator('#meshBefore')).toBeHidden()
    await expect(p.locator('#meshRotate')).toHaveAttribute('aria-pressed', 'true')
    await p.locator('#resetView').click()
    await p.locator('#meshHandle').click()
    await expect(p.locator('#meshBefore')).toBeVisible()
  } else {
    await expect(p.locator('#meshHint')).toContainText('cannot show the 3D preview')
    await expect(p.locator('#meshStill')).toBeDisabled()
  }
  await p.locator('#toMesh').fill('A folded map on a leather desk')
  await button(p, 'Open in Image').click()
  await expect(p.locator('#description')).toHaveValue('A folded map on a leather desk')
  await expect(p.locator('#imageHistory article')).toHaveCount(0)
})
test('a relief workflow can be restored, exported as an app and rerun in a new format', async ({
  page: p,
}) => {
  await p.goto('./#graph?blank=1')
  await button(p, '+ Image input').click()
  await button(p, 'Connect from Image input').click()
  await button(p, 'Add 3D relief').click()
  await button(p, 'Save graph').click()
  await expect(p.locator('#toast')).toContainText('Graph saved')
  await p.reload()
  await button(p, 'Restore').click()
  await expect(p.locator('.graph-relief select')).toHaveValue('GLB')
  await button(p, 'Run graph').click()
  await expect(p.locator('.graphDesk [role=status]')).toContainText('Rendered 2')
  inspect(await file(p, 'GLB'))
  await button(p, 'Save as app').click()
  await button(p, 'Select asset').click()
  await p.locator('#assetGrid button').first().click()
  await expect(p.locator('.appInputs img')).toBeVisible()
  await p.locator('.appInputs select').selectOption('STL')
  await button(p, 'Run app').click()
  const stl = await file(p, 'STL')
  expect(stl.readUInt32LE(80)).toBe(32768)
  expect(stl.length).toBe(84 + 32768 * 50)
})

test('a device without WebGL keeps the image and can still export a textured model', async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const context = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind.startsWith('webgl')) return null
      return context.call(this, kind, ...args)
    }
  })
  await p.goto('./#3d')
  await expect(p.locator('#meshInfo')).toContainText('triangles')
  await expect(p.locator('#meshBefore')).toBeVisible()
  await expect(p.locator('#meshHint')).toContainText('cannot show the 3D preview')
  await expect(p.locator('#meshHandle')).toBeHidden()
  await expect(p.locator('#meshStill')).toBeDisabled()
  await expect(p.locator('#meshCompare')).toBeDisabled()
  inspect(await file(p, 'GLB'))
})
