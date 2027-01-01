// Deliberately a local command. The web app cannot install software or pass a path to this process.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rename, rm, stat, writeFile } from 'node:fs/promises'
import { createServer } from 'node:net'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { setTimeout as wait } from 'node:timers/promises'
import { hardware } from './adapters/hardware.mjs'
import image from './workflows/z-image.files.json' with { type: 'json' }
import video from './workflows/wan-compact.files.json' with { type: 'json' }

const runtime = dirname(fileURLToPath(import.meta.url))
const root = dirname(runtime)
const home = join(homedir(), '.imagineart', 'gpu')
const comfy = join(home, 'ComfyUI')
const bin = (dir, name) => join(dir, process.platform === 'win32' ? 'Scripts' : 'bin', name + (process.platform === 'win32' ? '.exe' : ''))
const python = bin(join(home, 'env'), 'python')
const comfyPin = '989d93d0d968e704c589ce0146bb18c77f6b50cc'
const ggufPin = '6ea2651e7df66d7585f6ffee804b20e92fb38b8a'

export function plan(kind, hw, remaining, installed) {
  if (!['image', 'video'].includes(kind)) throw Error('Choose image or video.')
  const vram = kind === 'video' ? 12 : 8
  if (hw.unified ? hw.memoryGB < 24 : hw.vramGB < vram || hw.memoryGB < 16)
    throw Error('This model needs 24 GB of Apple unified memory or an NVIDIA GPU with ' + vram + ' GB VRAM and 16 GB RAM. Try Use API.')
  const need = Math.ceil(remaining / 1e9) + (installed ? 1 : hw.unified ? 6 : 12)
  if (hw.diskGB == null || hw.diskGB < need) throw Error('Free at least ' + need + ' GB on your home drive and retry.')
  return kind === 'video' ? 'Wan 2.1 Compact' : 'Z-Image Turbo'
}

function run(program, args, cwd = home) {
  const result = spawnSync(program, args, { cwd, stdio: 'inherit', windowsHide: true })
  if (result.status !== 0) throw Error(program + ' failed. Check the message above and run setup again.')
}
function npm(directory, ...args) {
  if (process.platform === 'win32') run('cmd.exe', ['/d', '/c', 'npm', ...args], directory)
  else run('npm', args, directory)
}
function has(program) {
  return spawnSync(program, ['--version'], { stdio: 'ignore' }).status === 0
}
function getUv() {
  if (has('uv')) return 'uv'
  const dest = join(home, 'bootstrap')
  const uv = bin(dest, 'uv')
  if (has(uv)) return uv
  const host = ['python3', 'python', 'py'].find(has)
  if (!host) throw Error('Install uv from https://docs.astral.sh/uv/ and run the command again.')
  run(host, ['-m', 'venv', dest])
  run(bin(dest, 'python'), ['-m', 'pip', 'install', 'uv'])
  return uv
}
async function checkout(repo, revision, directory) {
  if (existsSync(directory)) {
    const head = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: directory, encoding: 'utf8' })
    if (head.stdout?.trim() !== revision) throw Error('Unexpected version in ' + directory + '. Move it aside to install a clean copy.')
    return
  }
  const temp = await mkdtemp(join(home, 'checkout-'))
  try {
    run('git', ['init', '--quiet'], temp)
    run('git', ['fetch', '--depth=1', 'https://github.com/' + repo + '.git', revision], temp)
    run('git', ['checkout', '--detach', revision], temp)
    await rename(temp, directory)
  } finally {
    await rm(temp, { recursive: true, force: true })
  }
}

async function installEngine(kind, marker) {
  if (!has('git')) throw Error('Install Git from https://git-scm.com/downloads and run this command again.')
  const uv = getUv()
  await checkout('Comfy-Org/ComfyUI', comfyPin, comfy)
  if (kind === 'video') await checkout('city96/ComfyUI-GGUF', ggufPin, join(comfy, 'custom_nodes', 'ComfyUI-GGUF'))
  if (!existsSync(python)) run(uv, ['venv', '--python', '3.12', join(home, 'env')])
  run(uv, ['pip', 'install', '--python', python, '--torch-backend', 'auto', '-r', 'requirements.txt',
    ...(kind === 'video' ? ['-r', 'custom_nodes/ComfyUI-GGUF/requirements.txt'] : [])], comfy)
  await writeFile(marker, 'ready')
}

export async function waitForEngine(child, inspect, delay = 1500, attempts = 120) {
  for (let i = 0; i < attempts; i++) {
    if (child.exitCode !== null || child.signalCode || child.failed) throw Error('ComfyUI stopped. Check the GPU driver and the log above.')
    if (await inspect()) return
    await wait(delay)
  }
  throw Error('ComfyUI could not load this model. Check its log and restart setup.')
}

async function checkPort(port, message) {
  const probe = createServer()
  await new Promise((resolve, reject) => {
    probe.once('error', () => reject(Error('Port ' + port + ' is unavailable. ' + message)))
    probe.listen(port, '127.0.0.1', () => probe.close(resolve))
  })
}

async function prepareStudio() {
  await checkPort(4932, 'Close the running OpenKrea launcher and try again.')
  if (!existsSync(join(runtime, 'node_modules', 'proper-lockfile'))) npm(runtime, 'ci', '--ignore-scripts')
  if (!existsSync(join(root, 'site', 'index.html')) && !existsSync(join(root, 'dist', 'index.html'))) {
    if (!existsSync(join(root, 'node_modules', 'vite'))) npm(root, 'ci', '--ignore-scripts')
    npm(root, 'run', 'build')
  }
}

export function options(args) {
  const check = args.includes('--check')
  const [kind = 'image', provider, ...extra] = args.filter(arg => arg !== '--check')
  if (kind === 'api') {
    const video = extra.at(-1) === '--video'
    if (video) {
      extra.pop()
      if (!['imagineart','fal'].includes(provider)) throw Error('Choose a video provider.')
    }
    const writers = ['openai','openrouter']
    if (writers.includes(provider) && !extra.length)
      return { kind, writer: provider, check, initialPage: '#agent' }
    if (!['imagineart', 'fal', 'replicate', 'odyssey'].includes(provider) || extra.length > 1 || (extra.length && !writers.includes(extra[0])))
      throw Error('Choose a supported provider. Never put a key in the command.')
    return { kind, provider, writer: extra[0], check, initialPage: provider === 'imagineart' ? '#imagineart' : video ? '#video' : '#image' }
  }
  if (provider !== undefined || !['image', 'video'].includes(kind)) throw Error('Choose image or video.')
  return { kind, check, initialPage: kind === 'image' ? '#image' : '#video' }
}

async function setup(args) {
  const { kind, provider, writer, check, initialPage } = options(args)
  if (kind === 'api') {
    if (check) return console.log('OpenKrea · ' + (provider || writer) + ' · private terminal prompt')
    await prepareStudio()
    const { launch } = await import('./launch.mjs')
    await launch({ withProvider: provider, writer, initialPage })
    return
  }
  const marker = join(home, kind + '-' + comfyPin + (kind === 'video' ? '-' + ggufPin : ''))
  const installed = existsSync(marker) && existsSync(python) && existsSync(join(comfy, 'main.py'))
  const files = kind === 'video' ? video.files : image.files
  let remaining = 0
  for (const file of files) {
    const dir = join(comfy, 'models', file.folder)
    const local = await stat(join(dir, file.name)).catch(() => stat(join(dir, '.' + file.sha + '.partial')).catch(() => null))
    remaining += file.size - Math.min(file.size, local?.size ?? 0)
  }
  const hw = await hardware(undefined, homedir())
  const label = plan(kind, hw, remaining, installed)
  console.log(hw.gpu + ' · ' + label + ' · Apache-2.0 · ' + (remaining / 1e9).toFixed(1) + ' GB of model downloads')
  if (check) return
  process.umask(0o077)
  await mkdir(home, { recursive: true })
  const port = 8198
  process.env.COMFYUI_URL = 'http://127.0.0.1:' + port
  process.env.COMFYUI_DIR = comfy
  await checkPort(port, 'Close the other ComfyUI session or connect it in Advanced.')
  await prepareStudio()
  if (!installed) await installEngine(kind, marker)
  const { install } = await import('./models.mjs')
  const { zImage } = await import('./workflows/z-image.mjs')
  const { compactWan, inspectWan } = await import('./workflows/wan.mjs')
  const { inventory } = await import('./adapters/comfyui.mjs')
  const checkpoints = join(comfy, 'models', 'checkpoints')
  await mkdir(checkpoints, { recursive: true })
  let progress = -1
  await install(kind === 'video' ? compactWan : zImage, checkpoints, percent => {
    if (percent !== progress) console.log(label + ' · ' + percent + '%')
    progress = percent
  })
  const child = spawn(python, ['main.py', '--listen', '127.0.0.1', '--port', String(port), '--disable-auto-launch'], { cwd: comfy, stdio: 'inherit' })
  child.once('error', () => { child.failed = true })
  let app
  const stop = () => { child.kill(); app?.stop() }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  child.once('exit', () => app?.stop())
  try {
    await waitForEngine(child, async () => {
      const found = await inventory()
      if (!found.comfy) return false
      const actual = await hardware(found.devices, checkpoints)
      plan(kind, actual, 0, true)
      return kind === 'video' ? (await inspectWan({ ...actual, comfy: true })).ready : found.models.includes(zImage.name)
    })
    const { launch } = await import('./launch.mjs')
    app = await launch({ initialPage })
  } catch (error) { stop(); throw error }
}

if (import.meta.main)
  setup(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 1 })
