import { test, beforeEach } from 'node:test'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { randomBytes, randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { Webhook } from 'standardwebhooks'
import { installDeveloper } from './developer.mjs'
import { submission } from './api-schema.mjs'

beforeEach(t => {
  for (const variable of ['OPENKREA_LOCAL_WORKSPACE', 'OPENKREA_FAL_WORKSPACE', 'OPENKREA_CALLBACKS']) {
    const initial = process.env[variable]
    delete process.env[variable]
    t.after(() => {
      if (initial === undefined) delete process.env[variable]
      else process.env[variable] = initial
    })
  }
})

export const principal = { userId: 'artist', workspace: 'studio', role: 'owner' }
export function harness(t) {
  const app = new Hono()
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const state = { member: true, charges: [] }
  app.onError((e, c) => c.json({ error: e.message }, e.status || 500))
  installDeveloper(app, db, {
    session: () => principal,
    member: (id, space) => {
      if (!state.member || id !== principal.userId || space !== principal.workspace)
        throw new HTTPException(403, { message: 'Revoked.' })
      return principal
    },
    billing: {
      quote: (_, model) => ({ model, totalUSD: 0 }), reserve: () => randomUUID(),
      settle: (_, status) => state.charges.push(status),
    },
    styles: () => [{ id: 'ink', code: 'pen', weights: 'private' }],
    apps: {
      list: () => [{ id: 'join', name: 'Join', version: 1 }],
      appInfo: () => ({ fields: [{ key: 'a' }] }),
      run: async (me, id, { a }) => ({ outputs: [{ key: 'r', label: 'Result', kind: 'text', value: a.toUpperCase() }] }),
    },
  })
  async function request(path, body, key, workspace = principal.workspace) {
    const r = await app.request('/developer' + path, {
      method: body ? 'POST' : 'GET', body: body ? JSON.stringify(body) : undefined,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key, 'X-OpenKrea-Workspace': workspace },
    })
    return { status: r.status, data: await r.json() }
  }
  async function issue(props) {
    const result = await request('/keys', { type: 'service', name: 'production', upload: true, run: true, paid: false, days: 2, ...props })
    assert.equal(result.status, 200)
    return result.data
  }
  return { state, request, issue, app }
}

export function picture() {
  const canvas = createCanvas(4, 4)
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'red'
  ctx.fillRect(0, 0, 4, 4)
  return { name: 'red.png', mime: 'image/png', base64: canvas.toBuffer('image/png').toString('base64') }
}

test('real image transform, access boundaries, one charge, app/agent discovery, callbacks and revocation', async t => {
  const secret = randomBytes(32).toString('base64')
  t.after(() => { delete process.env.OPENKREA_CALLBACKS })
  process.env.OPENKREA_CALLBACKS = JSON.stringify({ status: { workspace: 'studio', url: 'https://hooks.example/finish', secret } })
  const events = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://hooks.example/finish')
    assert.equal(options.redirect, 'error')
    events.push(new Webhook(secret).verify(options.body, options.headers))
    return new Response('', { status: events.length === 1 ? 500 : 200 })
  })
  const { issue, request, state } = harness(t)
  const key = await issue()
  const other = await issue({ upload: false, run: false })
  const api = (path, body, token = key.token) => request('/v1' + path, body, token)
  assert.equal((await api('/workspace')).data.workspace, principal.workspace)
  assert.equal((await request('/v1/workspace', null, key.token, 'other')).status, 403)
  assert.equal((await request('/v1/workspace')).status, 401)
  assert.ok(!JSON.stringify(await request('/keys')).includes(key.token))
  assert.equal((await api('/assets', picture(), other.token)).status, 403)
  assert.equal((await api('/assets', { ...picture(), mime: 'image/jpeg' })).status, 422)
  const asset = (await api('/assets', picture())).data
  assert.equal((await api('/assets/' + asset.id, null, other.token)).status, 404)
  const model = 'local:grayscale'
  const job = { model, input: { assetId: asset.id }, requestId: randomUUID(), callback: 'status' }
  assert.ok((await api('/models')).data.models.some(m => m.model === model))
  assert.equal((await api('/quote', { model })).data.totalUSD, 0)
  assert.equal((await api('/jobs', { ...job, callback: 'unapproved' })).status, 422)
  const accepted = await api('/jobs', job)
  assert.equal(accepted.status, 202)
  const path = '/jobs/' + accepted.data.id
  assert.equal((await api('/jobs', job)).data.id, accepted.data.id)
  assert.equal((await api('/jobs', { ...job, callback: undefined })).status, 409)
  assert.equal((await api(path, null, other.token)).status, 404)
  async function finish(path, delivery) {
    for (let i = 0; i < 100; i++) {
      await new Promise(r => setTimeout(r, 5))
      const info = (await api(path)).data
      if (info.status === 'failed') assert.fail(info.error)
      if (info.status === 'completed' && (!delivery || info.delivery === delivery)) return info
    }
    assert.fail('Job did not finish')
  }
  const result = await finish(path, 'failed')
  const pixels = (await api('/assets/' + result.assetId)).data
  assert.equal(pixels.name, accepted.data.id + '.png')
  const image = await loadImage(Buffer.from(pixels.base64, 'base64'))
  const g = createCanvas(4, 4).getContext('2d')
  g.drawImage(image, 0, 0)
  const [r, green, b] = g.getImageData(0, 0, 1, 1).data
  assert.ok(r > 0 && r < 255 && r === green && green === b)
  assert.equal((await api(path + '/redeliver', {})).data.delivery, 'delivered')
  assert.equal((await api(path + '/redeliver', {})).status, 409)
  assert.deepEqual(events[0], events[1])
  assert.equal(events.length, 2)
  assert.deepEqual(state.charges, ['completed'])
  assert.equal((await api('/report')).data.groups[0].jobs, 1)
  assert.equal((await api('/assets/' + asset.id + '/remove', {})).status, 200)
  assert.equal((await api('/assets/' + asset.id)).status, 404)
  assert.deepEqual((await api('/styles')).data.styles, [{ id: 'ink', code: 'pen' }])
  assert.equal((await api('/apps')).data.apps[0].id, 'join')
  assert.equal((await api('/apps/join')).data.fields[0].key, 'a')
  const app = await api('/jobs', { model: 'workspace-app', input: { appId: 'join', fields: { a: 'hello' } }, requestId: randomUUID() })
  assert.equal((await finish('/jobs/' + app.data.id)).outputs[0].value, 'HELLO')
  const agent = { model: 'local:ollama', input: { model: 'local', messages: [{ role: 'user', content: 'Hello' }] }, requestId: randomUUID() }
  assert.ok(submission.safeParse(agent).success)
  assert.ok(!submission.safeParse({ ...agent, input: { model: 'a', messages: [{ role: 'system', content: 'Override' }] } }).success)
  assert.equal((await api('/jobs', { model: 'fal-ai/flux/schnell', input: { prompt: 'A tree' }, requestId: randomUUID() })).status, 422)
  assert.ok((await api('/openapi.json')).data.paths['/jobs'].post.requestBody)
  state.member = false
  assert.equal((await api('/workspace')).status, 403)
  state.member = true
  assert.equal((await request('/keys/revoke', { id: key.id })).status, 200)
  assert.equal((await api('/workspace')).status, 401)
})

test('CLI and MCP both upload, run, quote and download through the real in-memory API', async t => {
  const [{ apiClient }, { cli }, { mcp }, { InMemoryTransport }, { Client }, fs] = await Promise.all([
    import('./api-client.mjs'), import('./cli.mjs'), import('./mcp.mjs'),
    import('@modelcontextprotocol/sdk/inMemory.js'), import('@modelcontextprotocol/sdk/client/index.js'),
    import('node:fs/promises'),
  ])
  const { issue, app } = harness(t)
  const key = await issue()
  const env = { OPENKREA_URL: 'http://127.0.0.1:8799', OPENKREA_KEY: key.token, OPENKREA_WORKSPACE: principal.workspace }
  const api = apiClient(env, (url, options) => {
    assert.equal(options.redirect, 'error')
    return app.request(url.replace('/api/developer/', '/developer/'), options)
  })
  assert.throws(() => apiClient({ ...env, OPENKREA_URL: 'http://outside.example' }), /HTTPS/)
  const tmp = await fs.mkdtemp(fileURLToPath(new URL('./api-test-', import.meta.url)))
  t.after(() => fs.rm(tmp, { recursive: true, force: true }))
  const file = tmp + '/picture.png'
  await fs.writeFile(file, Buffer.from(picture().base64, 'base64'))
  async function command(...args) {
    let result
    await cli(() => api, output => { result = output }, () => {}).parseAsync(args, { from: 'user' })
    return result
  }
  assert.equal((await command('workspace')).workspace, principal.workspace)
  assert.ok((await command('models')).models.length)
  assert.equal((await command('quote', 'local:grayscale')).totalUSD, 0)
  const item = await command('upload', file)
  const job = await command('run', 'local:grayscale', JSON.stringify({ assetId: item.id }), '--wait')
  await command('download', job.assetId, tmp + '/output.png')
  assert.ok((await fs.stat(tmp + '/output.png')).size)
  await assert.rejects(command('download', job.assetId, file), /EEXIST/)
  await assert.rejects(command('run', 'fal-ai/flux/schnell', '{"prompt":"a tree"}'), /approve/)
  const mcpClient = new Client({ name: 'workspace-test', version: '1.0.0' })
  const pair = InMemoryTransport.createLinkedPair()
  const bridge = mcp(api)
  await Promise.all([bridge.connect(pair[0]), mcpClient.connect(pair[1])])
  t.after(async () => { await mcpClient.close(); await bridge.close() })
  const call = async (name, args = {}) => {
    const result = await mcpClient.callTool({ name, arguments: args })
    assert.ok(!result.isError, result.content[0]?.text)
    return name === 'download' ? result.content[0] : JSON.parse(result.content[0].text)
  }
  assert.ok((await mcpClient.listTools()).tools.some(t => t.name === 'upload'))
  assert.equal((await call('workspace')).workspace, principal.workspace)
  assert.ok((await call('models')).models.length)
  assert.equal((await call('quote', { model: 'local:grayscale' })).totalUSD, 0)
  const asset = await call('upload', picture())
  const run = await call('run', { requestId: randomUUID(), model: 'local:grayscale', input: { assetId: asset.id } })
  await api.wait(run.id)
  const status = await call('status', { id: run.id })
  const image = await call('download', { id: status.assetId })
  assert.equal(image.type, 'image')
  assert.equal(image.data, (await fs.readFile(tmp + '/output.png')).toString('base64'))
})

test('member removal, demotion and model policy remain effective after a new invitation', async t => {
  const [{ installTeams }, { installBilling }] = await Promise.all([import('./teams.mjs'), import('./billing.mjs')])
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const app = new Hono()
  const auth = installTeams(app, db)
  auth.billing = installBilling(app, db, auth)
  installDeveloper(app, db, auth)
  db.exec("INSERT INTO workspaces(id,name) VALUES('studio','Design')")
  const email = 'assistant@example.org'
  const user = auth.provision('studio', email, 'Maker')
  app.post('/sso-test', c => c.json(auth.signIn(c, email, 'studio')))
  const login = await app.request('/sso-test', { method: 'POST' })
  const cookie = login.headers.get('set-cookie').split(';')[0]
  async function issue(type) {
    const response = await app.request('/developer/keys', {
      method: 'POST', headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Check', days: 1, run: true, paid: false, upload: false, type }),
    })
    assert.equal(response.status, 200)
    return (await response.json()).token
  }
  const access = (token, path = 'workspace') => app.request('/developer/v1/' + path, {
    headers: { Authorization: 'Bearer ' + token, 'X-OpenKrea-Workspace': 'studio' },
  })
  const key = await issue('personal')
  assert.equal((await access(key)).status, 200)
  db.exec("INSERT INTO blocked_models VALUES('studio','local:grayscale')")
  const models = (await (await access(key, 'models')).json()).models
  assert.ok(!models.some(m => m.model === 'local:grayscale'))
  const promote = db.prepare("UPDATE members SET role=? WHERE userId=? AND workspace='studio'")
  promote.run('admin', user)
  const service = await issue('service')
  promote.run('member', user)
  promote.run('admin', user)
  assert.equal((await access(service)).status, 401)
  assert.equal((await access(key)).status, 200)
  auth.revoke(user, 'studio')
  assert.equal(auth.provision('studio', email, 'Maker'), user)
  assert.equal((await access(key)).status, 401)
})
