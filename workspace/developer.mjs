import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Hono } from 'hono'
import { HTTPException } from 'hono/http-exception'
import { id, issueKey, openApi, quote, submission, upload } from './api-schema.mjs'
import { checkImage, checkModel, discovery, execute, fail } from './api-models.mjs'
import { callbacks } from './api-callbacks.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const parse = (schema, input) => {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    const issue = parsed.error.issues[0]
    fail(422, 'Check ' + (issue.path.join('.') || 'the request') + '. ' + issue.message)
  }
  return parsed.data
}
const read = async (c, schema) => parse(schema, await c.req.json().catch(() => fail(400, 'Send JSON.')))
const keyInfo = ({ id, name, type, upload, run, paid, expires, revoked }) => ({
  id, name, type, upload: !!upload, run: !!run, paid: !!paid, expires, revoked: !!revoked,
})
const fileInfo = ({ id, name, mime, size }) => ({ id, name, mime, size })
const jobInfo = row => ({
  id: row.id, requestId: row.request_id, model: row.model, status: row.status,
  created: row.created, error: row.error, delivery: row.delivery,
  ...(row.result && JSON.parse(row.result)),
})

export function installDeveloper(app, db, auth) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY, workspace TEXT NOT NULL, owner TEXT NOT NULL, digest TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL, type TEXT NOT NULL, upload INTEGER, run INTEGER, paid INTEGER,
      expires INTEGER, revoked INTEGER DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS api_assets (
      id TEXT PRIMARY KEY, key_id TEXT NOT NULL REFERENCES api_keys(id),
      name TEXT NOT NULL, mime TEXT NOT NULL, size INTEGER NOT NULL, bytes BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS api_files ON api_assets(key_id);
    CREATE TABLE IF NOT EXISTS api_jobs (
      id TEXT PRIMARY KEY, key_id TEXT NOT NULL REFERENCES api_keys(id), request_id TEXT NOT NULL,
      digest TEXT NOT NULL, status TEXT NOT NULL, model TEXT NOT NULL, created INTEGER NOT NULL,
      result TEXT, error TEXT, callback TEXT, delivery TEXT, receipt TEXT, estimate REAL,
      UNIQUE (key_id, request_id)
    );
  `)
  // A removed member's credentials must stay revoked after a later invitation.
  // A subsequent promotion must not reactivate old service or paid keys either.
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='members'").get()) {
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS api_member_deleted AFTER DELETE ON members
      BEGIN
        UPDATE api_keys SET revoked=1 WHERE owner=OLD.userId AND workspace=OLD.workspace;
      END;
      CREATE TRIGGER IF NOT EXISTS api_member_demoted AFTER UPDATE OF role ON members
      WHEN NEW.role='member'
      BEGIN
        UPDATE api_keys SET revoked=1 WHERE owner=NEW.userId AND workspace=NEW.workspace AND (type='service' OR paid=1);
      END;
    `)
  }
  const byId = db.prepare('SELECT * FROM api_keys WHERE id=?')
  const byHash = db.prepare('SELECT * FROM api_keys WHERE digest=?')
  const jobById = db.prepare('SELECT * FROM api_jobs WHERE key_id=? AND id=?')
  const jobByRequest = db.prepare('SELECT * FROM api_jobs WHERE key_id=? AND request_id=?')
  const fileById = db.prepare('SELECT * FROM api_assets WHERE key_id=? AND id=?')
  const active = new Map()
  function verify(keyId, workspace) {
    const key = byId.get(keyId)
    if (!key || key.revoked || key.expires <= Date.now()) fail(401, 'Use an active API key.')
    if (workspace !== undefined && workspace !== key.workspace) fail(403, 'Choose the workspace that issued this key.')
    const me = auth.member(key.owner, key.workspace)
    if ((key.type === 'service' || key.paid) && me.role === 'member')
      fail(403, 'An administrator must own a service or paid key.')
    return { ...me, keyId, upload: !!key.upload, run: !!key.run, paid: !!key.paid }
  }
  const hooks = callbacks(db, verify)
  // Never replay a possibly accepted operation on restart. Keep the receipt
  // and hold an ambiguous provider charge until the owner reconciles it.
  for (const job of db.prepare("SELECT * FROM api_jobs WHERE status IN ('running','queued')").all()) {
    if (job.receipt) auth.billing.settle(job.receipt, job.model.startsWith('fal-ai/') ? 'uncertain' : 'failed')
    db.prepare("UPDATE api_jobs SET status='failed', error=?, delivery=? WHERE id=?")
      .run('The workspace restarted. Check the provider history before resubmitting.', job.callback ? 'failed' : null, job.id)
  }
  const studio = new Hono()
  studio.get('/keys', c => {
    const me = auth.session(c)
    const keys = db.prepare('SELECT * FROM api_keys WHERE workspace=? AND owner=? ORDER BY rowid DESC')
      .all(me.workspace, me.userId).map(keyInfo)
    return c.json({
      keys, callbacks: hooks.names(me),
      local: process.env.OPENKREA_LOCAL_WORKSPACE === me.workspace,
      paid: !!process.env.FAL_KEY && process.env.OPENKREA_FAL_WORKSPACE === me.workspace,
    })
  })
  studio.post('/keys', async c => {
    const data = await read(c, issueKey)
    const me = auth.session(c)
    if ((data.type === 'service' || data.paid) && me.role === 'member')
      fail(403, 'Only administrators can issue service or paid keys.')
    if (data.paid) checkModel({ ...me, paid: true }, 'fal-ai/flux/schnell')
    const count = db.prepare('SELECT COUNT(*) AS n FROM api_keys WHERE workspace=? AND owner=? AND revoked=0 AND expires>?')
      .get(me.workspace, me.userId, Date.now()).n
    if (count >= 20) fail(409, 'Revoke an existing key before creating another.')
    const token = 'ok_' + randomBytes(32).toString('base64url')
    const keyId = randomUUID()
    db.prepare(`INSERT INTO api_keys(id,workspace,owner,digest,name,type,upload,run,paid,expires)
      VALUES(?,?,?,?,?,?,?,?,?,?)`).run(keyId, me.workspace, me.userId, digest(token), data.name, data.type,
      +data.upload, +data.run, +data.paid, Date.now() + data.days * 86400000)
    c.header('Cache-Control', 'no-store')
    return c.json({ token, ...keyInfo(byId.get(keyId)) })
  })
  studio.post('/keys/revoke', async c => {
    const keyId = parse(id, (await c.req.json().catch(() => null))?.id)
    const me = auth.session(c)
    const change = db.prepare('UPDATE api_keys SET revoked=1 WHERE workspace=? AND owner=? AND id=?')
      .run(me.workspace, me.userId, keyId)
    if (!change.changes) fail(404, 'Key unavailable.')
    for (const item of active.values()) if (item.keyId === keyId) item.controller.abort()
    return c.json({ revoked: true })
  })
  studio.get('/schema', c => { auth.session(c); return c.json(openApi()) })
  const v1 = new Hono()
  v1.use('*', async (c, next) => {
    const token = c.req.header('Authorization')?.match(/^Bearer (ok_[A-Za-z0-9_-]{43})$/)?.[1]
    if (!token) fail(401, 'Supply a bearer key.')
    const key = byHash.get(digest(token))
    if (!key) fail(401, 'Use an active API key.')
    c.set('client', verify(key.id, c.req.header('X-OpenKrea-Workspace') || ''))
    c.header('Cache-Control', 'no-store')
    await next()
  })
  const actor = c => verify(c.get('client').keyId)
  v1.get('/openapi.json', c => c.json(openApi()))
  v1.get('/workspace', c => {
    const me = actor(c)
    return c.json({ workspace: me.workspace, key: keyInfo(byId.get(me.keyId)), callbacks: hooks.names(me) })
  })
  v1.get('/models', async c => {
    const models = await discovery(auth, actor(c))
    actor(c)
    return c.json({ models })
  })
  v1.get('/styles', c => {
    const styles = auth.styles(actor(c)).map(({ id, name, code, trigger, version }) => ({ id, name, code, trigger, version }))
    return c.json({ styles })
  })
  v1.get('/apps', c => c.json({ apps: auth.apps.list(actor(c)) }))
  v1.get('/apps/:id', c => c.json(auth.apps.appInfo(actor(c), c.req.param('id'))))
  v1.get('/report', c => {
    const me = actor(c)
    const groups = db.prepare(`SELECT model,status,count(*) AS jobs,coalesce(sum(estimate),0) AS estimatedUSD
      FROM api_jobs WHERE key_id=? GROUP BY model,status`).all(me.keyId)
    const files = db.prepare('SELECT count(*) AS files,coalesce(sum(size),0) AS bytes FROM api_assets WHERE key_id=?').get(me.keyId)
    return c.json({ groups, ...files })
  })
  async function estimate(me, model) {
    checkModel(me, model)
    if (model.startsWith('fal-ai/')) await auth.billing.price(me, model)
    return auth.billing.quote(verify(me.keyId), model, 1)
  }
  v1.post('/quote', async c => {
    const { model } = await read(c, quote)
    return c.json(await estimate(actor(c), model))
  })
  function asset(keyId, id) {
    return fileById.get(keyId, id) || fail(404, 'Private asset unavailable.')
  }
  function store(keyId, { name, mime, base64 }) {
    const bytes = Buffer.from(base64, 'base64')
    checkImage(bytes, mime)
    const current = db.prepare('SELECT coalesce(sum(size),0) AS used FROM api_assets WHERE key_id=?').get(keyId)
    if (current.used + bytes.length > 100 * 1024 ** 2) fail(413, 'Remove some files to stay within 100 MiB per key.')
    const fileId = randomUUID()
    db.prepare('INSERT INTO api_assets VALUES (?,?,?,?,?,?)').run(fileId, keyId, name, mime, bytes.length, bytes)
    return { id: fileId, name, mime, size: bytes.length }
  }
  v1.get('/assets', c => c.json({ assets: db.prepare('SELECT id,name,mime,size FROM api_assets WHERE key_id=? ORDER BY rowid DESC')
    .all(actor(c).keyId) }))
  v1.get('/assets/:id', c => {
    const file = asset(actor(c).keyId, c.req.param('id'))
    return c.json({ ...fileInfo(file), base64: Buffer.from(file.bytes).toString('base64') })
  })
  v1.post('/assets', async c => {
    const file = await read(c, upload)
    const me = actor(c)
    if (!me.upload) fail(403, 'This key cannot upload files.')
    return c.json(store(me.keyId, file))
  })
  v1.post('/assets/:id/remove', c => {
    const me = actor(c)
    if (!me.upload && !me.run) fail(403, 'This key cannot remove files.')
    const deleted = db.prepare('DELETE FROM api_assets WHERE key_id=? AND id=?').run(me.keyId, c.req.param('id'))
    if (!deleted.changes) fail(404, 'Private asset unavailable.')
    return c.json({ removed: true })
  })
  const lookup = c => jobById.get(actor(c).keyId, c.req.param('id')) || fail(404, 'Job unavailable.')
  v1.get('/jobs', c => c.json({ jobs: db.prepare('SELECT * FROM api_jobs WHERE key_id=? ORDER BY rowid DESC LIMIT 100')
    .all(actor(c).keyId).map(jobInfo) }))
  v1.get('/jobs/:id', c => c.json(jobInfo(lookup(c))))
  v1.post('/jobs/:id/redeliver', async c => {
    const job = lookup(c)
    if (!job.callback) fail(422, 'This job has no callback.')
    await hooks.deliver(job, true)
    return c.json(jobInfo(lookup(c)))
  })
  v1.post('/jobs/:id/cancel', c => {
    const job = lookup(c)
    const item = active.get(job.id)
    if (!item) fail(409, 'This job has finished.')
    item.controller.abort()
    db.prepare("UPDATE api_jobs SET status='cancelled' WHERE id=?").run(job.id)
    return c.json(jobInfo(lookup(c)))
  })
  function outputs(jobId, keyId, result) {
    const saveImage = value => {
      const image = /^data:(image\/(png|jpeg|webp));base64,/.exec(value)
      if (!image) fail(422, 'The model did not return a supported image.')
      return store(keyId, { name: jobId + '.' + image[2], mime: image[1], base64: value.slice(image[0].length) }).id
    }
    if (result.image) return { assetId: saveImage(result.image) }
    if (result.outputs) return { outputs: result.outputs.map(item => {
      const { key, label, kind, value } = item
      return kind === 'image' ? { key, label, kind, assetId: saveImage(value) } : { key, label, kind, value }
    }) }
    return { text: result.text }
  }
  async function start(jobId, keyId, job, signal) {
    const paid = job.model.startsWith('fal-ai/')
    const recheck = () => {
      signal.throwIfAborted()
      const member = verify(keyId)
      checkModel(member, job.model)
      return member
    }
    let status = 'failed', result = null, error = null, receipt, complete = false
    try {
      const rate = await estimate(recheck(), job.model)
      const me = recheck()
      if (paid && rate.totalUSD !== job.approvedUSD) fail(409, 'The price changed. Review a new quote.')
      if (job.input.assetId) asset(keyId, job.input.assetId)
      if (job.input.styleId && !auth.styles(me).some(s => s.id === job.input.styleId))
        fail(404, 'Style unavailable.')
      // Published forms enforce their own budget and access within apps.run.
      if (job.model !== 'workspace-app') receipt = auth.billing.reserve(me, job.model, 1)
      db.prepare("UPDATE api_jobs SET status='running',receipt=?,estimate=? WHERE id=?")
        .run(receipt || null, rate.totalUSD, jobId)
      const output = await execute({ job, auth, me, asset: id => asset(keyId, id), signal, verify: recheck })
      complete = true
      recheck()
      db.exec('SAVEPOINT api_outputs')
      try {
        result = JSON.stringify(outputs(jobId, keyId, output))
        db.exec('RELEASE api_outputs')
      } catch (e) {
        db.exec('ROLLBACK TO api_outputs; RELEASE api_outputs')
        throw e
      }
      status = 'completed'
    } catch (e) {
      if (signal.aborted) status = 'cancelled'
      else error = e instanceof HTTPException ? e.message : paid
        ? 'Check the provider history and account before submitting another request.'
        : 'Check your input and local service, then try a new request.'
    } finally {
      if (receipt) auth.billing.settle(receipt, paid ? complete ? 'completed' : 'uncertain' : status)
      active.delete(jobId)
      db.prepare('UPDATE api_jobs SET status=?,result=?,error=?,delivery=? WHERE id=?')
        .run(status, result, error, job.callback ? 'pending' : null, jobId)
      if (job.callback) hooks.deliver(jobById.get(keyId, jobId)).catch(() =>
        db.prepare("UPDATE api_jobs SET delivery='failed' WHERE id=?").run(jobId))
    }
  }
  let chain = Promise.resolve()
  v1.post('/jobs', async c => {
    const job = await read(c, submission)
    const me = actor(c)
    if (!me.run) fail(403, 'This key cannot run jobs.')
    checkModel(me, job.model)
    const fingerprint = digest(JSON.stringify(job))
    const previous = jobByRequest.get(me.keyId, job.requestId)
    if (previous) {
      if (previous.digest !== fingerprint) fail(409, 'Use a different request ID for a different job.')
      return c.json(jobInfo(previous))
    }
    if (job.callback && !hooks.names(me).includes(job.callback)) fail(422, 'Choose an approved callback.')
    if (job.input.assetId) asset(me.keyId, job.input.assetId)
    if (active.size >= 8) fail(429, 'Wait for an earlier job to finish.')
    const jobId = randomUUID()
    const controller = new AbortController()
    db.prepare(`INSERT INTO api_jobs (id,key_id,request_id,digest,status,model,created,callback)
      VALUES(?,?,?,?,?,?,?,?)`).run(jobId, me.keyId, job.requestId, fingerprint, 'queued', job.model, Date.now(), job.callback || null)
    active.set(jobId, { keyId: me.keyId, controller })
    // Keep GPU work serial. Aborting after submission discards the output;
    // the next job waits until the local adapter finishes.
    chain = chain.then(() => start(jobId, me.keyId, job, controller.signal)).catch(() => {
      active.delete(jobId)
      db.prepare("UPDATE api_jobs SET status='failed',error=? WHERE id=?")
        .run('Check the job and billing history before retrying.', jobId)
    })
    return c.json(jobInfo(jobById.get(me.keyId, jobId)), 202)
  })
  studio.route('/v1', v1)
  app.route('/developer', studio)
}
