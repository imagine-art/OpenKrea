import { writeDraft } from './hosted-writer.mjs'
import { liveVideo } from './adapters/odyssey.mjs'
import { routines } from './adapters/agent-routines.mjs'
import { startDesktop } from './desktop.mjs'
import { createConnections } from './connections/service.mjs'
import { createWan } from './workflows/wan.mjs'
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import { pathToFileURL } from 'node:url';
import { checkpointDir, install, recommend, installationChoice } from './models.mjs';
import { createProviders } from './providers.mjs';
import { selectModules } from './modules.mjs';
import { request, comfyOrigin } from './transport.mjs'

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw Error('Expected JSON.');
  let size = 0;
  const data = [];
  for await (const chunk of req) {
    if ((size += chunk.length) > 16 * 1024 * 1024) throw Error('Request exceeds 16 MiB.');
    data.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(data).toString()); } catch { throw Error('Invalid JSON.'); }
}

function disconnectSignal(res) {
  const controller = new AbortController()
  if (res.destroyed) controller.abort()
  else res.once('close', () => { if (!res.writableEnded) controller.abort() })
  return controller.signal
}

export function runner(token, { modules, env = process.env, ...overrides } = {}) {
  const selected = selectModules(modules);
  const deps = {
    hardware: selected.hardware.detect, checkpointDir,
    ...createProviders(selected, env),
    install: (model, directory, report) => install(model, directory, report, selected.huggingface.download),
    ...overrides
  };
  const connections = createConnections(overrides.connectionFetch)
  const video = createWan(overrides.wan)
  const state = { installing: false, progress: 0 };
  let busy = false;
  const locked = () => busy || state.installing || selected.training.busy()
  let stream
  let videoSubmitted = false
  // A submitted Wan job lives beyond the HTTP request. Don't start a second
  // model until the ComfyUI queue has actually drained.
  async function waitForVideo() {
    if (!videoSubmitted) return
    const queue = await request(comfyOrigin + '/queue', {}, 3500)
    if (queue.queue_running?.length || queue.queue_pending?.length)
      throw Error('Finish or cancel the local video before running another model.')
    videoSubmitted = false
  }
  async function status() {
    const [directory, { comfy, devices, models }] = await Promise.all([deps.checkpointDir(), deps.inventory()]);
    const hw = await deps.hardware(devices, directory);
    const providers = deps.configured();
    if (comfy) providers.unshift('comfyui');
    const result = {
      ...hw, comfy, models, providers, graphPricing: true, mediaPricing: selected.media.pricing === true,
      ...recommend(hw, models), ...state
    };
    if (deps.writing) result.writers = [deps.writing.provider]
    if (providers.includes(deps.preferredProvider)) result.preferredProvider = deps.preferredProvider
    if (deps.desktop) {
      const mode = await deps.desktop.state(comfy)
      if (mode) result.desktop = mode
    }
    return { directory, result };
  }
  const jobs = routines(selected.agent, deps.agentDatabase)
  const service = createServer(async (req, res) => {
    const reply = (code, obj) => {
      if (res.destroyed) return
      res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(obj));
    };
    const origin = req.headers.origin;
    const port = req.socket.localPort;
    if (![ '127.0.0.1:' + port, 'localhost:' + port ].includes(req.headers.host)) return reply(403, { error: 'Use the loopback address.' });
    if (origin) {
      const allowed = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
        || origin === 'https://imagine-art.github.io' || (origin !== 'null' && origin === env.STUDIO_ORIGIN);
      if (!allowed) return reply(403, { error: 'Unrecognized studio origin.' });
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Headers', 'authorization,content-type');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Private-Network', 'true');
    }
    if (req.method === 'OPTIONS') return reply(204);
    if (!token || req.headers.authorization !== 'Bearer ' + token) return reply(401, { error: 'Enter the pairing token printed by the local runner.' });
    try {
      if (req.url === '/connections' && req.method === 'POST') {
        if (!origin || origin !== deps.desktop?.origin?.())
          return reply(403, { error: 'Open Connections in the local desktop app.' })
        const signal = disconnectSignal(res)
        return reply(200, await connections(await body(req), signal))
      }
      if (req.url === '/live-video' && req.method === 'POST')
        return reply(200, await liveVideo(await body(req), env))
      if (req.url === '/start-comfy' && req.method === 'POST')
        return await startDesktop(deps.desktop, origin, await body(req), status, reply)
      if (req.url === '/status' && req.method === 'GET') return reply(200, (await status()).result);
      if (req.method !== 'POST' || !['/local-training', '/stream', '/local-video', '/install', '/generate', '/score', '/media', '/agent'].includes(req.url)) return reply(404, { error: 'Unknown route.' });
      const input = await body(req)
      if (res.destroyed) return
      if (req.url === '/local-training') {
        const exclusive = ['install', 'submit', 'resume', 'generate'].includes(input.action)
        if (exclusive && locked()) return reply(409, { error: 'Wait for the current job to finish.' })
        if (exclusive) busy = true
        try {
          if (exclusive) {
            await waitForVideo()
            await stream?.close()
            if (res.destroyed) return
          }
          return reply(200, await selected.training.run(input, env))
        } finally {
          if (exclusive) busy = false
        }
      }
      if (req.url === '/stream') {
        const exclusive = ['install', 'frame'].includes(input.action)
        if (exclusive && locked()) return reply(409, { error: 'Wait for the current job to finish.' })
        if (exclusive) busy = true
        const signal = disconnectSignal(res)
        try {
          if (exclusive) await waitForVideo()
          const { createStream } = await import('./adapters/stream.mjs')
          stream ??= createStream(env)
          if (res.destroyed) return
          return reply(200, await stream.handle(input, signal))
        } finally {
          if (exclusive) busy = false
        }
      }
      if (req.url === '/local-video') {
        const submit = input.action === 'submit'
        if ((submit || input.action === 'install') && locked())
          return reply(409, { error: 'Wait for the current job to finish.' })
        if (submit) busy = true
        try {
          if (submit) await stream?.close()
          const result = await video(input, { status, install: deps.install, state, locked })
          if (submit) videoSubmitted = true
          return reply(input.action === 'install' ? 202 : 200, result)
        } finally {
          if (submit) busy = false
        }
      }
      if (req.url === '/score') return reply(200, await selected.score.run(input, env));
      if (req.url === '/media') {
        if (input.provider !== 'imagineart') return reply(200, await selected.media.run(input, env))
        const signal = disconnectSignal(res)
        const result = await selected.imagineart.run(input, env, signal)
        if (!(result instanceof Response)) return reply(200, result)
        // Stream validated media only. Never relay provider cookies, redirects or credentials.
        if (signal.aborted) {
          await result.body?.cancel()
          return
        }
        res.writeHead(200, {
          'Content-Type': result.headers.get('content-type'),
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store'
        })
        await pipeline(result.body, res, { signal })
        return
      }
      if (req.url === '/agent' && input?.writer) {
        if (!origin || origin !== deps.desktop?.origin?.()) return reply(403, { error: 'Open the local studio to use a writing key.' })
        const stop = new AbortController()
        res.once('close', () => stop.abort())
        return reply(200, await writeDraft(input, deps.writing, stop.signal))
      }
      if (req.url === '/agent') {
        if (input.schedule === true) return reply(200, await jobs.handle(input))
        const controller = new AbortController()
        res.once('close', () => controller.abort())
        return reply(200, await selected.agent.run(input, controller.signal))
      }
      if (req.url === '/install') {
        if (input.id !== 'z-image' && input.acceptLicense !== true) return reply(400, { error: 'Accept the model license before installing.' });
        const { directory, result } = await status();
        const model = installationChoice(result, input);
        if (locked()) return reply(409, { error: 'Wait for the current job to finish.' });
        if (!directory || result.diskGB === null) return reply(409, { error: 'Open ComfyUI Desktop, then restart this app to locate your model folder.' });
        if (!model) return reply(409, { error: 'Refresh the device check before installing.' });
        Object.assign(state, { installing: true, progress: 0, error: undefined });
        void deps.install(model, directory, n => { state.progress = n; })
          .catch(e => { state.error = e?.code === 'ENOSPC' ? 'Free disk space and try the download again.' : (e?.message || 'Connection interrupted. Select Download again to resume.'); })
          .finally(() => { state.installing = false; });
        return reply(202, state);
      }
      if (input.provider === 'comfyui') {
        const { result } = await status();
        input.model ||= result.recommendation?.installed ? result.recommendation.name : '';
        if (!result.comfy || !result.models.includes(input.model)) return reply(409, { error: 'Start ComfyUI and select an installed checkpoint.' });
      }
      if (locked()) return reply(409, { error: 'Wait for the current job to finish.' });
      busy = true;
      const signal = disconnectSignal(res)
      try {
        if (input.provider === 'comfyui') await stream?.close()
        return reply(200, { image: await deps.generate(input, undefined, signal) })
      }
      finally { busy = false; }
    } catch (e) {
      if (res.headersSent) return res.destroy()
      return reply(400, { error: e.message || 'Request failed.' })
    }
  });
  service.once('close', () => jobs.close())
  service.once('close', () => stream?.close())
  service.once('close', () => selected.training.close())
  return service
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const token = randomBytes(24).toString('base64url');
  const server = runner(token);
  server.on('error', err => {
    console.error(err.code === 'EADDRINUSE' ? 'Port 8789 in use. Pair with the running studio runner or stop it first.' : err.message);
    process.exitCode = 1;
  });
  server.listen(8789, '127.0.0.1', () => {
    console.log('Local image runner · http://127.0.0.1:8789');
    console.log('Paste this private pairing token only into your trusted studio. Ctrl+C revokes it.');
    console.log(token);
  });
}
