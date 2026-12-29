import Drawflow from 'drawflow'
import { get, set, update } from 'idb-keyval'
import { decoratePorts, portIssue, outputType } from './graph-ports.js'
import { portableForm } from './app-schema.js'
import { showText } from './graph-text.js'
import { mediaNodes } from './graph-media.js'
import { resultPlayers, attachMedia, mediaReady } from './graph-files.js'
import './graph-media.css'
import { graphLayout } from './graph-layout.js'
import { graphHistory } from './graph-history.js'
import { studioShortcuts } from './studio-shortcuts.js'
import { archiveProject, draftEntries, draftForm, projectView, readProject } from './graph-history-file.js'
import { runProgress } from './run-progress.js'
import {
  starterGraph,
  modules,
  promptControls,
  readPrompt,
  renderGraph,
  portableGraph,
  processNode,
  releaseKey,
  projectsKey,
} from './pipeline.js'
export { order } from './pipeline.js'
import './graph.css'

export async function graph({
  screen,
  runner,
  flatten,
  assets,
  upload,
  db,
  toast,
  signal,
  go,
  routeData,
  sendPrompt,
  save: download,
  openTool,
  openVideo,
  storeFiles,
  allFiles,
  params,
}) {
  // Drawflow checks the first class name when choosing between pan and node drag.
  screen.innerHTML = `<div class="graphDesk"><div class="parent-drawflow graphCanvas"></div>
   <div class="graphTools"><b>Add node</b></div>
   <div class="graphActions"><button title="Zoom out">−</button><button>Fit</button><button title="Zoom in">+</button>
   <input aria-label="Project name" maxlength="65" value="Untitled workflow"><button>Save graph</button><button>Restore</button><button data-prompts hidden>Prompts</button><button>Run graph</button><button>Save as app</button></div>
   <div role="status"></div></div>`
  const $ = (s) => screen.querySelector(s),
    mount = $('.graphCanvas'),
    flow = new Drawflow(mount)
  const note = (message) => {
    if (!signal.aborted) $('[role=status]').textContent = message
  }
  const node = (id) => $('#node-' + id)
  const nodes = () => Object.values(flow.export().drawflow.Home.data)
  const sources = new Map(),
    cache = new Map()
  const players = resultPlayers({
    db,
    save: download,
    openTool,
    openVideo,
    storeFiles,
    allFiles,
    signal,
    toast,
  })
  flow.start()
  flow.zoom_min = 0.28
  const [minus, fit, plus, save, load, prompts, run, release] =
    screen.querySelectorAll('.graphActions button')
  const title = $('[aria-label="Project name"]')
  const actions = $('.graphActions')
  const undo = document.createElement('button')
  const redo = document.createElement('button')
  const projectFiles = document.createElement('button')
  undo.textContent = 'Undo'
  redo.textContent = 'Redo'
  projectFiles.textContent = 'Project file'
  run.className = 'graphRun'
  title.before(undo, redo)
  studioShortcuts({ signal, undo, redo, save })
  load.after(projectFiles)
  function settings(el) {
    const values = readPrompt(el)
    if (Number.isNaN(values.seed)) values.seed = ''
    return values
  }
  const number = (el) => el.value === '' ? '' : el.valueAsNumber
  const snapshot = () =>
    nodes().map((n) => ({
      id: +n.id,
      x: n.pos_x,
      y: n.pos_y,
      type: n.name,
      ...(modules[n.name].local || modules[n.name].hosted
        ? settings(node(n.id))
        : { value: node(n.id).querySelector('select,input:not([type=file]),textarea')?.value }),
      ...(n.name === 'print' ? { mix: Number(node(n.id).querySelector('[name=mix]').value) } : {}),
      ...(n.name === 'trim'
        ? {
            from: number(node(n.id).querySelector('[name=from]')),
            to: number(node(n.id).querySelector('[name=to]')),
          }
        : {}),
      ...(n.name === 'wan' ? { seed: number(node(n.id).querySelector('[name=seed]')) } : {}),
      parents: Object.values(n.inputs).map((p) => p.connections.map((c) => +c.node)),
    }))
  const progress = runProgress($('.graphDesk'), signal, () => execute(true), node)
  let running = false,
    importing = false,
    preview
  let pendingImages = 0
  function ready() {
    mediaReady(mount)
    if (pendingImages) throw Error('Wait for the selected picture to load.')
  }
  function showResult(id, canvas) {
    const el = node(id)
    if (typeof canvas === 'string') {
      const output = el.classList.contains('graph-textOut')
      showText(el.querySelector('.textSlot'), canvas, output ? download : undefined, sendPrompt)
      flow.updateConnectionNodes('node-' + id)
    } else if (canvas instanceof Blob) {
      const actions = el.matches('.graph-videoOut,.graph-audioOut,.graph-relief')
      players.show(id, el.querySelector('.mediaSlot'), canvas, actions)
      flow.updateConnectionNodes('node-' + id)
    } else {
      canvas.style.aspectRatio = canvas.width + '/' + canvas.height
      el.querySelector('canvas').replaceWith(canvas)
      flow.updateConnectionNodes('node-' + id)
    }
    const fresh = el.querySelector('[data-fresh]')
    if (fresh) fresh.disabled = false
  }
  function invalidateActions() {
    for (const actions of mount.querySelectorAll('.outputActions,.graph-relief .mediaSlot'))
      actions.inert = true
  }
  async function execute(allowGeneration = false, replay) {
    if (running || signal.aborted) return false
    const controls = [mount, $('.graphTools'), $('.graphActions')]
    preview?.abort()
    const current = new AbortController()
    preview = current
    let job = AbortSignal.any([signal, current.signal])
    let failed = false
    try {
      const entries = snapshot()
      invalidateActions()
      if (allowGeneration) {
        running = true
        for (const element of controls) element.inert = true
        job = progress.begin(entries)
      } else progress.clear()
      ready()
      const rendered = await renderGraph({
        entries,
        sources,
        cache,
        replay,
        runner,
        signal: job,
        onStep: (entry, state, index, total) => {
          if (allowGeneration) progress.step(entry, state, index, total)
          if (state === 'Done' || state === 'Reused') {
            const actions = node(entry.id).querySelector('.outputActions,.graph-relief .mediaSlot')
            if (actions) actions.inert = false
          }
          // Undo rebuilds the cards, but reusable results must not be billed again.
          if (state === 'Reused' && entry.type !== 'text' && !node(entry.id).querySelector(
            'canvas[style], .textSlot pre, .mediaSlot :is(audio,video,button)',
          )) showResult(entry.id, cache.get(entry.id).value)
        },
        allowGeneration,
        note,
        onUpdate: showResult,
      })
      if (current.signal.aborted) return false
      const format =
        typeof rendered[0] === 'string'
          ? rendered[0].length + ' characters'
          : rendered[0] instanceof Blob
            ? rendered[0].type
            : rendered[0].width + ' × ' + rendered[0].height
      note('Rendered ' + entries.length + ' nodes · ' + format)
      layout.draw()
      return true
    } catch (e) {
      if (current.signal.aborted) return false
      failed = true
      note(job.aborted && !e.cancelFailed ? 'Stopped. A submitted request may finish on the service.' : e.message)
      return false
    } finally {
      if (allowGeneration) {
        for (const element of controls) element.inert = false
        progress.finish(failed)
        if (!signal.aborted) fit.click()
        running = false
      }
    }
  }
  run.onclick = () => execute(true)
  prompts.onclick = () => {
    const panel = document.createElement('dialog')
    panel.className = 'graphPrompts'
    panel.innerHTML =
      '<h2>Edit prompts</h2><p>Review each model and prompt before running. Applying edits stays in this browser.</p><div></div><div class="row"><button>Cancel</button><button class="primary">Apply edits</button></div>'
    const [cancel, apply] = panel.querySelectorAll('button')
    const changes = []
    for (const entry of snapshot()) {
      const spec = modules[entry.type]
      if (!spec.local && !spec.hosted) continue
      const group = document.createElement('section')
      group.className = 'localPrompt'
      group.innerHTML =
        '<b>#' +
        entry.id +
        ' · ' +
        spec.label +
        (spec.hosted
          ? ' · Paid'
          : entry.type === 'sprite'
            ? ' · Free in browser · 16 × 16 · 36 MB'
            : ' · ComfyUI') +
        '</b>' +
        spec.fields
      promptControls(group, entry)
      panel.querySelector('div').append(group)
      changes.push(() => {
        const el = node(entry.id)
        for (const input of group.querySelectorAll('input,textarea,select')) {
          el.querySelector(input.name ? '[name=' + input.name + ']' : 'textarea').value =
            input.value
        }
      })
    }
    cancel.onclick = () => panel.close()
    apply.onclick = () => {
      changes.forEach((change) => change())
      history.commit()
      panel.close()
      execute()
    }
    panel.addEventListener('close', () => panel.remove(), { once: true })
    screen.append(panel)
    panel.showModal()
  }
  function add(entry, source) {
    const { type, x, y, value } = entry
    const spec = modules[type]
    const id = flow.addNode(
      type,
      spec.inputs,
      outputType(spec) ? 1 : 0,
      x,
      y,
      'graph-' + type,
      {},
      '<div class="graphLabel">' +
        spec.label +
        '<button aria-label="Remove node">×</button></div><canvas></canvas>' +
        spec.fields,
    )
    const el = node(id)
    el.querySelector('.graphLabel button').onclick = () => flow.removeNodeId('node-' + id)
    decoratePorts({ node: el, modules, type, source: +id, nodes, create, wire, screen, note })
    if (spec.local || spec.hosted) {
      prompts.hidden = false
      promptControls(el, { ...entry, id }, cache, () => execute())
    } else if (value != null) el.querySelector('input,select,textarea').value = value
    if (
      ['audio', 'video'].includes(outputType(spec)) ||
      type === 'audioOut' ||
      type === 'videoOut' ||
      type === 'relief'
    ) {
      const slot = document.createElement('div')
      slot.className = 'mediaSlot'
      slot.textContent =
        type === 'relief'
          ? 'Run to export a model'
          : (spec.ports?.[0] === 'audio' && type === 'audioOut') || spec.output === 'audio'
            ? 'Audio preview'
            : 'Video preview'
      for (const event of ['mousedown', 'touchstart'])
        slot.addEventListener(event, (e) => e.stopPropagation(), { signal })
      el.querySelector('canvas').replaceWith(slot)
    }
    if ((outputType(spec) === 'text' && type !== 'text') || type === 'textOut') {
      const slot = document.createElement('div')
      slot.className = 'textSlot'
      slot.textContent = 'Text preview'
      for (const event of ['mousedown', 'touchstart'])
        slot.addEventListener(event, (e) => e.stopPropagation(), { signal })
      el.querySelector('canvas').replaceWith(slot)
    }
    if (type === 'trim') {
      el.querySelector('[name=from]').value = entry.from ?? 0
      el.querySelector('[name=to]').value = entry.to ?? 50
    }
    if (type === 'wan') el.querySelector('[name=seed]').value = entry.seed ?? 1
    if (type === 'print') el.querySelector('[name=mix]').value = entry.mix ?? 82
    for (const field of el.querySelectorAll('textarea,input,select'))
      field.onchange = () => execute()
    if (type === 'recording' || type === 'clip') {
      attachMedia(
        el.querySelector('input'),
        signal,
        (blob) => {
          sources.set(id, blob)
          history.commit()
          players.show(id, el.querySelector('.mediaSlot'), blob, false)
          execute()
        },
        note,
      )
    }
    if (type === 'input') {
      sources.set(id, source || flatten())
      const display = () => el.querySelector('canvas').replaceWith(processNode(entry, [], sources.get(id)))
      display()
      const select = async (src) => {
        pendingImages++
        try {
          const image = new Image()
          image.src = src
          await image.decode()
          if (signal.aborted || !el.isConnected) return
          sources.set(id, image)
          display()
          history.commit()
        } catch {
          return note('Could not open that image. Choose another picture.')
        } finally {
          pendingImages--
        }
        execute()
      }
      const choose = el.querySelector('.drawflow_content_node > button')
      choose.onclick = () => assets(select)
      const imageFile = document.createElement('button')
      imageFile.textContent = 'Upload'
      imageFile.onclick = () => upload(select)
      choose.after(imageFile)
    }
    if (type === 'output') {
      const keepImage = el.querySelector('.drawflow_content_node > button')
      keepImage.onclick = async () => {
        if (!(await execute()) || signal.aborted || !el.isConnected) return
        keepImage.disabled = true
        try {
          const item = {
            id: crypto.randomUUID(),
            src: cache.get(id).canvas.toDataURL(),
            title: 'Graph output',
            kind: 'image',
            created: Date.now(),
          }
          await storeFiles([item, ...allFiles()])
          if (!signal.aborted) go('files')
        } catch {
          note('Could not save the image. Free storage or download the PNG.')
        } finally {
          keepImage.disabled = false
        }
      }
      const png = document.createElement('button')
      png.textContent = 'Download PNG'
      png.onclick = async () => {
        if (!(await execute()) || signal.aborted) return
        cache.get(id).canvas.toBlob(blob => download(blob, 'workflow-' + id + '.png'))
      }
      keepImage.after(png)
    }
    return id
  }
  let loading = false,
    appForm
  const view = () => ({ x: flow.canvas_x, y: flow.canvas_y, zoom: flow.zoom })
  function position({ x, y, zoom }) {
    flow.zoom = flow.zoom_last_value = zoom
    flow.canvas_x = x
    flow.canvas_y = y
    flow.precanvas.style.transform =
      'translate(' + x + 'px,' + y + 'px) scale(' + zoom + ')'
    for (const n of nodes()) flow.updateConnectionNodes('node-' + n.id)
  }
  function open(entries, savedLayout, savedForm, savedView, media = new Map(), replay = false) {
    progress.clear(true)
    loading = true
    try {
      players.clear()
      flow.clear()
      flow.node_selected = flow.connection_selected = null
      prompts.hidden = true
      sources.clear()
      if (!replay) cache.clear()
      // Keep sparse card IDs stable across removals and history playback.
      const ids = new Map()
      for (const entry of entries) {
        flow.nodeId = entry.id
        const id = add(entry, media.get(entry.id))
        ids.set(entry.id, id)
        const local = media.get(entry.id)
        if (local instanceof Blob) {
          sources.set(id, local)
          players.show(id, node(id).querySelector('.mediaSlot'), local, false)
        }
      }
      flow.nodeId = Math.max(0, ...ids.values()) + 1
      for (const n of entries)
        n.parents.forEach(([pid], i) => {
          if (pid) flow.addConnection(ids.get(pid), ids.get(n.id), 'output_1', 'input_' + (i + 1))
        })
      layout.restore(savedLayout, ids)
      appForm = savedForm
      if (savedView) position(savedView)
      else fit.click()
    } finally {
      loading = false
    }
    if (!replay) history.reset()
    execute()
  }
  function wire(source, target, index) {
    flow.addConnection(source, target, 'output_1', 'input_' + (index + 1))
  }
  function create(type) {
    if (nodes().length >= 24) return note('Up to 24 nodes per graph.')
    const items = nodes()
    const x = 35 + (items.length % 3) * 275
    const y = Math.max(
      40,
      ...items
        .filter((n) => Math.abs(n.pos_x - x) < 252)
        .map((n) => n.pos_y + node(n.id).offsetHeight + 45),
    )
    const id = add({ type, x, y })
    fit.click()
    note('Drag between matching ports or use the arrow on a card to connect a step.')
    return id
  }
  const mediaPicker = document.createElement('dialog')
  mediaPicker.className = 'graphMediaPicker'
  mediaPicker.setAttribute('aria-label', 'Media nodes')
  mediaPicker.innerHTML = `<div class="row"><b>Media steps</b><button>Close</button></div>
    <p>Connect matching colors, then choose Run graph.</p>
    <div class="row"><strong>Paid · Requires a fal key</strong><button data-provider>Model setup</button></div>
    <section data-paid aria-label="Paid steps"></section>
    <p>On this device · First use may download 124 MB for Speech, 367 MB for Local writer or 4.6 MB for Find subject. Set up Wan in Video.</p>
    <section data-local aria-label="On this device"></section>`
  mediaPicker.querySelector('button').onclick = () => mediaPicker.close()
  mediaPicker.querySelector('[data-provider]').onclick = () => {
    mediaPicker.close()
    runner.pair('fal')
  }
  screen.append(mediaPicker)
  const mediaButton = document.createElement('button')
  mediaButton.textContent = '+ Media'
  mediaButton.onclick = () => mediaPicker.showModal()
  for (const [type, spec] of Object.entries(modules)) {
    const button = document.createElement('button')
    button.textContent = '+ ' + spec.label
    button.onclick = () => {
      if (mediaPicker.open) mediaPicker.close()
      create(type)
    }
    const container = Object.hasOwn(mediaNodes, type)
      ? mediaPicker.querySelector(spec.paid ? '[data-paid]' : '[data-local]')
      : $('.graphTools')
    container.append(button)
  }
  $('.graphTools').append(mediaButton)
  const layout = graphLayout({ flow, mount, node, tools: $('.graphTools'), fit, note, signal, changed: () => history.commit() })
  flow.on('nodeRemoved', (id) => {
    players.forget(+id)
    sources.delete(+id)
    cache.delete(+id)
    prompts.hidden = !mount.querySelector(
      '.graph-generate,.graph-redraw,.graph-hosted,.graph-sprite',
    )
  })
  flow.on('connectionCreated', ({ output_id, input_id, output_class, input_class }) => {
    if (loading) return
    const src = flow.getNodeFromId(output_id)
    const dest = flow.getNodeFromId(input_id)
    const issue = portIssue(
      modules,
      src.name,
      dest.name,
      Number(input_class.slice(6)) - 1,
      src.outputs[output_class].connections.length,
    )
    if (issue || dest.inputs[input_class].connections.length > 1) {
      flow.removeSingleConnection(output_id, input_id, output_class, input_class)
      note(issue || 'Each input accepts one wire. Remove the current wire first.')
      return
    }
    execute()
  })
  flow.on('connectionRemoved', () => {
    invalidateActions()
    note('Graph changed · Run to validate')
  })
  let projectId = routeData?.id ?? crypto.randomUUID(),
    shared = {}
  function editing() {
    return {
      document: { name: title.value, entries: snapshot(), layout: layout.save(), form: appForm },
      sources: new Map(sources),
      view: view(),
    }
  }
  const history = graphHistory({
    undo, redo, signal, read: editing,
    busy: () => running || importing || loading || pendingImages || !!mount.querySelector('input[type=file]:disabled'),
    restore: ({ document: doc, view, sources }) => {
      title.value = doc.name
      open(doc.entries, doc.layout, doc.form, view, sources, true)
    },
  })
  for (const event of ['nodeCreated', 'nodeMoved', 'nodeRemoved', 'connectionCreated', 'connectionRemoved'])
    flow.on(event, () => { if (!loading) history.commit() })
  for (const scope of [title, mount]) {
    scope.addEventListener('input', history.input, { signal })
    scope.addEventListener('change', history.commit, { signal })
  }
  $('.graphOrganize').addEventListener('click', history.commit, { signal })
  const configure = document.createElement('button')
  configure.textContent = 'App form'
  release.before(configure)
  configure.onclick = async () => {
    try {
      const entries = portableGraph(snapshot())
      const { formBuilder } = await import('./app-builder.js')
      if (signal.aborted) return
      formBuilder({
        screen,
        signal,
        entries,
        form: appForm,
        apply: (form) => {
          appForm = form
          history.commit()
          note('Form applied. Save the project or create an app version.')
        },
      })
    } catch (error) {
      note(error.message)
    }
  }
  release.onclick = async () => {
    release.disabled = true
    try {
      const name = title.value.trim() || 'Untitled workflow'
      const entries = portableGraph(snapshot())
      const app = {
        id: crypto.randomUUID(),
        projectId,
        at: Date.now(),
        name,
        entries,
        form: portableForm(entries, appForm),
      }
      const existing = (await get(releaseKey, db)) || []
      const last = existing
        .filter((a) => a.projectId === app.projectId)
        .reduce((v, a) => Math.max(v, a.version), 0)
      // Keep version numbers monotonic after removal, including across tabs.
      await update(
        'workflow-revision-' + app.projectId,
        (version) => {
          app.version = Math.max(last, version || 0) + 1
          return app.version
        },
        db,
      )
      await update(releaseKey, (apps = []) => [app, ...apps], db)
      toast('Saved a local app without the input images.')
      if (!signal.aborted) go('apps')
    } catch (e) {
      note(e.message)
    } finally {
      release.disabled = false
    }
  }
  function projectRecord() {
    ready()
    const entries = draftEntries(snapshot())
    for (const n of entries) {
      if (n.type === 'input') n.image = processNode(n, [], sources.get(n.id)).toDataURL()
      if (n.type === 'recording' && sources.has(n.id)) n.sound = sources.get(n.id)
      if (n.type === 'clip' && sources.has(n.id)) n.video = sources.get(n.id)
    }
    return {
      ...shared, id: projectId, name: title.value.trim() || 'Untitled workflow', entries,
      form: draftForm(entries, appForm),
      layout: layout.save(), view: view(), at: Date.now(),
    }
  }
  save.onclick = async () => {
    save.disabled = true
    try {
      const project = projectRecord()
      await update(projectsKey, (rows = []) => [project, ...rows.filter((p) => p.id !== project.id)], db)
      await set('graph-v1', project, db)
      toast('Graph saved in this browser.')
    } catch (e) {
      note(e.name === 'QuotaExceededError' ? 'Storage full. Download a project file instead.' : e.message)
    } finally {
      save.disabled = false
    }
  }
  async function restore(saved, file) {
    if (importing || running) return
    if (pendingImages || mount.querySelector('input[type=file]:disabled')) return note('Wait for your media to finish loading.')
    importing = true
    $('.graphDesk').inert = true
    try {
      const record = file ? await readProject(file, signal) : saved || (await get('graph-v1', db))
      const rows = Array.isArray(record) ? record : record?.entries
      if (signal.aborted) return
      if (!rows) return note('Save a graph first.')
      const entries = draftEntries(rows)
      const form = draftForm(entries, record.form)
      const media = new Map()
      for (const entry of rows) {
        if (entry.type === 'input' && entry.image) {
          if (!/^data:image\/(png|webp|jpeg);base64,/.test(entry.image))
            throw Error('Choose a project with local pictures.')
          const image = new Image()
          image.src = entry.image
          await image.decode()
          if (signal.aborted) return
          media.set(entry.id, image)
        }
        if (entry.type === 'clip' && entry.video instanceof Blob) media.set(entry.id, entry.video)
        if (entry.type === 'recording' && entry.sound instanceof Blob) media.set(entry.id, entry.sound)
      }
      projectId = record.id || crypto.randomUUID()
      const { sharedId, sharedRevision, sharedWorkspace } = record
      shared = sharedId ? { sharedId, sharedRevision, sharedWorkspace } : {}
      title.value = (record.name || 'Untitled workflow').slice(0, title.maxLength)
      open(entries, record.layout, form, projectView(record.view), media)
      if (file) toast('Project opened as a new copy. Save it to keep it here.')
    } catch (e) {
      note(e.message)
    } finally {
      importing = false
      if (!signal.aborted) $('.graphDesk').inert = false
    }
  }
  const files = document.createElement('dialog')
  files.className = 'graphPrompts graphArchive'
  files.setAttribute('aria-label', 'Project file')
  files.innerHTML = `<h2>Private project file</h2>
    <p>Keep the steps, media, settings and notes together in a ZIP. Anyone with this file can see them. To share only the steps, use Save as app.</p>
    <p>Opening a ZIP replaces the current edits. Save your work first.</p>
    <input type="file" accept=".zip" aria-label="Project ZIP" hidden>
    <div class="row"><button>Close</button><button>Open ZIP</button><button class="primary">Download ZIP</button></div>`
  screen.append(files)
  const [cancel, choose, pack] = files.querySelectorAll('button')
  const picker = files.querySelector('input')
  projectFiles.onclick = () => files.showModal()
  cancel.onclick = () => files.close()
  choose.onclick = () => picker.click()
  picker.onchange = () => {
    const file = picker.files[0]
    if (!file) return
    picker.value = ''
    files.close()
    restore(null, file)
  }
  pack.onclick = async () => {
    pack.disabled = true
    try {
      const archive = await archiveProject(projectRecord())
      if (!signal.aborted) download(archive, 'workflow.zip')
    } catch (e) {
      note(e.message)
    } finally {
      pack.disabled = false
      files.close()
    }
  }
  minus.onclick = () => flow.zoom_out()
  plus.onclick = () => flow.zoom_in()
  fit.onclick = () => {
    const items = nodes()
    layout.draw()
    const labels = [...mount.querySelectorAll('.graphFrame')]
    const x = Math.min(
      0,
      ...labels.map((el) => el.offsetLeft - 10),
      ...items.map((n) => n.pos_x - 28),
    )
    const y = Math.min(
      0,
      ...labels.map((el) => el.offsetTop - 10),
      ...items.map((n) => n.pos_y - 28),
    )
    const w =
      Math.max(
        300,
        ...labels.map((el) => el.offsetLeft + el.offsetWidth + 10),
        ...items.map((n) => n.pos_x + 244),
      ) - x
    const h =
      Math.max(
        300,
        ...labels.map((el) => el.offsetTop + el.offsetHeight + 10),
        ...items.map((n) => n.pos_y + node(n.id).offsetHeight + 15),
      ) - y
    const top = $('.graphTools').offsetHeight + 28
    const modes = $('.graphModes')
    const side =
      getComputedStyle(modes).position === 'absolute'
        ? modes.getBoundingClientRect().right - mount.getBoundingClientRect().left + 8
        : 0
    const bottom = $('.graphActions').offsetHeight + 70 + ($('.runProgress').hidden ? 0 : 55)
    const zoom = Math.max(
      0.28,
      Math.min(1, (mount.clientWidth - side) / w, (mount.clientHeight - top - bottom) / h),
    )
    position({
      x: (mount.clientWidth + side - w * zoom) / 2 - x * zoom,
      y: top - y * zoom,
      zoom,
    })
  }
  load.onclick = () => restore()
  history.reset()
  if (routeData) await restore(routeData)
  else if (params.get('blank') === '1')
    note('Start with an image input or a generator. Connect steps by dragging between ports.')
  else open(starterGraph)
  if (signal.aborted) return
  const size = () => [mount.clientWidth, mount.clientHeight].join('x')
  let previousSize = size()
  const observer = new ResizeObserver(() => {
    $('.runProgress').style.bottom = actions.offsetHeight + 70 + 'px'
    if (previousSize !== size()) fit.click()
    previousSize = size()
  })
  observer.observe(mount)
  observer.observe($('.graphActions'))
  signal.addEventListener('abort', () => observer.disconnect(), { once: true })
}
