import { expect, test } from '@playwright/test'
import { fixture } from './sound-fixture.mjs'

const button = (page, name) => page.getByRole('button', { name, exact: true })
const wires = (page) => page.locator('#screens .connection')
const note = (page) => page.locator('.graphDesk [role=status]')
async function blank(page) {
  await page.goto('/#graph?blank=1')
  await expect(page.locator('.graphTools')).toBeVisible()
}

test('a workflow with a missing wire can be saved, reopened and completed', async ({ page }) => {
  await page.goto('/#graph')
  await expect(page.locator('.drawflow-node')).toHaveCount(3)
  await button(page, '+ Blend').click()
  await page.locator('.graph-blend input').fill('35')
  await page.getByLabel('Project name').fill('Half a blend')
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved as a draft. Invalid node or port: blend #4 needs one wire on input 1.')
  await page.reload()
  await button(page, 'Restore').click()
  await expect(page.locator('.drawflow-node')).toHaveCount(4)
  await expect(page.locator('.graph-blend input')).toHaveValue('35')
  await expect(wires(page)).toHaveCount(2)
  await expect(note(page)).toContainText('needs one wire on input 1')
  await button(page, 'Save as app').click()
  await expect(note(page)).toContainText('needs one wire on input 1')
  // Without the loose step, the same project is complete again.
  await page.locator('.graph-blend [aria-label="Remove node"]').click()
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toHaveText('Graph saved in this browser.')
  await page.goto('/#nodes')
  await expect(page.locator('#screens')).toContainText('Half a blend')
  await expect(page.locator('#screens')).not.toContainText('Draft')
})

test('one card and an empty prompt are kept, and marked as a draft', async ({ page }) => {
  await blank(page)
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved as a draft. A workflow needs 2–24 nodes.')
  await button(page, '+ Text to image').click()
  await page.locator('.graph-generate [name=seed]').fill('')
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved as a draft.')
  await page.goto('/#nodes')
  await page.getByRole('button', { name: /1 nodes · Draft/ }).click()
  await expect(page.locator('.graph-generate textarea')).toHaveValue('')
  await expect(page.locator('.graph-generate [name=seed]')).toHaveValue('')
  await page.locator('.graph-generate [name=seed]').fill('7')
  await page.locator('.graph-generate textarea').fill('A quiet harbor')
  await button(page, '+ Image output').click()
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('needs one wire')
  await page.reload()
  await button(page, 'Restore').click()
  await expect(page.locator('.graph-generate textarea')).toHaveValue('A quiet harbor')
})

test('a draft keeps an unconnected clip without the name of the private file', async ({ page }) => {
  await blank(page)
  await button(page, '+ Media').click()
  await button(page, '+ Audio input').click()
  await page.locator('.graph-recording input[type=file]').setInputFiles({
    ...(await fixture()),
    name: 'private-name.wav',
  })
  await expect(page.locator('.graph-recording audio')).toBeVisible()
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved as a draft.')
  const saved = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const open = indexedDB.open('openkrea-library')
        open.onsuccess = () => {
          const read = open.result.transaction('items').objectStore('items').get('workflow-projects-v1')
          read.onsuccess = () => {
            const [project] = read.result
            resolve({ text: JSON.stringify(project), size: project.entries[0].sound?.size })
          }
        }
      }),
  )
  expect(saved.text).not.toContain('private-name')
  expect(saved.size).toBeGreaterThan(1000)
  await button(page, 'Restore').click()
  await expect(page.locator('.graph-recording')).toHaveCount(1)
  await expect(page.locator('.graph-recording audio')).toBeVisible()
})

test('an app form waits while its output is replaced', async ({ page }) => {
  await page.goto('/#graph')
  await expect(page.locator('.drawflow-node')).toHaveCount(3)
  await button(page, 'App form').click()
  const mix = page.locator('[data-field="2-mix"]')
  await mix.getByLabel('Label', { exact: true }).fill('Ink strength')
  await button(page, 'Apply form').click()
  await page.locator('.graph-output [aria-label="Remove node"]').click()
  await button(page, 'Save graph').click()
  await expect(page.locator('#toast')).toContainText('Graph saved as a draft.')
  await page.reload()
  await button(page, 'Restore').click()
  await expect(page.locator('.drawflow-node')).toHaveCount(2)
  await button(page, 'Connect from Print filter').click()
  await button(page, 'Add Image output').click()
  await button(page, 'App form').click()
  await expect(mix.getByLabel('Label', { exact: true })).toHaveValue('Ink strength')
})
