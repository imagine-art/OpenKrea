// Server modules: every modules/<name>/index.ts that default-exports { id, routes }
// is mounted at /api/<id>/<path>. They run inside the dev server started by `npm start`.
import { existsSync, readdirSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import type { Plugin } from 'vite'

export type Route = {
  method: 'GET' | 'POST'
  path: string
  handler: (body: unknown) => Promise<{ status?: number; json: unknown }>
}
export type ServerModule = { id: string; routes: Route[] }

const MAX_BODY = 25 * 1024 * 1024
const LOCAL_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/

/** Blocks other websites and DNS rebinding from reaching the local API. */
export function isLocalRequest(headers: IncomingMessage['headers']): boolean {
  if (!LOCAL_HOST.test(headers.host ?? '')) return false
  return !headers.origin || headers.origin === `http://${headers.host}`
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += (chunk as Buffer).length
    if (size > MAX_BODY) throw new Error('Request is too large')
    chunks.push(chunk as Buffer)
  }
  return size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : undefined
}

function send(res: ServerResponse, status: number, json: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(json))
}

export function moduleApi(): Plugin {
  return {
    name: 'openkrea-module-api',
    configureServer(server) {
      const root = join(server.config.root, 'modules')
      server.middlewares.use('/api', async (req, res) => {
        if (!isLocalRequest(req.headers)) return send(res, 403, { error: 'Local requests only' })
        // A JSON content type forces a CORS preflight, so plain cross-site forms cannot post here.
        if (req.method === 'POST' && !req.headers['content-type']?.startsWith('application/json'))
          return send(res, 415, { error: 'Send application/json' })
        try {
          const [, id = '', ...rest] = (req.url ?? '').split('?')[0].split('/')
          const names = existsSync(root) ? readdirSync(root) : []
          for (const name of names) {
            const file = join(root, name, 'index.ts')
            if (!existsSync(file)) continue
            const mod = (await server.ssrLoadModule(file)).default as ServerModule
            if (mod.id !== id) continue
            const route = mod.routes.find((r) => r.method === req.method && r.path === `/${rest.join('/')}`)
            if (!route) break
            const out = await route.handler(req.method === 'POST' ? await readJson(req) : undefined)
            return send(res, out.status ?? 200, out.json)
          }
          send(res, 404, { error: 'No such route' })
        } catch (error) {
          send(res, 500, { error: error instanceof Error ? error.message : 'Server error' })
        }
      })
    },
  }
}
