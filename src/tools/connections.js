import { connectors } from '../../runtime/connections/catalog.mjs'
import './connections.css'

const time = (until) => new Date(until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

export async function connections({ screen, signal, runner, openTool }) {
  screen.innerHTML = `<section class="connectionDesk">
    <a href="#agent">← Creative agent</a>
    <h1>Connections</h1>
    <p>Bring a small preview into a draft, for example the opening lines of a Google Doc.</p>
    <div class="connectionNotice"></div>
    <div class="row">
      <input type="search" aria-label="Search services" placeholder="Search services">
      <label><input type="checkbox"> Connected only</label>
    </div>
    <p role="status"></p><div class="connectionList"></div>
    <dialog aria-labelledby="connectionTitle"></dialog>
  </section>`
  const view = screen.querySelector('.connectionDesk')
  const list = view.querySelector('.connectionList')
  const note = view.querySelector('.connectionNotice')
  const status = view.querySelector('[role=status]')
  const [search, only] = view.querySelectorAll('input')
  const dialog = view.querySelector('dialog')
  let active = {}
  let session
  const call = (input, stop = signal) => runner.connection(input, stop)
  function close() {
    session?.abort()
    session = undefined
    dialog.replaceChildren()
    if (dialog.open) dialog.close()
  }
  signal.addEventListener('abort', close, { once: true })
  dialog.oncancel = close
  window.addEventListener('pagehide', close, { signal })
  window.addEventListener('pageshow', (event) => { if (event.persisted) refresh() }, { signal })
  window.addEventListener('connections-forgotten', () => {
    close()
    active = {}
    draw()
  }, { signal })

  function draw() {
    if (signal.aborted) return
    const local = runner.canConnect()
    if (local) {
      note.textContent = 'Read only. Access is kept in memory for this tab for up to 30 minutes. Your preview stays here unless you add a line to a draft.'
    } else {
      note.innerHTML = `<strong>Open the desktop app to connect an account.</strong>
        <p>Open the Start OpenKrea launcher and return to Connections. Only enter credentials in that private window.</p>
        <details><summary>Advanced · start from a built checkout</summary>
        <p>With the studio and its dependencies installed, run <code>npm run launch --prefix runtime</code> from your project folder.</p></details>`
    }
    only.disabled = !local
    if (!local) only.checked = false
    const query = search.value.trim().toLowerCase()
    list.replaceChildren()
    for (const [id, spec] of Object.entries(connectors)) {
      const grant = active[id]
      if (only.checked && !grant) continue
      if (!(spec.name + ' ' + spec.read).toLowerCase().includes(query)) continue
      const card = document.createElement('article')
      card.dataset.service = id
      card.innerHTML = '<div><h2></h2><p></p><small></small></div><button></button>'
      card.querySelector('h2').textContent = spec.name
      card.querySelector('p').textContent = spec.read
      card.querySelector('small').textContent = grant
        ? (grant.permission === 'block' ? 'Blocked' : 'Connected') + ' until ' + time(grant.until)
        : 'Requires your account'
      const button = card.querySelector('button')
      button.textContent = grant ? 'Manage' : local ? 'Connect' : 'Setup'
      button.onclick = () => manage(id, spec)
      list.append(card)
    }
    status.textContent = list.children.length
      ? Object.keys(active).length + ' connected in this tab'
      : 'No matching services. Try a different search or clear the filter.'
  }
  search.oninput = only.onchange = draw
  async function refresh() {
    try {
      if (runner.canConnect()) active = (await call({ action: 'status' })).active
      draw()
    } catch {
      if (!signal.aborted) {
        list.replaceChildren()
        status.textContent = 'Could not check your connections. Reopen the desktop app and try again.'
      }
    }
  }

  function manage(id, spec) {
    const controller = session = new AbortController()
    const stop = AbortSignal.any([signal, controller.signal])
    const request = (action, data) => call({ id, action, ...data }, stop)
    let revision = 0
    let grant = active[id]
    dialog.innerHTML = `<div class="row"><h2 id="connectionTitle"></h2><button data-close>Close</button></div>
      <p class="connectionRead"></p>
      <form autocomplete="off">
        <p>Connecting reads this preview once. Every later request starts with your permission.</p>
        <details><summary>Advanced · account setup</summary>
          <p class="connectionSteps"></p><a class="connectionGuide" target="_blank" rel="noopener noreferrer">Open setup guide ↗</a>
          <div class="connectionFields">
            <label hidden><span></span><input name="resource" autocomplete="off" spellcheck="false" maxlength="250"></label>
            <small></small>
            <label>Access token or key<input type="password" name="secret" required autocomplete="off" maxlength="16384" minlength="6" spellcheck="false"></label>
            <button class="primary">Connect and preview</button>
          </div>
        </details>
      </form>
      <section class="connectionControls">
        <small></small>
        <label>Read permission<select>
          <option value="ask">Ask each time</option>
          <option value="allow">Allow in this tab</option>
          <option value="block">Block</option>
        </select></label>
        <button class="primary" data-read>Refresh preview</button>
        <section class="connectionPreview"></section>
        <button data-disconnect>Disconnect from studio</button>
        <button data-revoke>Revoke at provider and disconnect</button>
      </section>
      <p role="status"></p>
      <a class="connectionManage" target="_blank" rel="noopener noreferrer">Manage access at provider ↗</a>
      <p>Disconnect clears local access. Drafts you already made are separate. For full revocation remove the token or app at the provider.</p>`
    const find = selector => dialog.querySelector(selector)
    const form = find('form')
    const controls = find('.connectionControls')
    const permission = find('select')
    const preview = find('.connectionPreview')
    const read = find('[data-read]')
    const message = find('[role=status]')
    const submit = find('form button')
    const revoke = find('[data-revoke]')
    const remove = find('[data-disconnect]')
    const { resource, secret } = form.elements
    find('#connectionTitle').textContent = spec.name
    find('.connectionRead').textContent = spec.read
    find('[data-close]').onclick = close
    find('.connectionSteps').textContent = spec.setup
    find('.connectionGuide').href = spec.guide
    find('.connectionManage').href = spec.manage || spec.guide
    find('.connectionFields').hidden = !runner.canConnect()
    if (spec.field) {
      resource.required = true
      resource.parentElement.hidden = false
      resource.previousElementSibling.textContent = spec.field
      if (spec.numeric) resource.inputMode = 'numeric'
      find('form small').textContent = spec.hint
    }
    revoke.hidden = !spec.revoke
    function paint() {
      form.hidden = !!grant
      controls.hidden = !grant
      if (grant) {
        permission.value = grant.permission
        read.disabled = grant.permission === 'block'
        find('.connectionControls small').textContent = 'Access ends at ' + time(grant.until) +
          (grant.resource ? ' · ' + spec.field + ' ' + grant.resource : '')
        active[id] = grant
      } else {
        preview.replaceChildren()
        delete active[id]
      }
      draw()
    }
    function showRows(rows) {
      preview.replaceChildren()
      const info = document.createElement('p')
      info.textContent = rows.length
        ? 'Choose one item to start an unsent Agent draft. This replaces the current draft.'
        : 'Connected. No items were returned for this account.'
      preview.append(info)
      for (const row of rows) {
        const item = document.createElement('div')
        const text = document.createElement('span')
        const draft = document.createElement('button')
        text.dir = 'auto'
        text.textContent = row
        draft.textContent = 'Use in draft'
        draft.onclick = () => {
          if (!grant || grant.permission === 'block' || grant.until <= Date.now()) return close()
          openTool('agent', { brief: spec.name + ' · ' + spec.read + '\n' + row })
        }
        item.append(text, draft)
        preview.append(item)
      }
    }
    async function perform(action, data) {
      const rev = ++revision
      const disconnect = action === 'disconnect'
      const current = () => !stop.aborted && revision === rev
      submit.disabled = read.disabled = permission.disabled = true
      remove.disabled = revoke.disabled = disconnect
      preview.replaceChildren()
      message.textContent = disconnect ? 'Disconnecting…' : action === 'permission' ? 'Updating access…' : 'Checking access…'
      try {
        let result = await request(action, data)
        if (!current()) return
        if (result.confirm) {
          if (!window.confirm('Read from ' + spec.name + ' once?\n' + spec.read)) {
            message.textContent = 'Cancelled. No preview requested.'
            return
          }
          result = await request('read', { approval: result.confirm })
          if (!current()) return
        }
        if (disconnect) {
          grant = undefined
          message.textContent = result.revoked ? 'Provider confirmed revocation. Disconnected.'
            : data.remote ? 'Disconnected here. Revoke access at the provider to finish.'
            : 'Disconnected from this tab.'
        } else if (action === 'permission') {
          grant.permission = result.permission
          message.textContent = result.permission === 'block' ? 'Reads blocked.' : 'Permission updated.'
        } else {
          const { rows, ...access } = result
          grant = access
          message.textContent = 'Connected to ' + spec.name + '.'
          showRows(rows)
        }
      } catch (error) {
        if (!current()) return
        try {
          const state = await request('status')
          if (!current()) return
          grant = state.active[id]
          message.textContent = error.message
        } catch {
          if (current()) message.textContent = 'Connection lost. Reopen the desktop app to check access.'
        }
      } finally {
        if (current()) {
          submit.disabled = permission.disabled = remove.disabled = revoke.disabled = false
          paint()
        }
      }
    }
    form.onsubmit = event => {
      event.preventDefault()
      const token = secret.value.trim()
      secret.value = ''
      perform('connect', { token, resource: resource.value.trim() })
    }
    permission.onchange = () => perform('permission', { permission: permission.value })
    read.onclick = () => perform('read')
    remove.onclick = () => perform('disconnect', { remote: false })
    revoke.onclick = () => {
      if (window.confirm('Revoke this grant at ' + spec.name + '? Other apps and services using the same authorization may lose access.'))
        perform('disconnect', { remote: true })
    }
    paint()
    dialog.showModal()
  }
  const timer = setInterval(() => {
    if (!Object.values(active).some(grant => grant.until <= Date.now())) return
    close()
    for (const [id, grant] of Object.entries(active)) if (grant.until <= Date.now()) delete active[id]
    draw()
    status.textContent = 'A connection expired. Connect again to read more.'
  }, 1000)
  signal.addEventListener('abort', () => clearInterval(timer), { once: true })
  await refresh()
}
