import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

async function upload(page, button) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 192
    canvas.height = 128
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 192, 128)
    g.fillStyle = '#000'
    g.fillRect(0, 0, 96, 128)
    g.fillStyle = '#3879d0'
    g.fillRect(36, 48, 120, 32)
    return canvas.toDataURL()
  })
  const incoming = page.waitForEvent('filechooser')
  await page.locator(button).click()
  const picker = await incoming
  await picker.setFiles({
    name: 'colors.png',
    mimeType: 'image/png',
    buffer: Buffer.from(data.split(',')[1], 'base64'),
  })
  return data
}

const pixels = (page, selector) => page.locator(selector).evaluate((canvas) => canvas.toDataURL())
async function download(page, selector) {
  const incoming = page.waitForEvent('download')
  await page.locator(selector).click()
  return readFile(await (await incoming).path())
}

test('photo edits, active light and redo history reopen with an identical editable PNG', async ({ page }) => {
  await page.goto('./#edit')
  await upload(page, '#uploadPhoto')
  await expect(page.locator('#resolutionInfo')).toHaveText('192 × 128')
  await page.locator('#aspect').selectOption('1:1')
  await page.locator('#expandPanel summary').click()
  await page.locator('#right').fill('25')
  await page.locator('#lighting summary').click()
  await page.locator('[data-place=fill]').click()
  await page.locator('#fillPower').fill('58')
  await page.locator('#compare').fill('35')
  await page.locator('#contrast').fill('128')
  const edited = await pixels(page, '#result')
  await page.locator('#photoUndo').click()
  const previous = await pixels(page, '#result')
  expect(previous).not.toEqual(edited)
  await page.locator('#savePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('Edits saved')
  await page.reload()
  await page.locator('#resumePhoto').click()
  await expect(page.locator('#editStatus')).toContainText('controls restored')
  await expect(page.locator('#resolutionInfo')).toHaveText('160 × 128')
  await expect(page.locator('#compare')).toHaveValue('35')
  await expect(page.locator('[data-place=fill]')).toHaveAttribute('aria-pressed', 'true')
  expect(await pixels(page, '#result')).toEqual(previous)
  await page.locator('#photoRedo').click()
  expect(await pixels(page, '#result')).toEqual(edited)
  expect(await download(page, '#exportArt')).toEqual(Buffer.from(edited.split(',')[1], 'base64'))
})

test('a saved relief keeps depth, texture and camera and exports the restored shape and edges', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('./#3d')
  await expect(page.locator('#meshInfo')).toContainText('triangles')
  const original = await upload(page, '#meshUpload')
  await expect(page.locator('#meshInfo')).toContainText('192 × 128')
  await page.locator('#depth').fill('-84')
  const preview = await page.locator('#meshRotate').isEnabled()
  if (preview) {
    await page.locator('#meshRotate').click()
    const stage = await page.locator('#meshStage').boundingBox()
    await page.mouse.move(stage.x + 200, stage.y + 175)
    await page.mouse.down()
    await page.mouse.move(stage.x + 285, stage.y + 250, { steps: 6 })
    await page.mouse.up()
  }
  await page.locator('#material').selectOption('Wireframe')
  await page.locator('#meshUndo').click()
  await expect(page.locator('#material')).toHaveValue('Textured')
  await page.locator('#meshSave').click()
  await expect(page.locator('#meshInfo')).toContainText('Project saved')
  await page.reload()
  await page.locator('#meshOpen').click()
  await expect(page.locator('#meshInfo')).toContainText('restored')
  await expect(page.locator('#depth')).toHaveValue('-84')
  await expect(page.locator('#meshBefore')).toHaveAttribute('src', original)
  await expect(page.locator('#meshRotate')).toHaveAttribute('aria-pressed', String(preview))
  const glb = async () => {
    const file = await download(page, '#glb')
    expect(file.toString('ascii', 0, 4)).toEqual('glTF')
    expect(file.readUInt32LE(8)).toEqual(file.length)
    return JSON.parse(file.toString('utf8', 20, 20 + file.readUInt32LE(12)))
  }
  const solid = await glb()
  expect(solid.images[0].mimeType).toBe('image/png')
  const positions = solid.accessors[solid.meshes[0].primitives[0].attributes.POSITION]
  expect(positions.max[2] - positions.min[2]).toBeCloseTo(0.84, 4)
  expect(solid.cameras[0].type).toBe('perspective')
  if (preview) {
    const camera = solid.nodes.find((node) => node.camera === 0)
    expect(camera.matrix[12]).not.toBeCloseTo(0.75, 2)
    // The page is at the downloads now, where the viewer rests. Saving brings it back.
    const file = await download(page, '#meshPng')
    const view = await pixels(page, '#meshStage #webgl-canvas')
    expect(file).toEqual(Buffer.from(view.split(',')[1], 'base64'))
  }
  await page.locator('#meshRedo').click()
  await expect(page.locator('#material')).toHaveValue('Wireframe')
  const lines = await glb()
  expect(lines.meshes[0].primitives[0].mode).toBe(1)
  expect(lines.nodes.find((node) => node.camera === 0).matrix)
    .toEqual(solid.nodes.find((node) => node.camera === 0).matrix)
})

test('Realtime reload and portable project keep the selected image, aspect and edited preview', async ({ page }) => {
  await page.goto('./#realtime')
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  await page.locator('#clear').click()
  await page.getByRole('button', { name: 'Original', exact: true }).click()
  const source = await upload(page, '#add')
  await expect(page.locator('#remove')).toBeEnabled()
  await page.locator('#layersButton').click()
  await page.locator('#liveAspect').selectOption('3:2')
  await expect(page.locator('#preview')).toHaveAttribute('height', '683')
  const before = await pixels(page, '#preview')
  await page.locator('#liveOpacity').fill('35')
  const frame = () => pixels(page, '#preview')
  await expect.poll(frame).not.toEqual(before)
  const after = await frame()
  await page.locator('#undo').click()
  await expect.poll(frame).toEqual(before)
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  await page.reload()
  await expect(page.locator('#liveAspect')).toHaveValue('3:2')
  await expect(page.locator('#layerList option:checked')).toHaveText('1 · Image')
  await page.locator('#redo').click()
  await expect(page.locator('#liveOpacity')).toHaveValue('35')
  await expect.poll(frame).toEqual(after)
  await page.locator('#project').click()
  const json = await download(page, '#saveProject')
  const drawing = JSON.parse(json.toString())
  expect(drawing.aspect).toBe('3:2')
  expect(drawing.nodes[0]).toMatchObject({ src: source, opacity: 0.35 })
  expect(drawing).not.toHaveProperty('workspace')
  await page.locator('#clear').click()
  await page.locator('#liveAspect').selectOption('2:3')
  await page.locator('#project').click()
  await page.locator('#projectFile').setInputFiles({
    name: 'drawing.json', mimeType: 'application/json', buffer: json,
  })
  await expect.poll(frame).toEqual(after)
  await expect(page.locator('#layerList')).toHaveValue('0')
  await page.locator('#download').click()
  expect(await download(page, '#savePng')).toEqual(Buffer.from(after.split(',')[1], 'base64'))
  await page.locator('#freeze').click()
  await page.locator('#clear').click()
  await expect(page.locator('#saveState')).toHaveText('Saved locally')
  await page.reload()
  await expect(page.locator('#mode')).toHaveText('Frozen')
  expect(await frame()).toEqual(after)
  await page.locator('#freeze').click()
  await expect.poll(frame).not.toEqual(after)
})
