// Only the local launcher supplies this adapter. No executable, arguments or
// directory can be provided over HTTP, including by paired Pages clients.
import { homedir } from 'node:os'
import { join, posix, win32 } from 'node:path'
import { lstat } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { openApp } from 'open'

export function candidates(platform, home, local) {
  if (platform === 'darwin')
    return ['/Applications', posix.join(home, 'Applications')].flatMap((dir) =>
      ['Comfy Desktop.app', 'ComfyUI.app'].map((name) => posix.join(dir, name)),
    )
  if (platform === 'win32' && local && win32.isAbsolute(local) && /^[A-Za-z]:[\\/]/.test(local))
    return ['Comfy Desktop', 'ComfyUI'].map((name) => win32.join(local, 'Programs', name, name + '.exe'))
  if (platform === 'linux') return ['/opt/Comfy Desktop/comfy-desktop', '/usr/bin/comfy-desktop']
  return []
}

async function present(path) {
  const file = await lstat(path).catch(() => null)
  return path.endsWith('.app') ? file?.isDirectory() : file?.isFile()
}

async function openLocal(path) {
  if (process.platform === 'darwin') return openApp(path)
  // Launch the executable directly, with no shell, command string or switches.
  return new Promise((resolve, reject) => {
    const app = spawn(path, [], { detached: true, stdio: 'ignore', shell: false })
    app.once('error', reject)
    app.once('spawn', () => {
      app.unref()
      resolve()
    })
  })
}

export async function desktopService({
  platform = process.platform,
  home = homedir(),
  local = process.env.LOCALAPPDATA,
  exists = present,
  launch = openLocal,
  clock = Date.now,
  hasManual = false,
} = {}) {
  const locations = candidates(platform, home, local)
  async function find() {
    for (const path of locations) if (await exists(path)) return path
  }
  const original = await find()
  let pendingUntil = 0
  return {
    preferred: original ? 'http://127.0.0.1:8000' : undefined,
    async state(ready) {
      if (ready) {
        pendingUntil = 0
        return undefined
      }
      if (clock() < pendingUntil) return 'opening'
      const current = await find()
      if (current) return current === original ? 'start' : 'restart'
      return hasManual || !locations.length ? 'manual' : 'install'
    },
    async start() {
      if ((await this.state(false)) !== 'start' || clock() < pendingUntil)
        throw Error('Check the computer again before starting ComfyUI.')
      pendingUntil = clock() + 60000
      try {
        await launch(original)
        return { desktop: 'opening' }
      } catch {
        pendingUntil = 0
        throw Error('Open ComfyUI from your applications, then check again.')
      }
    },
  }
}

export async function startDesktop(desktop, origin, body, status, reply) {
  if (!desktop || !origin || origin !== desktop.origin?.())
    return reply(403, { error: 'Use the local app to start ComfyUI.' })
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)
    return reply(400, { error: 'No launch options are accepted.' })
  if ((await status()).result.comfy) return reply(409, { error: 'ComfyUI is already running. Check again.' })
  return reply(202, await desktop.start())
}
