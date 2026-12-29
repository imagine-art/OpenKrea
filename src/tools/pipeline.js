import { drawFiltered } from './canvas-filter.js'
import { drawSprite } from '../local/sprite.js'
import { render, looks } from '../art.js'
import { option } from './controls.js'
import { hostedImages, hostedLabel } from './hosted-images.js'
import { liveFrame, printFrame } from './live-frame.js'
import { dimensions, surface } from './references.js'
import { mediaNodes, checkWan, mediaStep, validateMedia } from './graph-media.js'
import { portIssue } from './graph-ports.js'

export const starterGraph = [
  { type: 'input', id: 1, x: 35, y: 150, parents: [] },
  { type: 'print', id: 2, x: 310, y: 150, parents: [[1]], value: 'Cyanotype' },
  { type: 'output', id: 3, x: 585, y: 150, parents: [[2]] },
]

const promptInput = `<label>Prompt<textarea aria-label="Prompt" maxlength="1200" rows="3" placeholder="Describe the image"></textarea></label>`
const promptFields =
  promptInput +
  `<label>Seed<input name="seed" type="number" min="0" max="2147483647" value="1" required></label>`
export const modules = {
  ...mediaNodes,
  hosted: {
    label: 'Hosted image',
    inputs: 0,
    hosted: true,
    fields:
      '<label class="hostedChoice">Paid · Text only<select name="hostedModel" aria-label="Hosted image model">' +
      Object.keys(hostedImages)
        .map((id) => '<option value="' + id + '">' + hostedLabel(id) + '</option>')
        .join('') +
      '</select></label>' +
      promptInput +
      '<button data-fresh disabled>New image on next run</button>',
  },
  sprite: { label: 'Mini Pixel Art', inputs: 0, local: true, fields: promptFields },
  generate: { label: 'Text to image', inputs: 0, local: true, fields: promptFields },
  redraw: {
    label: 'AI redraw',
    inputs: 1,
    local: true,
    fields:
      promptFields +
      '<label>Redraw <input name="strength" type="range" min="5" max="100" value="60"></label>',
  },
  input: { label: 'Image input', inputs: 0, fields: '<button>Choose asset</button>' },
  print: {
    label: 'Print filter',
    inputs: 1,
    fields:
      option('', 'Look', Object.keys(looks)) +
      '<label>Effect<input name="mix" type="range" aria-label="Filter strength" min="0" max="100" value="82"></label>',
  },
  invert: { label: 'Invert', inputs: 1, fields: '' },
  blend: {
    label: 'Blend',
    inputs: 2,
    fields: '<label>Mix<input type="range" aria-label="Mix" min="0" max="100" value="50"></label>',
  },
  tone: {
    label: 'Brightness',
    inputs: 1,
    fields: '<label>Brightness<input type="range" min="0" max="200" value="115"></label>',
  },
  blur: {
    label: 'Blur',
    inputs: 1,
    fields: '<label>Blur<input type="range" min="0" max="40" value="4"></label>',
  },
  saturation: {
    label: 'Saturation',
    inputs: 1,
    fields: '<label>Saturation<input type="range" min="0" max="200" value="125"></label>',
  },
  text: {
    label: 'Text',
    inputs: 0,
    output: 'text',
    fields:
      '<label>Text<textarea aria-label="Caption text" maxlength="180" rows="4">A new chapter</textarea></label>',
  },
  caption: {
    label: 'Caption',
    inputs: 2,
    ports: ['image', 'text'],
    fields:
      '<label>Position<select aria-label="Caption position"><option>Bottom</option><option>Center</option><option>Top</option></select></label>',
  },
  output: { label: 'Image output', inputs: 1, output: null, fields: '<button>Save image</button>' },
}

export const isOutput = (n) => modules[n.type].output === null
export const needsComfy = (n) => modules[n.type].local && n.type !== 'sprite'
export const isGenerator = (n) => !!(modules[n.type].local || modules[n.type].hosted)

export function order(nodes) {
  return orderedNodes(nodes, false)
}

function orderedNodes(nodes, draft) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const fanOut = new Map()
  const result = [],
    visiting = new Set(),
    finished = new Set()
  function visit(node) {
    if (finished.has(node)) return
    if (visiting.has(node))
      throw Error('Cycle at ' + node.type + ' #' + node.id + '. Remove a wire.')
    if (node.parents.length !== modules[node.type].inputs)
      throw Error('Missing port on ' + node.type + ' #' + node.id)
    visiting.add(node)
    for (const [i, ids] of node.parents.entries()) {
      if (ids.length !== 1 || !byId.has(ids[0]))
        throw Error(node.type + ' #' + node.id + ' needs one wire on input ' + (i + 1) + '.')
      const source = byId.get(ids[0])
      const count = (fanOut.get(source.id) || 0) + 1
      fanOut.set(source.id, count)
      const issue = portIssue(modules, source.type, node.type, i, count)
      if (issue) throw Error(issue)
      visit(source)
    }
    visiting.delete(node)
    finished.add(node)
    result.push(node)
  }
  if (draft) {
    // A missing input only invalidates the cards downstream of that input.
    // Complete ancestors are useful even if they have no output card yet.
    for (const node of nodes) {
      try {
        visit(node)
      } catch {
        continue
      }
    }
    return result
  }
  if (!nodes.some(isOutput)) throw Error('Add an image, audio, video or text output.')
  nodes.filter(isOutput).forEach(visit)
  const unused = nodes.find((n) => (isGenerator(n) || modules[n.type].run) && !finished.has(n))
  if (unused) throw Error('Connect node #' + unused.id + ' to a matching output.')
  nodes.forEach(visit)
  return result
}

function addCaption(ctx, text, anchor) {
  ctx.save()
  const width = ctx.canvas.width,
    height = ctx.canvas.height
  const size = Math.max(14, Math.round(width / 25))
  ctx.font = '600 ' + size + 'px sans-serif'
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'center'
  const lines = []
  let line = ''
  for (const char of text) {
    if (char === '\n' || ctx.measureText(line + char).width > width * 0.87) {
      const space = line.lastIndexOf(' ')
      if (char !== '\n' && space > line.length / 2) {
        lines.push(line.slice(0, space))
        line = line.slice(space + 1)
      } else {
        lines.push(line)
        line = ''
      }
    }
    if (char !== '\n') line += char
  }
  if (line) lines.push(line)
  const step = Math.min(size * 1.34, height / (lines.length + 1))
  const box = (lines.length + 1) * step
  const y = anchor === 'Top' ? 0 : anchor === 'Bottom' ? height - box : (height - box) / 2
  ctx.fillStyle = '#000b'
  ctx.fillRect(0, y, width, box)
  ctx.fillStyle = '#fff'
  ctx.font = '600 ' + Math.min(size, step * 0.78) + 'px sans-serif'
  lines.forEach((line, i) => ctx.fillText(line.trim(), width / 2, y + (i + 1) * step))
  ctx.restore()
}

export function processNode(n, inputs, source) {
  if (n.type === 'text') return n.value
  const canvas = document.createElement('canvas')
  // Keep generated pixels at their actual resolution. The sprite workspace and
  // original Image input cards retain their square 1024 px canvas.
  const original = isGenerator(n) && n.type !== 'sprite' && source
  const scale = original ? Math.min(1, 2048 / Math.max(source.width, source.height)) : 1
  canvas.width = original ? Math.max(1, Math.round(source.width * scale)) : inputs[0]?.width || 1024
  canvas.height = original
    ? Math.max(1, Math.round(source.height * scale))
    : inputs[0]?.height || 1024
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (n.type === 'print' && canvas.width !== canvas.height) {
    // Render at 1:1 scale on a square plate, then crop the padding.
    const edge = Math.max(canvas.width, canvas.height)
    const plate = surface(edge, edge)
    plate
      .getContext('2d')
      .drawImage(inputs[0], (edge - canvas.width) / 2, (edge - canvas.height) / 2)
    printFrame(
      plate,
      canvas,
      canvas.width + ':' + canvas.height,
      Math.max(canvas.width, canvas.height),
      n.value,
      (n.mix ?? 82) / 100,
    )
  } else if (n.type === 'print') render(inputs[0], canvas, n.value, (n.mix ?? 82) / 100)
  else {
    const filter =
      n.type === 'tone'
        ? 'brightness(' + Number(n.value) + '%)'
        : n.type === 'blur'
          ? 'blur(' + Number(n.value) + 'px)'
          : n.type === 'saturation'
            ? 'saturate(' + Number(n.value) + '%)'
            : n.type === 'invert'
              ? 'invert(100%)'
              : 'none'
    if (n.type === 'sprite') ctx.imageSmoothingEnabled = false
    drawFiltered(
      ctx,
      filter,
      n.type === 'input' ? liveFrame(source, canvas) : source || inputs[0],
      0,
      0,
      canvas.width,
      canvas.height,
    )
    if (n.type === 'caption') addCaption(ctx, inputs[1], n.value)
    if (n.type === 'blend') {
      ctx.globalAlpha = n.value / 100
      ctx.drawImage(liveFrame(inputs[1], canvas), 0, 0)
    }
  }

  return canvas
}

export function portableGraph(nodes) {
  if (!Array.isArray(nodes) || nodes.length < 2 || nodes.length > 24)
    throw Error('A workflow needs 2–24 nodes.')
  const entries = portableNodes(nodes)
  order(entries)
  return entries
}

// Why a saved draft cannot run yet, or nothing for a complete graph.
export function graphIssue(nodes) {
  try {
    portableGraph(nodes)
  } catch (error) {
    return error.message
  }
}

function portableNodes(nodes) {
  const ids = new Set()
  return nodes.map((n) => {
    const loose = Array.isArray(n.parents) ? n.parents.findIndex((p) => Array.isArray(p) && !p.length) : -1
    if (loose >= 0 && Object.hasOwn(modules, n.type) && Number.isSafeInteger(n.id))
      throw Error('Invalid node or port: ' + n.type + ' #' + n.id + ' needs one wire on input ' + (loose + 1) + '.')
    if (
      !Number.isSafeInteger(n.id) ||
      n.id <= 0 ||
      ids.has(n.id) ||
      typeof n.type !== 'string' ||
      !Object.hasOwn(modules, n.type) ||
      !Array.isArray(n.parents) ||
      n.parents.some((p) => !Array.isArray(p) || p.length !== 1 || !Number.isSafeInteger(p[0]))
    )
      throw Error('Invalid node or port.')
    ids.add(n.id)
    if (![n.x, n.y].every((x) => Number.isFinite(x) && Math.abs(x) < 100000))
      throw Error('Invalid position.')
    const node = { id: n.id, x: n.x, y: n.y, type: n.type, parents: n.parents.map((p) => [...p]) }
    if (Object.hasOwn(mediaNodes, n.type)) validateMedia(node, n)
    else if (isGenerator(n)) {
      if (typeof n.value !== 'string' || !n.value.trim() || n.value.length > 1200)
        throw Error('Enter a prompt up to 1200 characters for node #' + n.id + '.')
      if (modules[n.type].hosted) {
        hostedLabel(n.provider)
        node.provider = n.provider
        node.value = n.value.trim()
        return node
      }
      if (!Number.isInteger(n.seed) || n.seed < 0 || n.seed > 2147483647)
        throw Error('Choose an integer seed from 0 to 2147483647.')
      node.value = n.value
      node.seed = n.seed
      if (n.type === 'redraw') {
        if (!Number.isInteger(n.strength) || n.strength < 5 || n.strength > 100)
          throw Error('Choose a redraw strength from 5 to 100.')
        node.strength = n.strength
      }
    } else if (n.type === 'text') {
      if (typeof n.value !== 'string' || !n.value.trim() || n.value.length > 180)
        throw Error('Add up to 180 characters to the Text card.')
      node.value = n.value.trim()
    } else if (n.type === 'caption') {
      if (!['Top', 'Center', 'Bottom'].includes(n.value)) throw Error('Choose a caption position.')
      node.value = n.value
    } else if (n.type === 'print') {
      if (typeof n.value !== 'string' || !Object.hasOwn(looks, n.value))
        throw Error('Unknown print style.')
      node.value = n.value
      if (n.mix !== undefined) {
        if (!Number.isInteger(n.mix) || n.mix < 0 || n.mix > 100)
          throw Error('Filter strength must be from 0 to 100.')
        node.mix = n.mix
      }
    } else if (['blend', 'tone', 'blur', 'saturation'].includes(n.type)) {
      const max = { blend: 100, tone: 200, blur: 40, saturation: 200 }[n.type]
      if (!Number.isFinite(+n.value) || +n.value < 0 || +n.value > max)
        throw Error('Invalid adjustment.')
      node.value = String(+n.value)
    }
    return node
  })
}

// For saving/replaying previous results only. Running and publishing still
// require a complete graph and a source for every media card.
function draftOrder(entries, sources) {
  if (!Array.isArray(entries) || entries.length > 24 ||
      new Set(entries.map(n => n?.id)).size !== entries.length) return []
  const nodes = []
  for (const entry of entries) {
    if (['input', 'clip', 'recording'].includes(entry?.type) && !sources.get(entry.id)) continue
    try {
      nodes.push(...portableNodes([entry]))
    } catch {
      // An empty prompt or unfinished wire can be saved as part of a draft.
    }
  }
  return orderedNodes(nodes, true)
}

export const projectsKey = 'workflow-projects-v1'
export const releaseKey = 'workflow-apps-v1'

export function promptControls(el, n, cache, discard) {
  el.querySelector('textarea').value = n.value || ''
  if (n.type === 'hosted') {
    el.querySelector('[name=hostedModel]').value = n.provider || 'imagineart'
    const fresh = el.querySelector('[data-fresh]')
    if (!cache) return fresh.remove()
    fresh.onclick = () => {
      cache.delete(n.id)
      fresh.disabled = true
      discard()
    }
  } else {
    el.querySelector('[name=seed]').value = n.seed ?? 1
    if (n.type === 'redraw') el.querySelector('[name=strength]').value = n.strength ?? 60
  }
}

export function readPrompt(el) {
  const value = el.querySelector('textarea').value
  const provider = el.querySelector('[name=hostedModel]')
  if (provider) return { value, provider: provider.value }
  return {
    value,
    seed: el.querySelector('[name=seed]').valueAsNumber,
    strength: el.querySelector('[name=strength]')?.valueAsNumber,
  }
}

function cacheKey(n, checkpoint) {
  return JSON.stringify([
    n.type,
    n.value,
    n.mix,
    n.from,
    n.to,
    n.seed,
    n.strength,
    n.provider,
    needsComfy(n) && checkpoint,
  ])
}

function previewKey(node, checkpoint, saved) {
  // A disconnected runner has no model selected. Keep the checkpoint that
  // made this local result until the user explicitly chooses another one.
  if (!checkpoint && needsComfy(node) && saved?.key) {
    try {
      const model = JSON.parse(saved.key).at(-1)
      if (typeof model === 'string') return cacheKey(node, model)
    } catch {
      // Invalid cache entries never match.
    }
  }
  return cacheKey(node, checkpoint)
}

// Keep model and media outputs only when the source, parameters and every
// upstream result still match. Cheap browser effects are rebuilt on reopen.
export function graphRenders(entries, sources, cache, checkpoint) {
  const saved = new Map()
  const valid = new Set()
  for (const node of draftOrder(entries, sources)) {
    const item = cache.get(node.id)
    if (
      !item ||
      item.key !== previewKey(node, checkpoint, item) ||
      item.source !== sources.get(node.id) ||
      item.inputs?.length !== node.parents.length ||
      node.parents.some(([id], i) => !valid.has(id) || item.inputs[i] !== cache.get(id).value)
    )
      continue
    valid.add(node.id)
    if (isGenerator(node) || modules[node.type].run)
      saved.set(node.id, { key: item.key, value: item.value })
  }
  return saved
}

// Validate every input before queuing the first job. Only explicit Run actions may
// dispatch requests. Browser effects can recompute from a cached generation.
export async function renderGraph({
  entries,
  sources,
  runner,
  cache = new Map(),
  replay,
  signal,
  allowGeneration = false,
  note,
  onUpdate,
  onStep,
}) {
  signal.throwIfAborted()
  let sorted, firstFailure
  try {
    sorted = order(portableGraph(entries))
    if (sorted.some((n) => n.type === 'input' && !sources.get(n.id)))
      throw Error('Choose an image for each input first.')
    if (sorted.some((n) => n.type === 'clip' && !sources.get(n.id)))
      throw Error('Choose a clip on every Video input card.')
    if (sorted.some((n) => n.type === 'recording' && !sources.get(n.id)))
      throw Error('Choose a sound on every Audio input card.')
  } catch (error) {
    if (allowGeneration || !replay?.size) throw error
    sorted = draftOrder(entries, sources)
    firstFailure = error
  }
  const checkpoint = runner.checkpoint()
  if (allowGeneration && sorted.some((n) => n.type === 'wan' && !cache.has(n.id)))
    await checkWan(runner, signal)
  const paid = sorted.filter(
    (n) => n.type === 'hosted' && cache.get(n.id)?.key !== cacheKey(n, checkpoint),
  )
  const paidMedia = sorted.some(n => modules[n.type].paid)
  if (allowGeneration && paidMedia && !runner.hostedReady('fal')) {
    runner.pair('fal')
    throw Error('Connect fal and run again.')
  }
  // Check every required backend before asking to pay for any individual node.
  if (allowGeneration && (paid.length || paidMedia)) {
    const missing = paid.find((n) => !runner.hostedReady(n.provider))
    if (missing) {
      runner.pair(missing.provider)
      throw Error('Connect ' + hostedLabel(missing.provider) + ' and run again.')
    }
    if (sorted.some(needsComfy) && (runner.mode() !== 'comfyui' || !checkpoint)) {
      runner.pair('comfyui')
      throw Error('Choose a local ComfyUI checkpoint before reviewing paid requests.')
    }
  }
  const unavailable = new Set()
  for (const [position, n] of sorted.entries()) {
    signal.throwIfAborted()
    const report = (state) => onStep?.(n, state, position + 1, sorted.length)
    if (n.parents.some(([id]) => unavailable.has(id))) {
      unavailable.add(n.id)
      report('Skipped')
      continue
    }
    try {
      await processStep(n, report)
    } catch (error) {
      if (error.cancelFailed) throw error
      signal.throwIfAborted()
      report('Failed')
      // A cancelled review or failed paid request stops before any later charge.
      // Other independent local branches can finish safely.
      if (allowGeneration
        ? paidMedia || paid.length || (needsComfy(n) && runner.mode() !== 'comfyui')
        : !replay?.size)
        throw error
      firstFailure ??= error
      unavailable.add(n.id)
    }
  }
  if (firstFailure) throw firstFailure
  return sorted.filter(isOutput).map((n) => cache.get(n.id).value)

  async function processStep(n, report) {
    const inputs = n.parents.map(([id]) => cache.get(id).value)
    const source = sources.get(n.id)
    const local = modules[n.type].local
    const previous = cache.get(n.id)
    const restored = replay?.get(n.id)
    const key = allowGeneration ? cacheKey(n, checkpoint) : previewKey(n, checkpoint, restored || previous)
    if (!allowGeneration && restored?.key === key) {
      const value = restored.value
      const canvas = value instanceof HTMLCanvasElement ? value : undefined
      cache.set(n.id, { key, inputs, source, value, canvas })
      onUpdate?.(n.id, value)
      return report('Reused')
    }
    if (
      previous?.key === key &&
      previous.source === source &&
      inputs.every((v, i) => previous.inputs[i] === v)
    )
      return report('Reused')
    report('Running')
    let generated
    if (n.type === 'hosted') {
      if (!allowGeneration)
        throw Error(
          'Run graph to review ' +
            paid.length +
            ' paid image request' +
            (paid.length === 1 ? '' : 's') +
            '.',
        )
      note('Hosted image #' + n.id + ' · ' + hostedLabel(n.provider))
      generated = await runner.hosted({
        provider: n.provider,
        prompt: n.value,
        id: n.id,
        index: paid.indexOf(n) + 1,
        count: paid.length,
        signal,
      })
      signal.throwIfAborted()
    } else if (n.type === 'sprite') {
      if (!allowGeneration)
        throw Error('Run graph for Mini Pixel Art · 16 × 16 in your browser · Up to 36 MB.')
      generated = await drawSprite({
        prompt: n.value,
        seed: n.seed,
        signal,
        onProgress(percent, label) {
          note('Mini Pixel Art · ' + label + ' · ' + percent + '%')
        },
      })
      signal.throwIfAborted()
    } else if (local) {
      if (!allowGeneration) throw Error('Run graph to render with local ComfyUI.')
      if (runner.mode() !== 'comfyui' || !checkpoint || checkpoint !== runner.checkpoint()) {
        runner.pair('comfyui')
        throw Error('Choose a local ComfyUI checkpoint, then run again.')
      }
      note('Rendering ' + modules[n.type].label + ' #' + n.id)
      const edge = runner.localSize()
      const request = { width: edge, height: edge, seed: n.seed, prompt: n.value.trim() }
      if (n.type === 'redraw') {
        if (inputs[0].width !== inputs[0].height)
          Object.assign(
            request,
            dimensions(
              inputs[0].width + ':' + inputs[0].height,
              edge,
              checkpoint === 'Z-Image Turbo' ? 16 : 8,
            ),
          )
        request.image = liveFrame(inputs[0], request).toDataURL()
        request.strength = n.strength / 100
      }
      generated = await runner.local({ ...request, signal })
      signal.throwIfAborted()
    }
    if (modules[n.type].run && !allowGeneration)
      throw Error('Run graph to start ' + modules[n.type].label + '.')
    const value = modules[n.type].paid
      ? await (await import('./graph-queue.js')).paidStep({ n, inputs, runner, signal, note, cache })
      : Object.hasOwn(mediaNodes, n.type)
      ? await mediaStep({ n, inputs, source, runner, signal, note })
      : processNode(n, inputs, generated || source)
    signal.throwIfAborted()
    const canvas = value instanceof HTMLCanvasElement ? value : undefined
    cache.set(n.id, { key, inputs, source, value, canvas })
    if (n.type !== 'text') onUpdate?.(n.id, value)
    report('Done')
  }
}
