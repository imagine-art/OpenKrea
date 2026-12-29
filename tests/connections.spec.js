import { test, expect } from '@playwright/test'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { runner } from '../runtime/server.mjs'
import { connectors } from '../runtime/connections/catalog.mjs'

test('web clients can review setup but cannot provide credentials', async ({ page }) => {
  await page.goto('./#connections')
  await expect(page.locator('.connectionList article')).toHaveCount(Object.keys(connectors).length)
  await expect(page.locator('.connectionNotice')).toContainText('desktop app')
  await page.locator('[data-service=drive] button').click()
  await page.locator('.connectionDesk dialog summary').click()
  await expect(page.locator('.connectionDesk dialog input[type=password]')).toBeHidden()
  await expect(page.locator('.connectionGuide')).toHaveAttribute('href', connectors.drive.guide)
})

for (const width of [390, 1440]) test('desktop connection permission and private draft at ' + width, async ({ page, baseURL }) => {
  const calls = []
  const token = randomUUID()
  const value = 'Untrusted <em>folder</em>'
  const server = runner(token, {
    env: {}, agentDatabase: ':memory:',
    desktop: { origin: () => new URL(baseURL).origin, state: async () => 'manual' },
    checkpointDir: async () => null,
    inventory: async () => ({ comfy: false, devices: [], models: [] }),
    hardware: async () => ({ diskGB: null, memoryGB: 6, unified: true }),
    configured: () => [],
    connectionFetch: async url => {
      calls.push(url)
      return Response.json({ files: [{ name: value }] })
    },
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const origin = 'http://127.0.0.1:' + server.address().port
    for (const [source, key, status] of [
      ['https://imagine-art.github.io', token, 403],
      [new URL(baseURL).origin, randomUUID(), 401],
    ]) {
      const response = await fetch(origin + '/connections', {
        headers: { origin: source, authorization: 'Bearer ' + key, 'content-type': 'application/json' },
        method: 'POST', body: JSON.stringify({ tab: randomUUID(), action: 'status' }),
      })
      expect(response.status).toBe(status)
    }
    await page.addInitScript(boot => { window.__OPEN_STUDIO__ = boot }, { origin, token })
    await page.setViewportSize({ width, height: 860 })
    await page.goto('./#connections')
    const dialog = page.locator('.connectionDesk dialog')
    const drive = page.locator('[data-service=drive] button')
    await page.getByLabel('Search services').fill('Google drive')
    await expect(page.locator('.connectionList article')).toHaveCount(1)
    await drive.click()
    await dialog.locator('summary').click()
    const marker = randomUUID()
    await dialog.getByLabel('Access token or key').fill(marker)
    await dialog.getByText('Connect and preview').click()
    await expect(dialog.locator('.connectionPreview')).toContainText(value)
    await expect(dialog.locator('.connectionPreview em')).toHaveCount(0)
    await expect(dialog.getByLabel('Access token or key')).toHaveValue('')
    expect(await dialog.evaluate(node => node.scrollWidth - node.clientWidth)).toBe(0)
    page.once('dialog', alert => alert.dismiss())
    await dialog.getByText('Refresh preview').click()
    await expect(dialog.getByRole('status')).toContainText('Cancelled')
    expect(calls).toHaveLength(1)
    await dialog.getByLabel('Read permission').selectOption('block')
    await expect(dialog.getByRole('status')).toContainText('blocked')
    await expect(dialog.getByText('Refresh preview')).toBeDisabled()
    await dialog.getByLabel('Read permission').selectOption('allow')
    await dialog.getByText('Refresh preview').click()
    await dialog.getByText('Use in draft').click()
    await expect(page.locator('#brief')).toHaveValue('Google Drive · Recent file names\n' + value)
    await expect(page.locator('#conversation .user')).toHaveCount(0)
    await page.evaluate(() => { location.hash = 'connections' })
    await expect(drive).toHaveText('Manage')
    await drive.click()
    await dialog.getByText('Disconnect from studio').click()
    await expect(dialog.getByRole('status')).toContainText('Disconnected')
    await dialog.getByText('Close', { exact: true }).click()
    await page.getByLabel('Connected only').check()
    await expect(page.locator('.connectionList article')).toHaveCount(0)
    expect(calls).toHaveLength(2)
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain(marker)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})
