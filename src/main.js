import '@fontsource-variable/inter/index.css'
import './styles.css'
import './shell.css'
import './tools/live-video.css'
import { shell } from './shell.js'
import Konva from 'konva'
import { createStore, getMany, setMany } from 'idb-keyval'
import {
  createIcons,
  FolderOpen,
  Cpu,
  Download,
  Layers,
  Undo2,
  Redo2,
  Trash2,
  ChevronDown,
  Sparkles,
  ArrowLeftToLine,
  Pause,
  Play,
  ImagePlus,
  Keyboard,
  MousePointer2,
  Brush,
  Eraser,
  Circle,
  Triangle,
  Square,
  X,
} from 'lucide'
import { examples, looks } from './art.js'
import { fitFrame, printFrame } from './tools/live-frame.js'
import { canvasSession, readSession } from './tools/live-project.js'
import { setupEngine } from './runner.js'

const $ = (id) => document.getElementById(id)
const icons = {
  FolderOpen,
  Cpu,
  Download,
  Layers,
  Undo2,
  Redo2,
  Trash2,
  ChevronDown,
  Sparkles,
  ArrowLeftToLine,
  Pause,
  Play,
  ImagePlus,
  Keyboard,
  MousePointer2,
  Brush,
  Eraser,
  Circle,
  Triangle,
  Square,
  X,
}
const refreshIcons = () => createIcons({ icons })
function icon(button, name) {
  const i = document.createElement('i')
  i.dataset.lucide = name
  button.replaceChildren(i)
}
let notice
function toast(message) {
  $('toast').textContent = message
  $('toast').hidden = false
  clearTimeout(notice)
  notice = setTimeout(() => ($('toast').hidden = true), 4200)
}
for (const dialog of document.querySelectorAll('dialog')) {
  const close = document.createElement('button')
  close.title = 'Close'
  close.className = 'close'
  icon(close, 'x')
  close.onclick = () => dialog.close()
  dialog.prepend(close)
}
for (const [id, panel] of Object.entries({
  examples: 'samples',
  download: 'exportDialog',
  project: 'projectDialog',
  help: 'shortcuts',
})) {
  $(id).onclick = () => $(panel).showModal()
}
const stage = new Konva.Stage({ container: 'drawing', width: 1024, height: 1024 })
const background = new Konva.Layer({ listening: false }),
  objects = new Konva.Layer(),
  handles = new Konva.Layer()
stage.add(background, objects, handles)
const paper = new Konva.Rect({ width: 1024, height: 1024 })
background.add(paper)
const transform = new Konva.Transformer({
  borderStroke: '#135df1',
  anchorStroke: '#135df1',
  anchorSize: 15,
})
handles.add(transform)
function resize() {
  const size = $('drawing').clientWidth
  if (!size) return
  stage.size({ width: size, height: size })
  stage.scale({ x: size / 1024, y: size / 1024 })
}
new ResizeObserver(resize).observe($('drawing'))
resize()
function flatten(size = 1024) {
  handles.hide()
  try {
    // The canvas backing store truncates fractional dimensions. Guard against a one-pixel loss on narrow layouts.
    return stage.toCanvas({ pixelRatio: (size + 1e-7) / stage.width() })
  } finally {
    handles.show()
  }
}
let previewFrame,
  paused = false,
  pinned = null,
  lastSource = 'draw',
  look = 'Riso',
  output = null,
  engine = 'browser'
function paintPreview(start) {
  if (paused || engine !== 'browser') return
  const source = $('capture').hidden ? flatten() : $('cameraFeed')
  printFrame(source, $('preview'), $('liveAspect').value, source.width, look, +$('mix').value / 100)
  const elapsed = performance.now() - start
  $('previewTime').textContent = elapsed < 1 ? '<1 ms' : Math.round(elapsed) + ' ms'
}
function schedule() {
  if (previewFrame) return
  const start = performance.now()
  previewFrame = requestAnimationFrame(() => {
    previewFrame = 0
    paintPreview(start)
  })
}
$('liveAspect').onchange = () => commit()
// A user can save or send a preview before the next animation frame fires.
// Flush pending canvas changes before any of these actions reads the pixels.
for (const id of ['saveLive', 'enhanceLive', 'animateLive', 'toCanvas', 'freeze'])
  $(id).addEventListener('click', () => {
    if (!previewFrame) return
    cancelAnimationFrame(previewFrame)
    previewFrame = 0
    paintPreview(performance.now())
  }, true)
$('cameraFeed').addEventListener('liveframe', schedule)
$('cameraFeed').addEventListener('sourcechange', () => {
  const source = $('live').dataset.source
  if (source !== lastSource && paused) $('freeze').click()
  lastSource = source
  schedule()
})
function showResult(image, title, remember, recipe) {
  if (remember)
    window.dispatchEvent(
      new CustomEvent('new-image', { detail: { src: image.src, title, recipe } }),
    )
  output = image
  const preview = $('preview')
  preview.width = image.width
  preview.height = image.height
  preview.getContext('2d').drawImage(image, 0, 0)
  $('mode').textContent = 'Generated'
  if (remember && !$('live').hidden) {
    pinned = image.src
    saveWorkspace()
  }
}
function changeEngine(next) {
  engine = next
  $('freeze').hidden = next !== 'browser'
  $('previewTime').hidden = next !== 'browser'
  $('previewTime').title = next === 'browser'
    ? 'Time from edit to browser preview, including the animation frame'
    : 'Time to local result, including the pause after an automatic edit'
  paused = false
  pinned = null
  $('liveAspect').disabled = false
  $('freeze').title = 'Freeze live preview'
  icon($('freeze'), 'pause')
  refreshIcons()
  $('mode').textContent = next === 'browser' ? 'Live filter' : 'Previous preview'
  if (next === 'browser') {
    output = null
    schedule()
  }
  if (!$('live').hidden) saveWorkspace()
}
function chooseLook(name) {
  look = name
  for (const b of $('looks').children) b.setAttribute('aria-pressed', b.textContent === look)
  schedule()
}
for (const [name, colors] of Object.entries(looks)) {
  const b = document.createElement('button'),
    chip = document.createElement('span')
  chip.className = 'chip'
  chip.style.background = 'linear-gradient(130deg,' + colors[0] + ' 48%,' + colors[1] + ' 48%)'
  b.append(chip, name)
  b.onclick = () => {
    chooseLook(name)
    commit()
  }
  $('looks').append(b)
}
function freeze(enabled) {
  paused = enabled
  $('liveAspect').disabled = paused
  $('freeze').title = paused ? 'Resume live preview' : 'Freeze live preview'
  $('mode').textContent = paused ? 'Frozen' : 'Live filter'
  icon($('freeze'), paused ? 'play' : 'pause')
  refreshIcons()
  schedule()
}
$('freeze').onclick = () => {
  freeze(!paused)
  // Never save a camera or screen frame implicitly.
  pinned = paused && $('capture').hidden ? $('preview').toDataURL() : null
  saveWorkspace()
}
const tools = [
  ['select', 'mouse-pointer-2', 'v'],
  ['brush', 'brush', 'b'],
  ['eraser', 'eraser', 'x'],
  ['circle', 'circle', 'c'],
  ['rectangle', 'square', 'r'],
  ['triangle', 'triangle', 't'],
]
let current,
  selected,
  active,
  origin,
  toolOpacity = 1
const displayOpacity = () => ($('liveOpacityValue').value = $('liveOpacity').value + '%')
// Only a local revision ID travels in the drawing. Mesh inputs stay in this browser.
const meshRevision = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id)
const editMesh = document.createElement('button')
editMesh.textContent = 'Edit 3D view'
editMesh.hidden = true
editMesh.onclick = () => {
  const id = selected?.getAttr('meshRevision')
  if (meshRevision(id)) location.hash = '3d?layer=' + id
}
$('liveLayers').append(editMesh)
function layers() {
  editMesh.hidden = !meshRevision(selected?.getAttr('meshRevision'))
  if ($('liveLayers').hidden) return
  const names = { RegularPolygon: 'Triangle', Rect: 'Rectangle', Line: 'Brush' }
  const options = objects.children.map((node, index) => {
    const name =
      node.globalCompositeOperation() === 'destination-out'
        ? 'Eraser'
        : node.getAttr('meshRevision') ? '3D view' : names[node.getClassName()] || node.getClassName()
    return new Option(index + 1 + ' · ' + name, index)
  })
  const list = $('layerList')
  list.replaceChildren(
    new Option(options.length ? 'Select a layer' : 'No layers', ''),
    ...options.reverse(),
  )
  list.value = selected ? selected.zIndex() : ''
  $('backLayer').disabled = !selected || selected.zIndex() === 0
  $('frontLayer').disabled = !selected || selected.zIndex() === options.length - 1
}
$('layersButton').onclick = () => {
  const panel = $('liveLayers')
  panel.hidden = !panel.hidden
  $('layersButton').setAttribute('aria-expanded', String(!panel.hidden))
  layers()
  saveWorkspace()
}
$('layerList').onchange = () => {
  const value = $('layerList').value
  setTool('select')
  if (value !== '') select(objects.children[+value])
  saveWorkspace()
}
for (const [id, method] of [
  ['backLayer', 'moveDown'],
  ['frontLayer', 'moveUp'],
]) {
  $(id).onclick = () => {
    if (selected?.[method]()) commit()
  }
}
$('liveOpacity').oninput = () => {
  displayOpacity()
  const opacity = +$('liveOpacity').value / 100
  if (!selected) toolOpacity = opacity
  else {
    selected.opacity(opacity)
    schedule()
  }
}
$('liveOpacity').onchange = () => {
  if (selected) commit()
  else saveWorkspace()
}
function select(node) {
  selected = node
  $('liveOpacity').value = Math.round((node?.opacity() ?? toolOpacity) * 100)
  displayOpacity()
  layers()
  transform.nodes(node ? [node] : [])
  $('remove').disabled = !node
  const color = node?.fill() || node?.stroke()
  if (color) $('ink').value = color
  $('ink').disabled = node instanceof Konva.Image || node?.globalCompositeOperation() === 'destination-out'
  if (node instanceof Konva.Line) {
    $('size').value = node.strokeWidth()
    $('px').value = $('size').value
  }
}
function setTool(tool) {
  current = tool
  select(null)
  for (const child of objects.children) child.draggable(tool === 'select')
  for (const b of $('toolset').children) b.setAttribute('aria-pressed', b.id === tool)
  $('drawing').style.cursor = tool === 'select' ? 'default' : 'crosshair'
}
for (const [tool, symbol, key] of tools) {
  const b = document.createElement('button')
  b.id = tool
  b.title = tool[0].toUpperCase() + tool.slice(1) + ' (' + key.toUpperCase() + ')'
  icon(b, symbol)
  b.onclick = () => {
    setTool(tool)
    saveWorkspace()
  }
  $('toolset').append(b)
}
setTool('brush')
function position() {
  const p = stage.getPointerPosition()
  return { x: p.x / stage.scaleX(), y: p.y / stage.scaleY() }
}
stage.on('pointerdown', (e) => {
  if (active || e.evt.button > 0) return
  if (current === 'select') {
    if (e.target.getLayer() !== handles) {
      select(e.target === stage ? null : e.target)
      saveWorkspace()
    }
    return
  }
  origin = position()
  const { x, y } = origin,
    fill = $('ink').value
  if (current === 'brush' || current === 'eraser') {
    active = new Konva.Line({
      points: [x, y, x + 0.01, y],
      stroke: fill,
      strokeWidth: +$('size').value,
      lineCap: 'round',
      lineJoin: 'round',
      globalCompositeOperation: current === 'eraser' ? 'destination-out' : 'source-over',
    })
  } else if (current === 'circle') active = new Konva.Circle({ x, y, radius: 45, fill })
  else if (current === 'rectangle') active = new Konva.Rect({ x, y, width: 90, height: 90, fill })
  else active = new Konva.RegularPolygon({ x, y, sides: 3, radius: 55, fill })
  active.opacity(toolOpacity)
  objects.add(active)
  schedule()
})
stage.on('pointermove', () => {
  if (!active) return
  const { x, y } = position(),
    dx = x - origin.x,
    dy = y - origin.y
  if (active instanceof Konva.Line) active.points([...active.points(), x, y])
  else if (active instanceof Konva.Rect)
    active.setAttrs({
      x: Math.min(origin.x, x),
      y: Math.min(origin.y, y),
      width: Math.max(1, Math.abs(dx)),
      height: Math.max(1, Math.abs(dy)),
    })
  else active.radius(Math.max(1, Math.hypot(dx, dy)))
  schedule()
})
function finish() {
  if (active) {
    active = null
    commit()
  }
}
window.addEventListener('pointerup', finish)
window.addEventListener('pointercancel', finish)
objects.on('dragmove transform', schedule)
objects.on('dragend transformend', () => commit())
$('remove').onclick = () => {
  if (selected) {
    selected.destroy()
    select(null)
    commit()
  }
}
$('ink').oninput = () => {
  if (selected && !(selected instanceof Konva.Image)) {
    if (selected.stroke()) selected.stroke($('ink').value)
    else selected.fill($('ink').value)
    schedule()
  }
}
$('paper').oninput = () => {
  paper.fill($('paper').value)
  schedule()
}
$('mix').oninput = schedule
for (const id of ['paper', 'mix']) $(id).onchange = () => commit()
$('ink').onchange = () => selected ? commit() : saveWorkspace()
$('size').oninput = () => {
  $('px').value = $('size').value
  if (selected instanceof Konva.Line) {
    selected.strokeWidth(+$('size').value)
    schedule()
  }
}
$('size').onchange = () => selected instanceof Konva.Line ? commit() : saveWorkspace()
$('size').oninput()
for (const id of ['prompt', 'strength', 'seed']) $(id).addEventListener('change', () => saveWorkspace())
for (const id of ['shuffleSeed', 'soloPreview'])
  $(id).addEventListener('click', () => queueMicrotask(saveWorkspace))

const imageURI = /^data:image\/(png|webp|jpeg);base64,/i
async function decode(src) {
  if (!imageURI.test(src)) throw new Error('Unsupported image format')
  const image = new Image()
  image.src = src
  await image.decode()
  return image
}
// Capture, paid approvals, and automatic redraw are session permissions and
// must never be restored by opening a project.
const controls = ['liveAspect', 'seed', 'strength', 'liveDelay', 'size', 'ink']
function view() {
  return {
    tool: current,
    size: +$('size').value,
    ink: $('ink').value,
    opacity: toolOpacity,
    selected: selected?.zIndex(),
    layers: !$('liveLayers').hidden,
  }
}
function describe() {
  return {
    format: 'openkrea-1',
    settings: {
      ...Object.fromEntries(controls.map((id) => [id, $(id).value])),
      liveSize: $('liveSize').dataset.preferred,
      prompt: $('prompt').value,
    },
    paper: paper.fill(),
    look,
    aspect: $('liveAspect').value,
    view: view(),
    mix: Number($('mix').value),
    nodes: objects.children.map((node) => {
      const { image, draggable, ...attrs } = node.getAttrs()
      const result = { ...attrs, type: node.getClassName() }
      if (image) result.src = image.src
      return result
    }),
  }
}
async function makeNode(item) {
  // Project files can only recreate explicit drawing primitives.
  const { type, fill, stroke, points, data } = item
  const attrs = {}
  for (const key of [
    'x',
    'y',
    'scaleX',
    'scaleY',
    'rotation',
    'skewX',
    'skewY',
    'radius',
    'width',
    'height',
    'strokeWidth',
  ]) {
    if (Number.isFinite(item[key])) attrs[key] = item[key]
  }
  if (Number.isFinite(item.opacity)) attrs.opacity = Math.max(0, Math.min(1, item.opacity))
  if (typeof fill === 'string') attrs.fill = fill
  if (typeof stroke === 'string') attrs.stroke = stroke
  switch (type) {
    case 'Path':
      return new Konva.Path({ ...attrs, data })
    case 'Circle':
      return new Konva.Circle(attrs)
    case 'Rect':
      return new Konva.Rect(attrs)
    case 'RegularPolygon':
      return new Konva.RegularPolygon({ ...attrs, sides: 3 })
    case 'Line':
      return new Konva.Line({
        ...attrs,
        points,
        lineCap: 'round',
        lineJoin: 'round',
        globalCompositeOperation:
          item.globalCompositeOperation === 'destination-out' ? 'destination-out' : 'source-over',
      })
    case 'Image':
      if (meshRevision(item.meshRevision)) attrs.meshRevision = item.meshRevision
      return new Konva.Image({ ...attrs, image: await decode(item.src) })
    default:
      throw new Error('Unsupported project layer')
  }
}
let history = [],
  cursor = -1,
  restoring = 0,
  writes = 0,
  content = 0,
  storedContent = -1,
  store
try {
  store = createStore('openkrea-studio', 'project')
} catch {
  $('saveState').textContent = 'Export to save'
}
function saveWorkspace() {
  if (cursor < 0) return
  const revision = ++writes
  const message = (text) => {
    if (revision === writes) $('saveState').textContent = text
  }
  if (!store) return message('Export to save')
  const workspace = {
    view: view(),
    frame: pinned,
    solo: $('live').classList.contains('solo'),
    target: $('target').value,
    resolution: $('resolution').value,
    prompt: $('prompt').value,
    seed: $('seed').value,
    strength: $('strength').value,
  }
  message('Saving…')
  // A selection or tool change only needs the small workspace record.
  // Write changed drawing data and workspace together in one transaction.
  const version = content
  const entries = [['workspace', workspace]]
  if (storedContent !== version) entries.push(['current', canvasSession(history, cursor)])
  setMany(entries, store)
    .then(() => {
      storedContent = version
      message('Saved locally')
    })
    .catch(() => message('Export to save'))
}
function persist() {
  content++
  layers()
  notifyEdit()
  $('undo').disabled = cursor <= 0
  $('redo').disabled = cursor >= history.length - 1
  saveWorkspace()
}
function commit() {
  restoring++
  const doc = describe()
  history = history.slice(0, cursor + 1)
  history.push(doc)
  if (history.length > 50) history.shift()
  cursor = history.length - 1
  persist()
  schedule()
}
async function restore(doc, at, workspace) {
  if (!doc) return
  const version = ++restoring
  const nodes = await Promise.all(doc.nodes.map(makeNode))
  const frame = workspace?.frame ? await decode(workspace.frame) : null
  if (version !== restoring) return
  select(null)
  const settings = doc.settings
  if (settings && typeof settings === 'object') {
    for (const id of controls) {
      const input = $(id)
      const saved = settings[id]
      if (typeof saved !== 'string') continue
      const before = input.value
      input.value = saved
      if (!input.checkValidity() || !input.value) input.value = before
    }
    if (['512', '1024'].includes(settings.liveSize)) {
      $('liveSize').dataset.preferred = settings.liveSize
      if (settings.liveSize === '512' || !$('liveSize').options[1].disabled)
        $('liveSize').value = settings.liveSize
    }
    if (typeof settings.prompt === 'string') $('prompt').value = settings.prompt.slice(0, 2000)
    $('size').oninput()
  }
  objects.destroyChildren()
  for (const node of nodes) objects.add(node)
  const state = workspace?.view || doc.view
  if (state) {
    if (Number.isFinite(state.opacity)) toolOpacity = Math.min(1, Math.max(0, state.opacity))
    if (Number.isFinite(state.size)) $('size').value = state.size
    $('px').value = $('size').value
    if (/^#[\da-f]{6}$/i.test(state.ink)) $('ink').value = state.ink
    $('liveLayers').hidden = !state.layers
    $('layersButton').setAttribute('aria-expanded', String(!!state.layers))
  }
  setTool(tools.some(([tool]) => tool === state?.tool) ? state.tool : current)
  if (current === 'select' && Number.isInteger(state?.selected) && nodes[state.selected])
    select(nodes[state.selected])
  $('liveAspect').value = ['1:1', '2:3', '3:2'].includes(doc.aspect) ? doc.aspect : '1:1'
  if (workspace) {
    for (const id of ['prompt', 'seed', 'strength', 'target', 'resolution'])
      if (workspace[id] !== undefined) $(id).value = workspace[id]
    $('live').classList.toggle('solo', !!workspace.solo)
    if (frame && engine === 'browser') {
      const preview = $('preview')
      preview.width = frame.width
      preview.height = frame.height
      preview.getContext('2d').drawImage(frame, 0, 0)
      pinned = frame.src
      freeze(true)
    }
  }
  paper.fill(doc.paper)
  $('paper').value = doc.paper
  $('mix').value = doc.mix ?? 90
  chooseLook(Object.hasOwn(looks, doc.look) ? doc.look : 'Riso')
  if (at === undefined) commit()
  else {
    cursor = at
    persist()
  }
}
for (const id of ['liveAspect', 'liveSize', 'prompt', 'seed', 'strength', 'liveDelay', 'size']) {
  $(id).addEventListener('change', () => {
    if ($('live').hidden) return
    if (id === 'liveSize') $('liveSize').dataset.preferred = $('liveSize').value
    commit()
  })
}
$('undo').onclick = () => restore(history[cursor - 1], cursor - 1)
$('redo').onclick = () => restore(history[cursor + 1], cursor + 1)
$('clear').onclick = () => restore({ ...describe(), nodes: [] })
$('blank').onclick = () => {
  $('projectDialog').close()
  restore({ paper: '#ffffff', nodes: [], look: 'Original' })
}
for (const example of examples) {
  const button = document.createElement('button'),
    thumbnail = document.createElement('canvas')
  thumbnail.width = thumbnail.height = 128
  const ctx = thumbnail.getContext('2d')
  ctx.fillStyle = example.paper
  ctx.fillRect(0, 0, 128, 128)
  Promise.all(example.nodes.map(makeNode)).then((nodes) => {
    const group = new Konva.Group()
    for (const node of nodes) group.add(node)
    ctx.drawImage(
      group.toCanvas({ x: 0, y: 0, width: 1024, height: 1024, pixelRatio: 0.125 }),
      0,
      0,
    )
    group.destroy()
  })
  const source = document.createElement('small')
  source.textContent = 'Drawing · ' + example.nodes.length + ' layers'
  const name = document.createElement('span')
  name.textContent = example.name
  button.append(thumbnail, name, source)
  button.onclick = () => {
    $('samples').close()
    if (engine === 'comfyui' || engine === 'stream') {
      $('prompt').value = example.prompt
      $('strength').value = example.strength
      $('strength').dispatchEvent(new Event('input'))
    }
    restore(example)
  }
  $('sampleList').append(button)
}
async function place(src, revision, replaceRevision) {
  const image = await decode(src)
  if (meshRevision(revision) && meshRevision(replaceRevision)) {
    const linked = objects.children.find((node) => node.getAttr('meshRevision') === replaceRevision)
    if (linked) {
      linked.image(image)
      linked.setAttr('meshRevision', revision)
      setTool('select')
      select(linked)
      commit()
      return
    }
  }
  const scale = 1024 / Math.max(image.width, image.height)
  const width = image.width * scale,
    height = image.height * scale
  const node = new Konva.Image({
    image,
    x: (1024 - width) / 2,
    y: (1024 - height) / 2,
    width,
    height,
  })
  if (meshRevision(revision)) {
    node.setAttr('meshRevision', revision)
    if ($('liveLayers').hidden) $('layersButton').click()
  }
  objects.add(node)
  setTool('select')
  select(node)
  commit()
}
$('toCanvas').onclick = () => {
  const frame = $('preview').toDataURL()
  if ($('live').classList.contains('solo')) $('soloPreview').click()
  if ($('live').dataset.source !== 'draw') $('drawSource').click()
  place(frame)
}
$('add').onclick = () => $('imageFile').click()
async function addImage(file) {
  if (!file) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 25 * 1024 ** 2)
    return toast('Choose a PNG, JPEG or WebP below 25 MB.')
  const reader = new FileReader()
  reader.onload = () => place(reader.result).catch(() => toast('Unable to open image.'))
  reader.readAsDataURL(file)
}
$('imageFile').onchange = (e) => {
  addImage(e.target.files[0])
  e.target.value = ''
}
window.addEventListener('dragover', (e) => e.preventDefault())
window.addEventListener('drop', (e) => {
  e.preventDefault()
  if ($('drawing').clientWidth) addImage(e.dataTransfer.files[0])
})
window.addEventListener('paste', (e) => {
  if ($('drawing').clientWidth && !document.querySelector('dialog[open]'))
    addImage(e.clipboardData.files[0])
})
window.addEventListener('keydown', (e) => {
  if (
    !$('drawing').clientWidth ||
    document.querySelector('dialog[open]') ||
    e.target.matches('input,select,textarea')
  )
    return
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z' || key === 'y') {
      e.preventDefault()
      $(e.shiftKey || key === 'y' ? 'redo' : 'undo').click()
    } else if (key === 's') {
      e.preventDefault()
      $('saveProject').click()
    }
    return
  }
  if (key === 'delete' || key === 'backspace') $('remove').click()
  if (key === 'i') $('add').click()
  if (key === 'g') $('toCanvas').click()
  if (key === 'escape') {
    select(null)
    saveWorkspace()
  }
  const tool = tools.find((entry) => entry[2] === key)
  if (tool) $(tool[0]).click()
})
function save(blob, name) {
  if (!blob) return toast('Export failed. Try a smaller size.')
  const a = document.createElement('a')
  a.download = 'openkrea-' + name
  a.href = URL.createObjectURL(blob)
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 10000)
}
$('saveProject').onclick = () => {
  save(new Blob([JSON.stringify(describe())], { type: 'application/json' }), 'project.json')
  $('projectDialog').close()
}
$('openProject').onclick = () => $('projectFile').click()
$('projectFile').onchange = async (e) => {
  const file = e.target.files[0]
  if (!file) return
  e.target.value = ''
  $('projectDialog').close()
  try {
    const doc = JSON.parse(await file.text())
    if (
      doc.format !== 'openkrea-1' ||
      !Array.isArray(doc.nodes) ||
      !/^#[0-9a-f]{6}$/i.test(doc.paper)
    )
      throw Error()
    $('drawSource').click()
    await restore(doc)
  } catch {
    toast('Unable to open this project file.')
  }
}
function exportSize(edge) {
  if ($('target').value === 'source') return { width: edge, height: edge }
  if (engine === 'browser' && !paused && $('capture').hidden) {
    const [width, height] = $('liveAspect').value.split(':').map(Number)
    return fitFrame(width, height, edge)
  }
  const preview = $('preview')
  return fitFrame(preview.width, preview.height, edge)
}
function exportLabels() {
  for (const option of $('resolution').options) {
    const { width, height } = exportSize(+option.value)
    option.textContent = width + ' × ' + height
  }
}
$('target').onchange = () => {
  exportLabels()
  saveWorkspace()
}
$('resolution').onchange = () => saveWorkspace()
$('download').addEventListener('click', exportLabels)
$('savePng').onclick = () => {
  const size = +$('resolution').value,
    target = $('target').value
  const result = document.createElement('canvas')
  Object.assign(result, exportSize(size))
  if (target === 'source') result.getContext('2d').drawImage(flatten(size), 0, 0)
  else if (paused || engine !== 'browser' || !$('capture').hidden)
    result.getContext('2d').drawImage(output || $('preview'), 0, 0, result.width, result.height)
  else printFrame(flatten(size), result, $('liveAspect').value, size, look, +$('mix').value / 100)
  result.toBlob((blob) => save(blob, target + '.png'))
  $('exportDialog').close()
}
const notifyEdit = setupEngine({ $, flatten, toast, decode, showResult, changeEngine })
refreshIcons()
async function init() {
  try {
    const [saved, workspace] = store ? await getMany(['current', 'workspace'], store) : []
    if (!saved) return await restore(examples[0])
    const session = readSession(saved)
    history = session.history
    await restore(history[session.cursor], session.cursor, workspace)
  } catch {
    // Never replace a drawing that failed to load with the example.
    store = undefined
    history = []
    cursor = -1
    toast('Saved canvas unavailable. Open a project file or export your next drawing before leaving.')
    await restore(examples[0])
  }
}
init().then(() => shell({ $, save, toast, flatten, place, resize, runner: notifyEdit }))
