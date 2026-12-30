import { expect, test } from '@playwright/test'

const picker = (page) => page.locator('dialog.savedProjects')
const rows = (page) => picker(page).locator('li')

async function picture(page, color) {
  const src = await page.evaluate((color) => {
    const canvas = document.createElement('canvas')
    canvas.width = 180
    canvas.height = 120
    const g = canvas.getContext('2d')
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 180, 120)
    g.fillStyle = color
    g.fillRect(55, 25, 70, 70)
    return canvas.toDataURL()
  }, color)
  return { src, file: { name: 'art.png', mimeType: 'image/png', buffer: Buffer.from(src.split(',')[1], 'base64') } }
}
async function choose(page, button, { file }) {
  const incoming = page.waitForEvent('filechooser')
  await button.click()
  await (await incoming).setFiles(file)
}
// Store the only project the way an earlier version did, without a list or ids.
const makeEarlier = (page, tool) =>
  page.evaluate(
    (tool) =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-library')
        open.onsuccess = () => {
          const change = open.result.transaction('items', 'readwrite')
          const items = change.objectStore('items')
          items.get(tool + '-list').onsuccess = ({ target }) => {
            const key = tool + '/' + target.result[0].id
            items.get(key).onsuccess = ({ target }) => {
              const value = target.result
              for (const state of value.states || []) delete state.projectId
              items.delete(key)
              items.delete(tool + '-list')
              items.put(value, tool)
            }
          }
          change.oncomplete = resolve
        }
      }),
    tool,
  )

async function vector(page, art) {
  await page.goto('./#home')
  await page.goto('./#vectorize')
  await expect(page.locator('#vectorInfo')).toContainText('paths')
  await choose(page, page.getByRole('button', { name: 'Add a picture', exact: true }), art)
  await expect(page.locator('.vectorDesk')).toBeVisible()
  await saveVector(page)
}
async function saveVector(page) {
  await expect(page.locator('#vectorSave')).toBeEnabled()
  await page.locator('#vectorSave').click()
  await expect(page.getByText('Vector project saved')).toBeVisible()
  await expect(page.locator('#vectorSave')).toBeEnabled()
}
const traced = (page) => page.locator('.vectorDesk .meshWindow img:not(#svgPreview)')

test('Vectorize keeps every project, updates the open one and deletes on request', async ({ page }) => {
  await page.goto('./')
  const red = await picture(page, '#f00')
  const blue = await picture(page, '#00f')
  await vector(page, red)
  await makeEarlier(page, 'vector-project-v1')
  await page.reload()
  await vector(page, blue)
  await page.reload()
  await page.locator('#vectorOpen').click()
  await expect(rows(page).locator('b')).toHaveText(['Vector project', 'Earlier project'])
  await rows(page).last().locator('[data-project]').click()
  await expect(traced(page)).toHaveAttribute('src', red.src)
  // Saving the reopened project updates it instead of adding a copy.
  await page.locator('#colors').selectOption('4')
  await saveVector(page)
  await page.reload()
  await page.locator('#vectorOpen').click()
  await expect(rows(page)).toHaveCount(2)
  await expect(rows(page).locator('img')).toHaveCount(2)
  await rows(page).first().locator('[data-project]').click()
  await expect(traced(page)).toHaveAttribute('src', red.src)
  await expect(page.locator('#colors')).toHaveValue('4')
  page.on('dialog', (dialog) => dialog.accept())
  await page.locator('#vectorOpen').click()
  await rows(page).first().locator('[data-remove]').click()
  await expect(rows(page)).toHaveCount(1)
  await picker(page).locator('[data-close]').click()
  // The only project left opens without a question.
  await page.locator('#vectorOpen').click()
  await expect(traced(page)).toHaveAttribute('src', blue.src)
  await expect(page.locator('#colors')).toHaveValue('8')
})

test('3D keeps every project, also when undo returns to another picture', async ({ page }) => {
  const front = page.locator('#meshBefore')
  const save = async () => {
    await page.locator('#meshSave').click()
    await expect(page.locator('#meshInfo')).toContainText('Project saved')
  }
  const reopen = async (row) => {
    await page.locator('#meshOpen').click()
    if (row) await row().locator('[data-project]').click()
    await expect(page.locator('#meshInfo')).toContainText('restored')
  }
  await page.goto('./#3d')
  await expect(page.locator('#meshInfo')).toContainText('triangles')
  const red = await picture(page, '#f00')
  const blue = await picture(page, '#00f')
  await choose(page, page.locator('#meshUpload'), red)
  await expect(front).toHaveAttribute('src', red.src)
  await save()
  await makeEarlier(page, 'mesh-project-v1')
  await page.reload()
  await reopen()
  await expect(front).toHaveAttribute('src', red.src)
  // Another picture in the same editor starts another project.
  await choose(page, page.locator('#meshUpload'), blue)
  await expect(front).toHaveAttribute('src', blue.src)
  await save()
  // Undo goes back to the first picture. Saving now must not replace the second.
  await page.locator('#meshUndo').click()
  await expect(front).toHaveAttribute('src', red.src)
  await page.locator('#depth').fill('-60')
  await save()
  await page.reload()
  await page.locator('#meshOpen').click()
  await expect(rows(page)).toHaveCount(2)
  await picker(page).locator('[data-close]').click()
  await reopen(() => rows(page).last())
  await expect(front).toHaveAttribute('src', blue.src)
  await reopen(() => rows(page).first())
  await expect(front).toHaveAttribute('src', red.src)
  await expect(page.locator('#depth')).toHaveValue('-60')
})

test('Change region keeps the edits of every picture', async ({ page }) => {
  const canvas = page.locator('#regionCanvas')
  const pixels = () => canvas.evaluate((node) => node.toDataURL())
  const revisions = page.locator('.regionVersions button')
  const edit = async () => {
    await page.locator('#maskAll').click()
    await page.locator('#regionEffect').selectOption('Tint')
    await page.locator('#applyRegion').click()
  }
  const save = async () => {
    await page.locator('#regionSave').click()
    await expect(page.locator('#regionInfo')).toContainText('Edits saved')
  }
  await page.goto('./#retouch')
  const red = await picture(page, '#f00')
  const blue = await picture(page, '#00f')
  await choose(page, page.locator('#regionUpload'), red)
  await expect(page.locator('#regionSize')).toHaveText('180 × 120')
  await edit()
  await expect(revisions).toHaveCount(2)
  const first = await pixels()
  await save()
  await makeEarlier(page, 'region-project-v1')
  await choose(page, page.locator('#regionUpload'), blue)
  await expect(revisions).toHaveCount(1)
  const second = await pixels()
  expect(second).not.toEqual(first)
  await save()
  await page.reload()
  await page.locator('#regionOpen').click()
  await expect(rows(page).locator('b')).toHaveText(['Region edit', 'Earlier project'])
  await rows(page).last().locator('[data-project]').click()
  await expect(page.locator('#regionInfo')).toContainText('restored')
  await expect(revisions).toHaveCount(2)
  expect(await pixels()).toEqual(first)
  // Saving the reopened edits updates them. The other picture stays.
  await edit()
  await expect(revisions).toHaveCount(3)
  await save()
  await page.locator('#regionOpen').click()
  await expect(rows(page)).toHaveCount(2)
  await rows(page).last().locator('[data-project]').click()
  await expect(revisions).toHaveCount(1)
  expect(await pixels()).toEqual(second)
})
