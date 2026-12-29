import './workspace.css'

const screens = import.meta.glob('./{teams,projects,publish,styles,billing,organization,developer}.js')
const titles = {
  teams: 'Team', projects: 'Shared projects', publish: 'Share apps', styles: 'Style library',
  billing: 'Usage and costs', organization: 'Organization', developer: 'Developer tools',
}

export async function workspace(context) {
  const { screen, signal } = context
  screen.innerHTML = `<main class="workspaceHub">
    <header><div><h1>Workspace</h1><p>Work together on workflows, share styles and control access to your apps.</p></div>
      <span></span></header>
    <div class="workspaceTabs" role="navigation" aria-label="Workspace"></div>
    <div class="workspacePane" aria-live="polite">Opening your workspace…</div>
  </main>`
  const panel = screen.firstElementChild
  const tabs = panel.querySelector('.workspaceTabs')
  const account = panel.querySelector('header span')
  const pane = panel.querySelector('.workspacePane')
  let current
  let me
  async function session(child) {
    const res = await fetch('/api/teams/me', { credentials: 'same-origin', redirect: 'error', signal: child })
    if (!res.headers.get('content-type')?.includes('application/json')) throw Error('Workspace server not found.')
    if (res.status === 401) return null
    if (!res.ok) throw Error('Could not connect to your workspace.')
    return res.json()
  }
  async function refresh() {
    if (signal.aborted) return
    current?.abort()
    current = new AbortController()
    const child = AbortSignal.any([signal, current.signal])
    const params = new URLSearchParams(location.hash.split('?')[1])
    const root = document.createElement('div')
    pane.replaceChildren(root)
    try {
      const user = await session(child)
      if (child.aborted) return
      if (!user || user.archived || user.workspace !== me?.workspace || user.userId !== me?.userId) {
        const project = JSON.parse(sessionStorage.getItem('openkrea-team-project') || 'null')
        if (!user || user.archived || project?.workspace !== user.workspace || project?.userId !== user.userId)
          sessionStorage.removeItem('openkrea-team-project')
      }
      me = user
    } catch {
      if (child.aborted) return
      tabs.replaceChildren()
      account.textContent = ''
      root.innerHTML = `<section class="workspaceSetup"><h2>Open a team workspace</h2>
        <p>This copy of the studio works on its own. Open your team’s studio link to share work or ask the host to start the workspace.</p>
        <button class="primary">Try again</button>
        <details><summary>Advanced · Run a workspace on this computer</summary>
          <p>Use Node.js 22.16 or newer. From the project folder, install the modules and build once.</p>
          <pre>npm ci
npm ci --prefix runtime
npm ci --prefix workspace
npm run build</pre>
          <p>Start the workspace and open the link printed in the terminal. Make the first owner account on this computer.</p>
          <pre>npm --prefix workspace start</pre>
          <p>For a shared site, put an HTTPS proxy in front of the local workspace, preserve the public Host header, and set OPENKREA_WORKSPACE_ORIGIN to that origin before restarting. Browser files stay on their original site until you export and import them.</p>
        </details></section>`
      root.querySelector('button').onclick = refresh
      return
    }
    const api = async (path, data, options = {}) => {
      const headers = { Accept: 'application/json' }
      if (me) headers['X-Workspace-Id'] = me.workspace
      if (data !== undefined) headers['Content-Type'] = 'application/json'
      const response = await fetch('/api' + path, {
        headers, method: data === undefined ? 'GET' : 'POST',
        body: data === undefined ? undefined : JSON.stringify(data),
        signal: options.signal ? AbortSignal.any([child, options.signal]) : child,
        credentials: 'same-origin', redirect: 'error',
      })
      const value = await response.json()
      if (!response.ok) {
        if (response.status === 401 && me) void refresh()
        throw Object.assign(Error(value.error || 'Refresh and try again.'), { status: response.status })
      }
      return value
    }
    account.textContent = me ? me.name + ' · ' + me.role : ''
    const allowed = Object.keys(titles).filter(key => screens['./' + key + '.js'] &&
      (key === 'teams' || (me && (!me.archived || key === 'organization'))))
    const requested = params.get('tab')
    const tab = !params.has('invite') && allowed.includes(requested) ? requested : 'teams'
    tabs.replaceChildren()
    for (const key of allowed) {
      const a = document.createElement('a')
      a.href = '#workspace?tab=' + key
      a.textContent = titles[key]
      if (key === tab) a.setAttribute('aria-current', 'page')
      tabs.append(a)
    }
    try {
      const module = await screens['./' + tab + '.js']()
      if (!child.aborted) await module[tab]({ ...context, params, root, me, refresh, api, signal: child })
    } catch (error) {
      if (!child.aborted) {
        root.textContent = error.message + ' '
        const again = document.createElement('button')
        again.textContent = 'Try again'
        again.onclick = refresh
        root.append(again)
      }
    }
  }
  window.addEventListener('focus', async () => {
    const child = current?.signal
    if (!child || child.aborted || !me || signal.aborted) return
    const next = await session(AbortSignal.any([signal, child])).catch(() => null)
    if (!child.aborted && !signal.aborted && ['userId','workspace','role','archived'].some(key => me[key] !== next?.[key]))
      await refresh()
  }, { signal })
  await refresh()
}
