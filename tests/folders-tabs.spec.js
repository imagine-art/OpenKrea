import { expect, test } from '@playwright/test'

async function newFolder(page, name) {
  page.once('dialog', (dialog) => dialog.accept(name))
  await page.getByRole('button', { name: 'New folder' }).click()
  await expect(page.locator('#collection')).toHaveValue(name)
}

test('folders made in two open tabs are both kept', async ({ context }) => {
  const first = await context.newPage()
  const second = await context.newPage()
  await first.goto('/#files')
  await second.goto('/#files')
  await newFolder(first, 'Sketches')
  await newFolder(second, 'Finals')
  await second.reload()
  await expect(second.locator('#collection option[value="Sketches"]')).toHaveCount(1)
  await expect(second.locator('#collection option[value="Finals"]')).toHaveCount(1)
})
