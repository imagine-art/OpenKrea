import { expect, test } from '@playwright/test'

const chats = (tab) => tab.locator('#agentThreads button')
const messages = (tab) => tab.locator('#conversation .user')
async function openChat(page) {
  await page.route('http://127.0.0.1:8789/**', (route) => {
    const data = route.request().postDataJSON()
    if (route.request().url().endsWith('/status'))
      return route.fulfill({ json: { comfy: true, gpu: 'Local', models: ['fixture.safetensors'], providers: ['comfyui'] } })
    return route.fulfill({ json: data.messages ? { text: 'Reply to ' + data.messages.at(-1).content } : { models: ['local'] } })
  })
  await page.goto('/#agent')
  await page.locator('#hardwareButton').click()
  await page.locator('[data-route="advanced"]').click()
  await page.locator('#modelAdvanced summary').click()
  await page.locator('#token').fill('test')
  await page.locator('#pair').click()
  await page.locator('#apply').click()
  await page.locator('#agentConnect').click()
  await expect(page.locator('#agentModel')).toHaveValue('local')
}
async function send(tab, text) {
  await tab.locator('#brief').fill(text)
  await tab.locator('#askAgent').click()
  await expect(tab.locator('#conversation .assistant').last()).toHaveText('Reply to ' + text)
}
async function twoChats(page) {
  const other = await page.context().newPage()
  await openChat(page)
  await openChat(other)
  return other
}

test('chats written in two tabs are both kept, newest first', async ({ page }) => {
  const other = await twoChats(page)
  await send(page, 'A lighthouse')
  await expect(chats(other)).toHaveText(['+ New chat', 'A lighthouse'])
  // An empty chat in the other tab stays open.
  await expect(messages(other)).toHaveCount(0)
  await send(other, 'A bakery')
  await send(page, 'At night')
  for (const tab of [page, other])
    await expect(chats(tab)).toHaveText(['+ New chat', 'A lighthouse', 'A bakery'])
  await page.reload()
  await expect(chats(page)).toHaveText(['+ New chat', 'A lighthouse', 'A bakery'])
  await expect(messages(page)).toHaveText(['A lighthouse', 'At night'])
})

test('one chat continued in two tabs keeps every message', async ({ page }) => {
  const other = await twoChats(page)
  await send(page, 'A lighthouse')
  await chats(other).last().click()
  await other.locator('#brief').fill('Unsent idea')
  await send(page, 'At night')
  await expect(messages(other)).toHaveText(['A lighthouse', 'At night'])
  await expect(other.locator('#brief')).toHaveValue('Unsent idea')
  await send(other, 'In the rain')
  await page.reload()
  await expect(messages(page)).toHaveText(['A lighthouse', 'At night', 'In the rain'])
})

test('a chat cleared in one tab does not come back from another', async ({ page }) => {
  const other = await twoChats(page)
  await send(page, 'A lighthouse')
  await chats(other).last().click()
  await page.locator('#resetDialog').click()
  await expect(chats(other)).toHaveCount(1)
  await expect(messages(other)).toHaveCount(0)
  await send(other, 'A bakery')
  await page.reload()
  await expect(chats(page)).toHaveText(['+ New chat', 'A bakery'])
})

test('image sessions made in two tabs are both kept', async ({ page }) => {
  const other = await page.context().newPage()
  const picker = (tab) => tab.getByLabel('Image session', { exact: true })
  for (const tab of [page, other]) {
    await tab.goto('/#image')
    await expect(picker(tab)).toHaveValue('default')
    await expect(tab.locator('#imageSessions')).not.toHaveAttribute('inert')
  }
  for (const [tab, name] of [[page, 'Harbor'], [other, 'Forest']]) {
    tab.once('dialog', (dialog) => dialog.accept(name))
    await tab.locator('#newImageSession').click()
    await expect(picker(tab).locator('option:checked')).toHaveText(name)
    await expect(tab.locator('#imageSessions')).toHaveAttribute('aria-busy', 'false')
  }
  page.once('dialog', (dialog) => dialog.accept('Harbor at dusk'))
  await page.locator('#renameImageSession').click()
  await expect(page.locator('#imageSessions')).toHaveAttribute('aria-busy', 'false')
  await page.reload()
  await expect(picker(page).locator('option')).toHaveText(['Forest', 'Harbor at dusk', 'My images'])
})
