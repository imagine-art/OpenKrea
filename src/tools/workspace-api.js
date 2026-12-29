// Bind each request to the session that opened the view. A sign-in or space
// switch in another tab must never redirect an in-flight save to a new team.
async function request(path, data, signal, me, onAccessChange) {
  // Static copies may serve the studio HTML in place of the optional API.
  // Accept that response for discovery only. The content-type guard below
  // sends visitors to workspace setup without attempting a JSON parse.
  const headers = { Accept: path === '/teams/me' ? 'application/json, */*' : 'application/json' }
  if (me) {
    headers['X-Workspace-Id'] = me.workspace
    headers['X-Workspace-User'] = me.userId
  }
  if (data !== undefined) headers['Content-Type'] = 'application/json'
  const response = await fetch('/api' + path, {
    headers, method: data === undefined ? 'GET' : 'POST',
    body: data === undefined ? undefined : JSON.stringify(data),
    signal, credentials: 'same-origin', redirect: 'error', cache: 'no-store',
  }).catch(error => {
    if (signal.aborted) throw error
    throw Error(data === undefined
      ? 'Could not reach your workspace. Check your connection and try again.'
      : 'Lost contact with your workspace. Refresh to check your changes before retrying.')
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('Open your team’s studio link to connect to a workspace.')
  const value = await response.json().catch(error => {
    if (signal.aborted) throw error
    throw Error('The workspace did not return a valid reply. Refresh to check your changes before retrying.')
  })
  signal.throwIfAborted()
  if (!response.ok) {
    const error = Object.assign(Error(value.error || 'Refresh and try again.'), { status: response.status })
    if (me && (response.status === 401 || response.headers.get('X-Workspace-Changed') === '1'))
      onAccessChange?.(error)
    throw error
  }
  return value
}

export async function workspaceSession(signal) {
  try {
    return await request('/teams/me', undefined, signal)
  } catch (error) {
    if (error.status === 401) return null
    throw error
  }
}

export function workspaceApi(me, signal, onAccessChange) {
  return (path, data, options = {}) => request(path, data,
    options.signal ? AbortSignal.any([signal, options.signal]) : signal, me, onAccessChange)
}
