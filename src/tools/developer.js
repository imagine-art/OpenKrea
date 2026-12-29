import './developer.css'

function el(tag, text, className) {
  const node = document.createElement(tag)
  if (text !== undefined) node.textContent = text
  if (className) node.className = className
  return node
}

export async function developer({ root, api, me, signal, go }) {
  const panel = el('div', undefined, 'developerDesk')
  root.append(panel)
  panel.append(el('p', 'Connect another tool to your workspace to upload pictures, run jobs and download results.'))
  if (!me) {
    const signin = el('button', 'Sign in to a workspace', 'primary')
    signin.onclick = () => go('workspace?tab=teams')
    panel.append(signin)
    return
  }
  const config = await api('/developer/keys')
  if (signal.aborted) return
  const message = el('p')
  message.setAttribute('role', 'status')
  const secret = el('section')
  secret.hidden = true
  const form = el('form')
  const keys = el('section')
  const elevated = ['admin', 'owner'].includes(me.role)
  const active = key => key.expires > Date.now() && !key.revoked
  const submit = el('button', 'Create key', 'primary')
  const task = fn => async e => {
    e.preventDefault()
    if (panel.inert || signal.aborted) return
    panel.inert = true
    message.textContent = ''
    try { await fn() }
    catch (error) {
      message.textContent = error.message
      message.scrollIntoView({ block: 'nearest' })
    } finally { panel.inert = false }
  }
  const button = (name, fn) => {
    const action = el('button', name)
    action.type = 'button'
    action.onclick = task(fn)
    return action
  }
  const field = (name, control) => {
    const label = el('label', name)
    label.append(control)
    form.append(label)
    return control
  }
  const checkbox = (name, checked) => {
    const input = Object.assign(el('input'), { type: 'checkbox', checked })
    const label = el('label', name, 'developerCheck')
    label.prepend(input)
    form.append(label)
    return input
  }
  function renderKeys() {
    keys.replaceChildren(el('h3', 'Your keys'))
    if (!config.keys.length) keys.append(el('p', 'Create a key above to connect your first tool.'))
    for (const key of config.keys) {
      const row = el('div', undefined, 'developerKey')
      const permissions = ['Read', key.upload && 'Upload', key.run && 'Run', key.paid && 'Paid'].filter(Boolean)
      const info = el('div')
      info.append(el('b', key.name), el('small', key.type + ' · ' + permissions.join(' / ')))
      row.append(info, el('small', key.revoked ? 'Revoked' : !active(key) ? 'Expired'
        : 'Expires ' + new Date(key.expires).toLocaleDateString()))
      if (active(key)) row.append(button('Revoke', async () => {
        if (!confirm('Revoke “' + key.name + '”? Connected tools will immediately lose access to this key’s private files and jobs.')) return
        await api('/developer/keys/revoke', { id: key.id })
        key.revoked = true
        if (secret.dataset.key === key.id) hide()
        renderKeys()
        message.textContent = 'Key revoked.'
      }))
      keys.append(row)
    }
  }
  function hide() {
    secret.hidden = true
    secret.replaceChildren()
    delete secret.dataset.key
    submit.disabled = false
  }
  signal.addEventListener('abort', hide, { once: true })
  form.append(el('h3', 'New API key'))
  const name = field('Name', Object.assign(el('input'), { placeholder: 'Studio exporter', required: true, maxLength: 64 }))
  const type = field('Access', el('select'))
  type.add(new Option('Personal', 'personal'))
  if (elevated) type.add(new Option('Service', 'service'))
  const days = field('Valid for', el('select'))
  for (const n of [7, 30, 90, 365]) days.add(new Option(n + ' days', String(n)))
  days.value = '30'
  const upload = checkbox('Upload pictures', true)
  const run = checkbox('Run jobs', true)
  const paid = config.paid && elevated ? checkbox('Allow paid fal requests within the spending limit', false) : null
  run.onchange = () => {
    if (paid) {
      if (!run.checked) paid.checked = false
      paid.disabled = !run.checked
    }
  }
  form.append(submit, el('small', 'Each key sees its own files and jobs, plus your accessible apps and style names. Service keys require an administrator.'))
  form.onsubmit = task(async () => {
    const { token, ...record } = await api('/developer/keys', {
      name: name.value.trim(), days: +days.value, type: type.value,
      upload: upload.checked, run: run.checked, paid: Boolean(paid?.checked),
    })
    if (signal.aborted) return
    config.keys.unshift(record)
    renderKeys()
    submit.disabled = true
    const value = Object.assign(el('input'), { readOnly: true, value: token })
    value.setAttribute('aria-label', 'New private API key')
    secret.replaceChildren(
      el('h3', 'Save this private key now'),
      el('p', 'Keep it in your password manager. It is shown only once.'),
      value,
      button('Copy key', async () => {
        await navigator.clipboard.writeText(value.value)
        message.textContent = 'Copied. Keep this key private.'
      }),
      button('I saved it', hide),
    )
    secret.dataset.key = record.id
    secret.hidden = false
    secret.scrollIntoView({ block: 'nearest' })
    name.value = ''
    if (paid) paid.checked = false
  })
  function instructions(title, ...parts) {
    const details = el('details')
    details.append(el('summary', title), ...parts.map(p => typeof p === 'string' ? el('p', p) : p))
    panel.append(details)
  }
  const example = code => el('pre', code)
  const server = location.origin
  panel.append(form, message, secret, keys)
  renderKeys()
  instructions('Quick start · Make a black and white picture',
    'Create a key with Upload and Run access. Save it as OPENKREA_KEY in your environment. From the project folder, use these commands with your own photo. The image stays on this workspace server.',
    example(`export OPENKREA_URL="${server}"
export OPENKREA_WORKSPACE="${me.workspace}"
cd workspace
node cli.mjs workspace
node cli.mjs models
node cli.mjs quote local:grayscale
node cli.mjs upload photo.png`),
    'Copy the returned ID into the next command. After the job finishes, use its assetId for the download.',
    example(`node cli.mjs run local:grayscale '{"assetId":"PASTE_ID"}' --wait
node cli.mjs download OUTPUT_ASSET_ID black-and-white.png`),
    'If your connection drops, check the job ID with the status command. Reuse the same request ID for an identical submission to avoid duplicating it.')
  instructions('Connect an MCP client',
    'Choose a local stdio server in your client. Use the absolute path to workspace/mcp.mjs. Set OPENKREA_KEY with the client’s private secret setting.',
    example(JSON.stringify({ command: 'node', args: ['/absolute/path/to/workspace/mcp.mjs'],
      env: { OPENKREA_URL: server, OPENKREA_WORKSPACE: me.workspace } }, null, 2)),
    'Check the workspace first, then list models, request a quote and upload your image. The MCP tools run local jobs and published forms. Use the CLI to approve paid requests yourself.')
  instructions('API reference',
    'Use the workspace ID and private key on each request. Send JSON with POST. Each key holds up to 100 MiB. Upload PNG, JPEG or WebP up to 8 MiB and 16 megapixels.',
    example(`curl "${server}/api/developer/v1/models" \\
  -H "Authorization: Bearer $OPENKREA_KEY" \\
  -H "X-OpenKrea-Workspace: ${me.workspace}"`),
    'POST /jobs accepts a unique requestId, a model and its input object. GET /jobs/{id} returns queued, running, completed, failed or cancelled. Use the returned assetId at GET /assets/{id} to read the file as base64. Cancellation discards work in progress. A submitted provider job may still finish and incur charges.',
    'Choose local:ollama for agent prompts, local:comfyui for image generation, workspace-app for a released form, or fal-ai/flux-lora with a styleId from /styles. GET /models lists available input schemas. Paid jobs require approved=true and approvedUSD matching a fresh POST /quote response.',
    button('Download OpenAPI schema', async () => {
      const schema = await api('/developer/schema')
      const url = URL.createObjectURL(new Blob([JSON.stringify(schema, null, 2)], { type: 'application/json' }))
      const link = Object.assign(el('a'), { href: url, download: 'openkrea-api.json' })
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    }))
  instructions('Advanced · Hosting and notifications',
    'Workspace ID',
    example(me.workspace),
    'Local models are ' + (config.local ? 'enabled.' : 'off. To enable, set OPENKREA_LOCAL_WORKSPACE to this ID on the workspace server and restart it with the local service installed.'),
    'Paid generation is ' + (config.paid ? 'enabled for authorized keys.' : 'off. Set OPENKREA_FAL_WORKSPACE to this ID and supply FAL_KEY on the server. Restart it and set the spending limit before creating a paid key.'),
    'Registered callback names · ' + (config.callbacks.join(', ') || 'None'),
    'To enable a signed completion notification, set OPENKREA_CALLBACKS on the workspace server and restart. Supply your own HTTPS receiver and a private base64 signing secret of at least 32 bytes.',
    example(JSON.stringify({ finished: { workspace: me.workspace, url: 'https://your-host.example/finished', secret: 'BASE64_SECRET' } }, null, 2)),
    'Include callback “finished” with a job. Verify the raw body using Standard Webhooks before acting on it. Deduplicate by webhook-id. Notifications contain job ID, workspace, status and event type. POST /jobs/{id}/redeliver with {} retries a failed delivery.')
}
