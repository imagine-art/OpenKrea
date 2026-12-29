// AI Toolkit owns the environment, training, checkpoint selection and inference.
// The runner owns all disk paths. Only a job ID crosses the browser boundary.
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { appendFile, cp, copyFile, mkdir, open, readFile, readdir, rename, rm, stat, statfs, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { checkpointDir } from '../models.mjs'
import { installPack } from '../pack-install.mjs'
import { hardware } from './hardware.mjs'
import { download } from './huggingface.mjs'

const vendor = fileURLToPath(new URL('../../vendor/ai-toolkit/', import.meta.url))
const preview = fileURLToPath(new URL('./ai-toolkit-preview.py', import.meta.url))
const root = join(homedir(), '.openkrea', 'training')
const toolkit = join(root, 'ai-toolkit-0ac1c820-v1')
const windows = process.platform === 'win32'
const python = join(toolkit, '.venv', windows ? 'Scripts/python.exe' : 'bin/python')
const flags = ['-I', '-B', '-u', '-X', 'utf8']
const names = { zimage: 'Z-Image', wan: 'Wan 2.1' }
const types = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp',
  'video/mp4': 'mp4', 'video/quicktime': 'mov',
}
const chunkSize = 4 * 1024 ** 2
const jobs = new Map()
const uploads = new Map()
let active, manifests, loaded
const folder = job => join(root, 'jobs', job.requestId)
const weights = job => join(folder(job), 'style', 'style.safetensors')
const filePath = job => job.operation === 'train' ? weights(job) : join(folder(job), 'result.' + job.extension)
const sizeOf = path => stat(path).then(s => s.isFile() ? s.size : 0, () => 0)
const write = (path, value) => writeFile(path, JSON.stringify(value), { mode: 0o600 })
const read = async path => JSON.parse(await readFile(path, 'utf8'))
const uid = value => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(value)

async function persist(job) {
  const path = join(folder(job), 'job.json')
  await write(path + '.tmp', job)
  await rename(path + '.tmp', path)
}

async function init() {
  if (loaded) return
  manifests = await read(new URL('./ai-toolkit-models.json', import.meta.url))
  const path = join(root, 'jobs')
  await mkdir(path, { recursive: true, mode: 0o700 })
  for (const id of await readdir(path)) {
    if (!uid(id)) continue
    const job = await read(join(path, id, 'job.json')).catch(() => null)
    if (!job) {
      // A copy was interrupted before it became a job.
      const info = await stat(join(path, id)).catch(() => null)
      if (info && Date.now() - info.mtimeMs > 86400000) await rm(join(path, id), { recursive: true, force: true })
      continue
    }
    if (job.requestId !== id || !Object.hasOwn(names, job.model)) continue
    if (['running', 'stopping'].includes(job.status)) {
      job.status = 'stopped'
      job.message = 'The local app closed. Resume training or start the operation again.'
    }
    jobs.set(id, job)
  }
  loaded = true
}

async function inspect(model) {
  if (typeof model !== 'string' || !Object.hasOwn(names, model)) throw Error('Choose a local trainer.')
  const spec = manifests[model]
  const marker = join(toolkit, model + '.json')
  const saved = await read(marker).catch(() => null)
  const shared = await checkpointDir()
  const savedLocation = saved?.checkpoints && await stat(dirname(saved.checkpoints)).catch(() => null)
  const checkpoints = savedLocation?.isDirectory() ? saved.checkpoints : shared || join(root, 'checkpoints')
  const base = join('diffusers', 'openkrea-' + model + '-' + spec.revision.slice(0, 8))
  const path = join(checkpoints, '..', base)
  const environment = !!(await sizeOf(python) && await sizeOf(join(toolkit, 'ready')))
  const installed = environment && saved?.revision === spec.revision &&
    (await Promise.all(spec.files.map(async f => await sizeOf(join(path, f.path)) === f.size))).every(Boolean)
  const { unified, memoryGB, vramGB } = await hardware()
  const required = model === 'wan' ? 16 : 24
  const supported = unified ? memoryGB >= 32 : vramGB >= required - 0.5
  const warning = unified
    ? 'This setup needs an Apple silicon Mac with 32 GB of shared memory. You have ' + memoryGB + ' GB.'
    : 'This setup needs an NVIDIA graphics card with ' + required + ' GB of memory.'
  const message = !supported ? warning + ' You can still prepare a dataset or choose paid training.'
    : installed ? names[model] + ' is ready. Review your files and settings below.'
      : 'Install ' + names[model] + ' before training. You can stop and resume the download.'
  const installing = active?.job.operation === 'install'
  return { spec, marker, checkpoints, base, path, device: unified ? 'mps' : 'cuda:0',
    details: { model, supported, environment, installed: !!installed, installing, message } }
}

async function checkSpace({ checkpoints, path, spec, details }) {
  const base = dirname(checkpoints)
  const [home, models, homeSpace, modelSpace] = await Promise.all([
    stat(root), stat(base), statfs(root), statfs(base),
  ])
  // installPack resumes each component separately, possibly on a second disk.
  let remaining = 0
  for (const file of spec.files) {
    const destination = join(path, file.path)
    if (await sizeOf(destination) === file.size) continue
    const partial = await sizeOf(join(dirname(destination), '.' + file.hash + '.partial'))
    remaining += partial <= file.size ? file.size - partial : file.size
  }
  const needed = (details.environment ? 2 : 21) * 1e9 + (home.dev === models.dev ? remaining : 0)
  const gb = bytes => Math.ceil(bytes / 1e9)
  if (homeSpace.bavail * homeSpace.bsize < needed)
    throw Error('Free up space on the local app drive. Setup needs ' + gb(needed) + ' GB available.')
  if (modelSpace.bavail * modelSpace.bsize < remaining)
    throw Error('Free up space on the model drive. The remaining download needs ' + gb(remaining) + ' GB.')
}

function childEnvironment(env, installing) {
  const clean = {
    PYTHON_DOTENV_DISABLED: '1', PYTORCH_ENABLE_MPS_FALLBACK: '1', GIT_TERMINAL_PROMPT: '0',
    HF_HUB_DISABLE_TELEMETRY: '1', HF_HUB_DISABLE_IMPLICIT_TOKEN: '1', DO_NOT_TRACK: '1',
    NO_ALBUMENTATIONS_UPDATE: '1', TOKENIZERS_PARALLELISM: 'false', WANDB_MODE: 'disabled',
    ...(installing ? {} : { HF_HUB_OFFLINE: '1', TRANSFORMERS_OFFLINE: '1' }),
  }
  for (const key of ['HOME', 'PATH', 'Path', 'SystemRoot', 'LOCALAPPDATA', 'APPDATA', 'USERPROFILE',
    'TEMP', 'TMPDIR', 'TMP', 'LANG', 'SSL_CERT_FILE', 'LD_LIBRARY_PATH', 'CUDA_VISIBLE_DEVICES'])
    if (env[key]) clean[key] = env[key]
  return clean
}

function progress(job, line) {
  if (job.status !== 'running') return
  const step = /(?:style:.*?\||^preview )\s*(\d+)\/(\d+)/.exec(line)
  if (step && +step[2] > 0) {
    job.done = +step[1]
    job.total = +step[2]
    job.message = (job.operation === 'train' ? 'Training' : 'Generating') +
      ' · step ' + job.done + ' of ' + job.total
  } else if (/installing torch/i.test(line)) job.message = 'Installing the graphics tools…'
  else if (/installing (?:requirements|dependencies)/i.test(line)) job.message = 'Installing the training tools…'
  else if (/loading (?:ZImage|Wan) model/i.test(line)) job.message = 'Loading ' + names[job.model] + '…'
  else if (/caching latents/i.test(line)) job.message = 'Preparing the training files…'
  else if (/caching text embeddings/i.test(line)) job.message = 'Preparing captions…'
}

async function execute(task, command, args, fallback) {
  const { signal, job, env } = task
  signal.throwIfAborted()
  const child = spawn(command, args, { cwd: toolkit, env, windowsHide: true, detached: !windows,
    stdio: ['ignore', 'pipe', 'pipe'] })
  let message = fallback
  // Installer subprocesses share this new process group. Never stop other Python jobs.
  function stop() {
    if (!child.pid) return
    if (windows) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'],
      { windowsHide: true, stdio: 'ignore' }).on('error', () => child.kill())
    else {
      try { process.kill(-child.pid, 'SIGTERM') } catch { /* Already exited. */ }
    }
  }
  signal.addEventListener('abort', stop, { once: true })
  child.on('error', error => {
    if (error.code === 'ENOENT') message = 'Install Python 3 and Git, then try setup again.'
  })
  for (const input of [child.stdout, child.stderr]) createInterface({ input }).on('line', line => {
    progress(job, line)
    // Keep model logs, local paths and signed package URLs out of the browser.
    if (/out of memory|memoryerror|not enough memory/i.test(line))
      message = 'Graphics memory ran out. Close other model apps and retry with a batch size of one.'
    else if (/no space left|disk full/i.test(line)) message = 'Free some disk space and try again.'
    else if (/no such file or directory.*git|git is not installed/i.test(line))
      message = 'Install Git and try setup again.'
    else if (/una[bv]le to decode|cannot identify image|invalid data found when processing input/i.test(line))
      message = 'A training file could not be read. Replace it and start a new version.'
  })
  const code = await new Promise(resolve => child.once('close', resolve))
  signal.removeEventListener('abort', stop)
  signal.throwIfAborted()
  if (code !== 0) throw Error(message)
}

async function install(task, info, env) {
  const { job, signal } = task
  const { spec, marker, checkpoints, base, details } = info
  if (!details.environment) {
    job.message = 'Preparing a separate Python environment…'
    await cp(vendor, toolkit, { recursive: true })
    // Only the installed copy is patched. Refuse mismatched upstream files.
    const patches = await read(join(vendor, 'patches/headless.json'))
    for (const [file, lines] of Object.entries(patches)) {
      const path = join(toolkit, file)
      const content = (await readFile(path, 'utf8')).split(/\r?\n/)
      if (!lines.every(line => content.includes(line))) throw Error('Update your local app and retry setup.')
      await writeFile(path, content.filter(line => !lines.includes(line)).join('\n'))
    }
    await copyFile(join(vendor, 'patches/registry.py'), join(toolkit, 'extensions_built_in/diffusion_models/__init__.py'))
    const launcher = env.OPENKREA_PYTHON || (windows ? 'py' : 'python3')
    await execute(task, launcher, [...flags, 'manager/__main__.py', 'install'],
      'Could not install the training tools. Check Python 3, Git, your graphics driver and internet access.')
    if (!await sizeOf(python)) throw Error('The Python environment is missing. Retry setup.')
    await writeFile(join(toolkit, 'ready'), '0ac1c820')
  }
  signal.throwIfAborted()
  job.message = 'Connecting to the model library…'
  const files = spec.files.map(({ path, size, hash }) => ({
    path, size, folder: join(base, dirname(path)), name: basename(path),
    ...(hash.length === 40 ? { gitBlob: hash } : { sha: hash }),
  }))
  const size = files.reduce((sum, file) => sum + file.size, 0)
  await installPack({ ...spec, files, size, id: 'train-' + job.model }, checkpoints, percent => {
    if (signal.aborted) return
    job.done = percent
    job.total = 100
    job.message = 'Downloading and checking ' + names[job.model] + ' · ' + percent + '%'
  }, download, signal)
  signal.throwIfAborted()
  await write(marker, { checkpoints, revision: spec.revision })
}

function modelConfig({ path }, video) {
  return { arch: video ? 'wan21' : 'zimage', name_or_path: path, extras_name_or_path: path,
    low_vram: true, dtype: 'bf16' }
}

async function runToolkit(task, info) {
  const { job } = task
  const video = job.model === 'wan'
  const directory = folder(job)
  const model = modelConfig(info, video)
  const config = join(directory, 'config.json')
  const training = job.operation === 'train'
  job.message = 'Loading ' + names[job.model] + '…'
  if (training) {
    await write(config, { job: 'extension', config: { name: 'style', process: [{
      type: 'sd_trainer', device: info.device, training_folder: directory, model, trigger_word: job.trigger,
      network: { type: 'lora', linear: job.rank, linear_alpha: job.rank },
      save: { dtype: 'float16', save_every: 100, max_step_saves_to_keep: 2, push_to_hub: false },
      datasets: [{
        folder_path: join(directory, 'dataset'), caption_ext: 'txt', resolution: video ? 384 : 512,
        cache_latents_to_disk: true, num_workers: 0, cache_latents_num_workers: 1,
        ...(video && { num_frames: 17, fps: 16, shrink_video_to_frames: true }),
      }],
      train: { batch_size: job.batch, steps: job.steps, lr: job.learningRate, optimizer: 'adamw',
        noise_scheduler: 'flowmatch', train_unet: true, train_text_encoder: false,
        cache_text_embeddings: true, gradient_checkpointing: true, disable_sampling: true, dtype: 'bf16' },
    }] } })
    await execute(task, python, [...flags, 'run.py', config],
      'Training stopped. Check the files, free some memory and resume from the latest checkpoint.')
    job.extension = 'safetensors'
    job.mime = 'application/octet-stream'
  } else {
    const source = jobs.get(job.trainer)
    if (!source || !await sizeOf(weights(source))) throw Error('The trained style is missing. Train it again.')
    await write(config, { device: info.device,
      model: { ...model, loras: [{ path: weights(source), strength: job.scale }] },
      sample: { prompt: job.trigger + ', ' + job.prompt, ...(video
        ? { width: 512, height: 288, num_frames: 33, fps: 16, output_ext: 'webp' }
        : { width: 768, height: 768, guidance_scale: 4, num_inference_steps: 32, output_ext: 'png' }) },
    })
    await execute(task, python, [...flags, preview, config],
      'Could not generate the preview. Check the trained style, close other model apps and try again.')
    job.extension = video ? 'webp' : 'png'
    job.mime = 'image/' + job.extension
  }
  if (!await sizeOf(filePath(job))) throw Error('The trainer did not save a result. Try again.')
}

async function start(job, env) {
  if (active) throw Error('Wait for the current job to finish.')
  const info = await inspect(job.model)
  const setup = job.operation === 'install'
  if (!info.details.supported || (!setup && !info.details.installed)) throw Error(info.details.message)
  if (setup && info.details.installed) throw Error('The trainer is already installed. Check it again.')
  if (setup) await checkSpace(info)
  await mkdir(folder(job), { recursive: true, mode: 0o700 })
  Object.assign(job, { status: 'running', message: 'Starting…', created: Date.now(), done: 0, total: 0 })
  await persist(job)
  jobs.set(job.requestId, job)
  const controller = new AbortController()
  const task = active = { controller, job, signal: controller.signal, env: childEnvironment(env, setup) }
  task.done = (async () => {
    try {
      if (setup) await install(task, info, env)
      else await runToolkit(task, info)
      task.signal.throwIfAborted()
      job.status = 'completed'
      job.message = setup ? 'Setup complete.' : job.operation === 'train'
        ? 'Style ready. Generate a preview below or save the weights.' : 'Preview ready.'
    } catch (error) {
      job.status = task.signal.aborted ? 'stopped' : 'failed'
      job.message = task.signal.aborted ? 'Stopped.' : error.code === 'ENOSPC'
        ? 'Free some disk space and try again.' : setup && (error.code || /fetch|https?:|network/i.test(error.message))
          ? 'Setup stopped. Check your connection and available disk space, then try again.' : error.message
    }
    try { await persist(job) }
    catch { job.message += ' Free disk space to keep this job after closing the app.' }
    finally { active = undefined }
  })()
  return { requestId: job.requestId }
}

async function discard(id) {
  const upload = uploads.get(id)
  if (!upload) return
  clearTimeout(upload.timeout)
  uploads.delete(id)
  await rm(folder(upload.job), { recursive: true, force: true })
}

function expire(upload) {
  clearTimeout(upload.timeout)
  upload.timeout = setTimeout(() => discard(upload.job.requestId).catch(() => {}), 30 * 60_000)
  upload.timeout.unref()
}

async function begin(input) {
  const { model, version, trigger, title, rank, batch, steps, learningRate, files } = input
  const video = model === 'wan'
  if (input.rights !== true) throw Error('Confirm that you have permission to train on these files.')
  if (!uid(version) || typeof title !== 'string' || !title.trim() || title.length > 64 ||
    typeof trigger !== 'string' || !/^[a-zA-Z0-9_]{2,32}$/.test(trigger) ||
    !(video ? [500, 1000, 1500, 2000] : [500, 1000, 1500]).includes(steps) ||
    ![8, 16, 32].includes(rank) || ![1, 2, 4].includes(batch) ||
    ![0.00005, 0.0001, 0.0002].includes(learningRate))
    throw Error('Review the style name, trigger and training settings.')
  if (!Array.isArray(files) || files.length < 3 || files.length > 30)
    throw Error('Choose 3 to 30 files for training.')
  let size = 0
  const dataset = files.map(({ mime, bytes, caption }, index) => {
    if (typeof mime !== 'string' || !Object.hasOwn(types, mime) || video !== mime.startsWith('video/') ||
      !Number.isSafeInteger(bytes) || bytes < 1 || typeof caption !== 'string' || caption.length > 500)
      throw Error('Check the file types, sizes and captions.')
    size += bytes
    return { path: index + '.' + types[mime], bytes, received: 0, caption: caption.trim() || trigger }
  })
  if (size > (video ? 125e6 : 10e6)) throw Error('Reduce the total size of your training set.')
  if (uploads.size >= 3) throw Error('Finish copying the other datasets first.')
  const { details } = await inspect(model)
  if (!details.supported || !details.installed) throw Error(details.message)
  const requestId = randomUUID()
  const job = { requestId, operation: 'train', model, version, trigger, title, rank, batch, steps, learningRate }
  const upload = { job, dataset }
  await mkdir(join(folder(job), 'dataset'), { recursive: true, mode: 0o700 })
  uploads.set(requestId, upload)
  expire(upload)
  return { upload: requestId }
}

async function copyPart(upload, { index, offset, part }) {
  const file = Number.isInteger(index) && upload?.dataset[index]
  if (!file || offset !== file.received || typeof part !== 'string' || !part.length ||
      part.length > Math.ceil(chunkSize / 3) * 4) throw Error('Start copying the training files again.')
  const data = Buffer.from(part, 'base64')
  if (!data.length || data.length > chunkSize || data.toString('base64') !== part ||
      offset + data.length > file.bytes) throw Error('The file copy is incomplete. Try again.')
  expire(upload)
  await appendFile(join(folder(upload.job), 'dataset', file.path), data, { flag: offset ? 'a' : 'wx', mode: 0o600 })
  file.received += data.length
  return { received: file.received }
}

async function submit(upload, env) {
  if (!upload || upload.dataset.some(file => file.received !== file.bytes))
    throw Error('Finish copying the files before training.')
  const { job, dataset } = upload
  for (const [index, { caption }] of dataset.entries())
    await writeFile(join(folder(job), 'dataset', index + '.txt'), caption, { mode: 0o600 })
  const receipt = await start(job, env)
  clearTimeout(upload.timeout)
  uploads.delete(job.requestId)
  return receipt
}

async function result(job, offset) {
  if (job.status !== 'completed' || !job.extension || !Number.isSafeInteger(offset) || offset < 0)
    throw Error('Wait for the result to finish saving.')
  const path = filePath(job)
  const size = await sizeOf(path)
  if (!size || offset >= size) throw Error('The local result is missing or incomplete. Try again.')
  const file = await open(path, 'r')
  try {
    const buffer = Buffer.alloc(Math.min(size - offset, chunkSize))
    const { bytesRead } = await file.read(buffer, 0, buffer.length, offset)
    return { size, part: buffer.subarray(0, bytesRead).toString('base64') }
  } finally { await file.close() }
}

function cancel() {
  if (!active || active.job.status !== 'running') return
  active.job.status = 'stopping'
  active.job.message = 'Stopping…'
  active.controller.abort()
}

async function handle(input, env) {
  await init()
  const { action, requestId, model, prompt, scale } = input
  const job = jobs.get(requestId)
  if (['submit', 'resume', 'install', 'generate', 'delete'].includes(action) && input.confirmed !== true)
    throw Error('Review this action and confirm it first.')
  switch (action) {
    case 'list': return { jobs: [...jobs.values()].sort((a, b) => b.created - a.created) }
    case 'inspect': return (await inspect(model)).details
    case 'install': return start({ requestId: randomUUID(), operation: 'install', model, title: 'Setup' }, env)
    case 'begin': return begin(input)
    case 'write': return copyPart(uploads.get(input.upload), input)
    case 'discard': await discard(input.upload); return { discarded: true }
    case 'submit': return submit(uploads.get(input.upload), env)
  }
  if (!job) throw Error('This job is missing. Refresh the training list.')
  switch (action) {
    case 'result': return result(job, input.offset)
    case 'cancel':
      if (active?.job === job) cancel()
      return { status: job.status }
    case 'resume':
      if (job.operation !== 'train' || !['failed', 'stopped'].includes(job.status))
        throw Error('Choose a stopped training job to resume.')
      return start({ ...job }, env)
    case 'generate':
      if (job.operation !== 'train' || job.status !== 'completed') throw Error('Finish training a style first.')
      // Toolkit treats double hyphens as config overrides. Keep prompts plain text.
      if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1000 || prompt.includes('--') ||
          !Number.isFinite(scale) || scale < 0.1 || scale > 2)
        throw Error('Use a short prompt without double hyphens and a strength from 0.1 to 2.')
      return start({ requestId: randomUUID(), operation: 'generate', model: job.model, trainer: requestId,
        version: job.version, trigger: job.trigger, title: job.title, prompt: prompt.trim(), scale }, env)
    case 'delete':
      if (active?.job === job || active?.job.trainer === requestId)
        throw Error('Stop the active job before deleting its files.')
      await rm(folder(job), { recursive: true, force: true })
      jobs.delete(requestId)
      return { deleted: true }
    default: throw Error('Update the local app and reopen training.')
  }
}

// Serialize short receipt and file operations. The worker runs separately so
// closing the browser never repeats a submission or interrupts a checkpoint.
let queue = Promise.resolve()
function run(input, env = process.env) {
  const reply = queue.then(() => handle(input, env))
  queue = reply.catch(() => {})
  return reply
}

async function close() {
  await queue
  cancel()
  await Promise.allSettled([active?.done, ...[...uploads.keys()].map(discard)])
}

export default { id: 'training', version: '1.0.0', contract: 'local-training/1', run, busy: () => !!active, close }
