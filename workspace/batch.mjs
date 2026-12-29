#!/usr/bin/env node
// Run an exported app over many pictures on this computer, with the studio's own
// renderer. Only steps the browser draws itself: no server, model or provider.
import { Command } from 'commander'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { imageSize } from 'image-size'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { modules, portableGraph, renderGraph } from '../src/tools/pipeline.js'
import { formSchema, validateField } from '../src/tools/app-schema.js'
import { photos } from '../src/photos.js'

const pictures = /\.(png|jpe?g|webp)$/i
const drawn = ['input', 'print', 'invert', 'blend', 'tone', 'blur', 'saturation', 'text', 'caption', 'output']

async function picture(path) {
  const bytes = await readFile(path)
  let size
  try {
    size = imageSize(bytes)
  } catch {
    size = {}
  }
  const { width, height, type } = size
  if (!['png', 'jpg', 'webp'].includes(type) || !width || !height)
    throw Error('Not a PNG, JPEG or WebP picture.')
  if (Math.max(width, height) > 8192 || width * height > 24_000_000)
    throw Error('Larger than 8192 px on a side or 24 megapixels.')
  return loadImage(bytes)
}

// The renderer draws on browser canvases.
function useCanvas() {
  globalThis.HTMLCanvasElement ??= createCanvas(1, 1).constructor
  globalThis.document ??= {
    createElement(tag) {
      if (tag !== 'canvas') throw Error('Unsupported element')
      return createCanvas(1, 1)
    },
  }
}

export async function loadApp(path, settings = []) {
  const app = JSON.parse(await readFile(path, 'utf8'))
  if (app?.format !== 'openkrea-app/1')
    throw Error('Choose an app exported from Apps, in the openkrea-app/1 format.')
  const entries = portableGraph(app.entries)
  const other = entries.find((node) => !drawn.includes(node.type))
  if (other)
    throw Error(
      modules[other.type].label + ' #' + other.id + ' needs a model or the browser. Batch runs filters and captions only.',
    )
  const fields = formSchema(entries, app.form)
  const byId = new Map(entries.map((node) => [node.id, node]))
  const samples = new Map()
  const apply = (field, value) => {
    const checked = validateField(field, value)
    if (field.kind === 'image') samples.set(field.id, value)
    else byId.get(field.id)[field.key] = checked
  }
  // The form's saved answers are what Apps would run.
  for (const field of fields) if (field.kind !== 'output') apply(field, field.initial)
  for (const setting of settings) {
    const [, id, key, value] = /^(\d+)\.(\w+)=([\s\S]*)$/.exec(setting) || []
    const field = fields.find((f) => f.id === Number(id) && f.key === key && f.kind !== 'image' && f.kind !== 'output')
    if (!field) throw Error('Unknown setting ' + setting + '. Run with --list to see them.')
    apply(field, value)
  }
  // Settings are checked again as a whole, with the limits the studio applies.
  return { entries: portableGraph(entries), fields, samples }
}

async function inputFiles(paths) {
  const files = []
  for (const path of paths) {
    if ((await stat(path)).isDirectory()) {
      const names = (await readdir(path)).filter((name) => pictures.test(name)).sort()
      files.push(...names.map((name) => join(path, name)))
    } else files.push(path)
  }
  if (!files.length) throw Error('No PNG, JPEG or WebP pictures to process.')
  return files
}

export async function batch({ app, paths, out, input, use = [], set = [], log = console.log }) {
  useCanvas()
  const { entries, samples } = await loadApp(app, set)
  if (entries.some((node) => node.type === 'caption') && !GlobalFonts.families.length)
    throw Error('Install a font first. Captions would be blank on this computer.')
  const inputs = entries.filter((node) => node.type === 'input').map((node) => node.id)
  const fixed = new Map()
  for (const item of use) {
    const [, id, file] = /^(\d+)=(.+)$/.exec(item) || []
    if (!inputs.includes(Number(id))) throw Error('--use needs an image input ID, such as ' + inputs[0] + '=logo.png.')
    fixed.set(Number(id), file)
  }
  const open = inputs.filter((id) => !fixed.has(id))
  const target = input === undefined ? (open.length === 1 ? open[0] : undefined) : Number(input)
  if (!open.includes(target))
    throw Error('Choose which image input takes each picture with --input ' + open.join(' or ') + '.')
  const sources = new Map()
  for (const id of inputs) {
    if (id === target) continue
    const sample = samples.get(id)
    if (fixed.has(id)) sources.set(id, await picture(fixed.get(id)))
    // Bundled gallery pictures are AVIF and trusted, so they skip the file checks.
    else if (sample) sources.set(id, await loadImage(await readFile(new URL('../public/' + photos[Number(sample)], import.meta.url))))
    else throw Error('Give image input ' + id + ' a picture with --use ' + id + '=file.')
  }
  const files = await inputFiles(paths)
  const outputs = entries.filter((node) => node.type === 'output').map((node) => node.id)
  await mkdir(out, { recursive: true })
  const failed = []
  for (const file of files) {
    try {
      const cache = new Map()
      await renderGraph({
        entries,
        sources: new Map([...sources, [target, await picture(file)]]),
        cache,
        signal: new AbortController().signal,
        allowGeneration: true,
        runner: { checkpoint: () => '' },
        note() {},
      })
      const stem = basename(file, extname(file))
      for (const id of outputs) {
        const name = stem + (outputs.length > 1 ? '-' + id : '') + '.png'
        // Never write over an earlier result or an original.
        await writeFile(join(out, name), cache.get(id).value.toBuffer('image/png'), { flag: 'wx' })
        log(join(out, name))
      }
    } catch (error) {
      const reason = error.code === 'EEXIST' ? 'A result with this name already exists.' : error.message
      failed.push({ file, reason })
      log('Skipped ' + file + ': ' + reason)
    }
  }
  return { done: files.length - failed.length, failed }
}

export function command(log = console.log) {
  const collect = (value, list) => [...list, value]
  return new Command()
    .name('openkrea-batch')
    .description('Run an exported OpenKrea app over pictures on this computer.')
    .argument('<app>', 'app JSON from Apps > Export app')
    .argument('[pictures...]', 'pictures or folders of pictures')
    .option('--out <folder>', 'folder for the PNG results', 'batch-results')
    .option('--input <id>', 'image input that takes each picture, when the app has several')
    .option('--use <id=file>', 'keep one picture on another image input', collect, [])
    .option('--set <id.key=value>', 'change a setting for this run', collect, [])
    .option('--list', 'show the inputs and settings of the app')
    .action(async (app, paths, options) => {
      // npm run starts in the package folder. Keep paths relative to where the person is.
      const from = process.env.npm_lifecycle_event === 'batch' ? process.env.INIT_CWD : process.cwd()
      const here = (path) => resolve(from, path)
      if (options.list) {
        const { fields } = await loadApp(here(app))
        for (const field of fields) {
          if (field.kind === 'output') continue
          if (field.kind === 'image') log('image input ' + field.id + '  ' + field.label)
          else log(field.id + '.' + field.key + '=' + JSON.stringify(field.initial) + '  ' + field.label)
        }
        return
      }
      const result = await batch({
        app: here(app),
        paths: paths.map(here),
        out: here(options.out),
        input: options.input,
        use: options.use.map((item) => item.replace(/=(.+)$/, (_, file) => '=' + here(file))),
        set: options.set,
        log,
      })
      log(result.done + ' done, ' + result.failed.length + ' skipped.')
      if (result.failed.length) process.exitCode = 1
    })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  command()
    .parseAsync()
    .catch((error) => {
      console.error(error.message)
      process.exitCode = 1
    })
}
