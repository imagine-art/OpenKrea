import { expect, test } from '@playwright/test'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const picker = (page) => page.locator('dialog.savedProjects')
const entry = (page, name) => picker(page).locator('li').filter({ hasText: name })
const saved = (page) => page.locator('.seqFoot [role=status]')
const motion = (page) => page.locator('.motionFoot [role=status]')

async function sequence(page, name, open = '#sequenceDemo') {
  await page.goto('/#home')
  await page.goto('/#video')
  await page.locator(open).click()
  await page.getByLabel('Sequence name').fill(name)
  await page.locator('[data-store]').click()
  await expect(saved(page)).toContainText('Project saved')
}
// Write a record the way an earlier version did.
const put = (page, key, value) =>
  page.evaluate(
    ([key, value]) =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-library')
        open.onsuccess = () => {
          const change = open.result.transaction('items', 'readwrite')
          change.objectStore('items').put(value, key)
          change.oncomplete = resolve
        }
      }),
    [key, value],
  )

test('saving a second sequence keeps the first, and each one can be reopened', async ({ page }) => {
  await sequence(page, 'Holiday film')
  await sequence(page, 'Product film')
  // Saving an open project again updates it instead of adding a copy.
  await page.getByLabel('Resolution', { exact: true }).selectOption('360')
  await page.locator('[data-store]').click()
  await page.locator('[data-back]').click()
  await page.locator('#sequenceRestore').click()
  await expect(picker(page).locator('li')).toHaveCount(2)
  await expect(picker(page).locator('li').first()).toContainText('Product film')
  await expect(picker(page).locator('img')).toHaveCount(2)
  await entry(page, 'Holiday film').locator('[data-project]').click()
  await expect(page.getByLabel('Sequence name')).toHaveValue('Holiday film')
  await expect(page.getByLabel('Resolution', { exact: true })).toHaveValue('720')
  await page.getByLabel('Sequence name').fill('Summer film')
  await page.locator('[data-store]').click()
  await expect(saved(page)).toContainText('Project saved')
  await page.reload()
  await page.locator('#sequenceRestore').click()
  await expect(picker(page).locator('li b')).toHaveText(['Summer film', 'Product film'])
  page.on('dialog', (dialog) => dialog.accept())
  await button(page, 'Delete Summer film').click()
  await expect(picker(page).locator('li')).toHaveCount(1)
  await button(page, 'Close').click()
  // The only project left opens without a question.
  await page.locator('#sequenceRestore').click()
  await expect(page.getByLabel('Sequence name')).toHaveValue('Product film')
  await expect(page.getByLabel('Resolution', { exact: true })).toHaveValue('360')
})

test('the project of an earlier version stays available', async ({ page }) => {
  await sequence(page, 'From before')
  const project = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-library')
        open.onsuccess = () => {
          const items = open.result.transaction('items', 'readwrite').objectStore('items')
          items.get('video-sequence-v1-list').onsuccess = ({ target }) => {
            items.get('video-sequence-v1/' + target.result[0].id).onsuccess = ({ target }) => {
              resolve(target.result)
              items.clear()
            }
          }
        }
      }),
  )
  delete project.id
  await put(page, 'video-sequence-v1', project)
  await page.reload()
  await sequence(page, 'New one')
  await page.reload()
  await page.locator('#sequenceRestore').click()
  await expect(picker(page).locator('li b')).toHaveText(['New one', 'From before'])
  await entry(page, 'From before').locator('[data-project]').click()
  await expect(page.locator('.seqStrip button')).toHaveCount(3)
  await expect(page.getByLabel('Sequence name')).toHaveValue('From before')
})

test('Motion Studio keeps several projects, also when undo returns to another one', async ({
  page,
}) => {
  const name = page.getByLabel('Motion name')
  const save = async () => {
    await page.locator('[data-save]').click()
    await expect(motion(page)).toContainText('Project saved')
  }
  await page.goto('/#motion-studio')
  await expect(motion(page)).toContainText('24 fps')
  await name.fill('Opening')
  await name.press('Tab')
  await save()
  // A preset starts another project in the same editor.
  await page.locator('.motionPresets').getByRole('button', { name: 'Orbit', exact: true }).click()
  await expect(name).not.toHaveValue('Opening')
  await name.fill('Closing')
  await name.press('Tab')
  await save()
  // Undo goes back to Opening. Saving now must not write it over Closing.
  await page.locator('.motionTools [data-undo]').click()
  await expect(name).not.toHaveValue('Closing')
  await page.locator('.motionTools [data-undo]').click()
  await expect(name).toHaveValue('Opening')
  await save()
  await page.reload()
  await expect(motion(page)).toContainText('24 fps')
  await page.locator('[data-open]').click()
  await expect(picker(page).locator('li b')).toHaveText(['Opening', 'Closing'])
  await entry(page, 'Closing').locator('[data-project]').click()
  await expect(name).toHaveValue('Closing')
  // The undo history that was saved with this project also leads back to Opening.
  await page.locator('.motionTools [data-undo]').click()
  await page.locator('.motionTools [data-undo]').click()
  await expect(name).toHaveValue('Opening')
  await name.fill('Opening again')
  await name.press('Tab')
  await save()
  await page.locator('[data-open]').click()
  await expect(picker(page).locator('li b')).toHaveText(['Opening again', 'Closing'])
})

test('photo edits of two pictures are both kept', async ({ page }) => {
  const save = async (light) => {
    await expect(page.locator('.photoLab')).not.toHaveAttribute('aria-busy', 'true')
    await page.locator('#light').fill(light)
    await page.locator('#savePhoto').click()
    await expect(page.locator('#editStatus')).toContainText('Edits saved')
    await expect(page.locator('.photoLab')).not.toHaveAttribute('aria-busy', 'true')
  }
  await page.goto('/#edit')
  await save('130')
  await page.reload()
  await save('70')
  await save('60')
  await page.locator('#resumePhoto').click()
  await expect(picker(page).locator('li')).toHaveCount(2)
  await picker(page).locator('[data-project]').last().click()
  await expect(page.locator('#editStatus')).toContainText('controls restored')
  await expect(page.locator('#light')).toHaveValue('130')
  await save('140')
  await page.locator('#resumePhoto').click()
  await expect(picker(page).locator('li')).toHaveCount(2)
})
