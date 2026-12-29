import { ListFilter, createElement, ArrowLeft, ImageDown, Images } from 'lucide'
import { get, update } from 'idb-keyval'
import { portableForm } from './app-schema.js'
import { attachMedia, resultPlayers, mediaReady } from './graph-files.js'
import './graph-media.css'
import { showText } from './graph-text.js'
import { appInputs } from './app-fields.js'
import { appHistory, deleteHistory } from './app-history.js'
import { graphThumbnail } from './graph-project.js'
import { savePicture } from './file-import.js'
import './app-fields.css'
import { runProgress } from './run-progress.js'
import {
  renderGraph,
  modules,
  promptControls,
  readPrompt,
  isGenerator,
  isOutput,
  needsComfy,
  portableGraph,
  graphIssue,
  projectsKey,
  releaseKey,
} from './pipeline.js'
import { photos } from '../photos.js'
import { render } from '../art.js'

const templates = [
  ['Cool blue print', 'print', 'Cyanotype', 12],
  ['Vintage grain', 'print', 'Riso', 5],
  ['Soft focus', 'blur', '9', 7],
  ['Sunlit color', 'saturation', '146', 14],
  ['Studio negative', 'invert', undefined, 1],
].map(([name, type, value, photo]) => ({
  name,
  photo,
  entries: [
    { id: 1, type: 'input', x: 35, y: 150, parents: [] },
    { id: 2, type, value, x: 310, y: 150, parents: [[1]] },
    { id: 3, type: 'output', x: 585, y: 150, parents: [[2]] },
  ],
}))

templates.unshift(
  {
    name: 'Local prompt study',
    entries: [
      {
        id: 1,
        type: 'generate',
        x: 35,
        y: 45,
        parents: [],
        value: 'Studio still life of a cobalt glass vase with wildflowers, soft evening light',
        seed: 31,
      },
      { id: 2, type: 'print', x: 310, y: 100, parents: [[1]], value: 'Cyanotype' },
      { id: 3, type: 'output', x: 585, y: 100, parents: [[2]] },
    ],
  },
  {
    name: 'Sketch variations',
    photo: 4,
    entries: [
      { id: 1, type: 'input', x: 35, y: 100, parents: [] },
      {
        id: 2,
        type: 'redraw',
        x: 310,
        y: 45,
        parents: [[1]],
        value: 'A soft watercolor sketch with fine ink linework on paper',
        seed: 12,
        strength: 55,
      },
      { id: 3, type: 'output', x: 585, y: 100, parents: [[2]] },
    ],
  },
)

templates.push(
  {
    name: 'Pocket icons',
    entries: [
      {
        id: 1,
        type: 'sprite',
        x: 35,
        y: 45,
        parents: [],
        seed: 7,
        value: 'A red apple with a green leaf',
      },
      { id: 2, type: 'saturation', x: 310, y: 100, parents: [[1]], value: '135' },
      { id: 3, type: 'output', x: 585, y: 100, parents: [[2]] },
    ],
  },
  {
    name: 'Botanical variations',
    entries: [
      {
        id: 1,
        type: 'generate',
        x: 35,
        y: 45,
        parents: [],
        seed: 72,
        value: 'A tiny blue wildflower in a terracotta pot on a sunlit studio table',
      },
      { id: 2, type: 'tone', x: 310, y: 100, parents: [[1]], value: '112' },
      {
        id: 3,
        type: 'redraw',
        x: 585,
        y: 45,
        parents: [[2]],
        seed: 82,
        strength: 62,
        value: 'An ink and watercolor botanical illustration on off-white textured paper',
      },
      { id: 4, type: 'output', x: 860, y: 100, parents: [[3]] },
    ],
  },
  {
    name: 'Hosted print',
    entries: [
      {
        id: 1,
        type: 'hosted',
        provider: 'fal',
        value: 'Sunlit lemon branches in a ceramic vase on a linen tablecloth',
        x: 35,
        y: 50,
        parents: [],
      },
      { id: 2, type: 'print', value: 'Riso', x: 310, y: 100, parents: [[1]] },
      { id: 3, type: 'output', x: 585, y: 100, parents: [[2]] },
    ],
  },
  {
    name: 'Provider comparison',
    entries: ['replicate', 'imagineart'].flatMap((provider, i) => [
      {
        id: 1 + i * 2,
        type: 'hosted',
        provider,
        value: 'A mountain observatory under a dark sky full of stars',
        x: 45,
        y: 35 + i * 485,
        parents: [],
      },
      { id: 2 + i * 2, type: 'output', x: 365, y: 100 + i * 485, parents: [[1 + i * 2]] },
    ]),
  },
)
// Supply fresh forms using the same portable node settings as exported apps.
// They never enter the user's version history unless explicitly saved in Graph.
function scope(row) {
  if (row.entries.some((entry) => modules[entry.type].paid)) return 'Paid media'
  if (row.entries.some((entry) => modules[entry.type].hosted)) return 'Paid images'
  if (row.entries.some(needsComfy)) return 'ComfyUI'
  if (row.entries.some((entry) => entry.type === 'wan')) return 'Local video'
  if (row.entries.some((entry) => entry.type === 'sprite')) return 'Pixel art'
  return 'Browser effects'
}
const starters = templates
  .filter((row) => scope(row) !== 'Paid images')
  .map((row) => ({
    ...row,
    starter: true,
    id: row.name.toLowerCase().replaceAll(' ', '-'),
    version: 1,
  }))
  .sort((a, b) => Number(a.entries.some(needsComfy)) - Number(b.entries.some(needsComfy)))
// Examples open the actual pictured source, independent of the user's canvas.
async function loadExample(row, preview, signal) {
  const photo = new Image()
  photo.src = photos[row.photo]
  await photo.decode()
  if (signal.aborted || !preview.isConnected) return
  const side = Math.min(photo.naturalWidth, photo.naturalHeight)
  const crop = document.createElement('canvas')
  crop.width = crop.height = 1024
  crop
    .getContext('2d')
    .drawImage(
      photo,
      (photo.naturalWidth - side) / 2,
      (photo.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      1024,
      1024,
    )
  const output = document.createElement('canvas')
  output.width = output.height = 240
  render(crop, output, row.entries[1].value, 0.82)
  preview.src = output.toDataURL()
  return {
    ...row,
    entries: row.entries.map((entry) =>
      entry.type === 'input' ? { ...entry, image: crop.toDataURL() } : entry,
    ),
  }
}

export async function projectTabs(ctx, host) {
  const { db, signal, openTool, go, params } = ctx
  const views = {
    projects: ['My graphs', 'Find a graph'],
    apps: ['Run apps', 'Find an app'],
    examples: ['Demos', 'Find a demo'],
    templates: ['Starters', 'Find a starter'],
  }
  const requested = params.get('tab')
  const selected = Object.hasOwn(views, requested) ? requested : 'projects'
  const hint = views[selected][1]
  host.innerHTML = `<div class="nodeLibraryTools">
    <div class="nodeTabs" role="group" aria-label="Workflow library"></div>
    <div class="nodeSearch">
      <input type="search" aria-label="${hint}" placeholder="${hint}">
      <select aria-label="Sort workflows">
        <option value="recent">Last updated</option>
        <option value="name">Name A–Z</option>
        <option value="size">Most nodes</option>
      </select>
      <button type="button" aria-label="Filter workflows" aria-expanded="false" aria-controls="workflowScope"></button>
    </div></div>
    <div id="workflowScope" hidden></div>
    <div role="status" class="workflowMatches"></div>
    <div class="nodeTiles"></div>`
  const tabs = host.querySelector('.nodeTabs')
  const search = host.querySelector('input')
  const sort = host.querySelector('select')
  const filters = host.querySelector('#workflowScope')
  const toggle = host.querySelector('.nodeSearch button')
  toggle.append(createElement(ListFilter))
  toggle.onclick = () => {
    filters.hidden = !filters.hidden
    toggle.setAttribute('aria-expanded', String(!filters.hidden))
  }
  const status = host.querySelector('[role=status]')
  const grid = host.querySelector('.nodeTiles')
  for (const [id, [name]] of Object.entries(views)) {
    const tab = document.createElement('button')
    tab.textContent = name
    tab.setAttribute('aria-pressed', id === selected)
    tab.onclick = () => go('nodes?tab=' + id)
    tabs.append(tab)
  }
  for (const [name, route] of [['Shared projects', 'workspace?tab=projects'], ['Plan with agent', 'agent?plan=1']]) {
    const tab = document.createElement('button')
    tab.textContent = name
    tab.onclick = () => go(route)
    tabs.append(tab)
  }
  const projects = selected === 'projects'
  const apps = selected === 'apps'
  const rows = projects
    ? (await get(projectsKey, db)) || []
    : apps
      ? [...((await get(releaseKey, db)) || []), ...starters]
      : selected === 'examples'
        ? templates.slice(2, 4)
        : templates
  if (signal.aborted || !host.isConnected) return
  const scopes = new Set(rows.map(scope))
  if (apps) {
    scopes.add('My apps')
    scopes.add('Starter apps')
  }
  let group = 'All'
  for (const label of ['All', ...scopes]) {
    const filter = document.createElement('button')
    filter.textContent = label
    filter.setAttribute('aria-pressed', String(label === group))
    filter.onclick = () => {
      group = label
      for (const option of filters.children)
        option.setAttribute('aria-pressed', String(option === filter))
      toggle.classList.toggle('isFiltered', group !== 'All')
      display()
    }
    filters.append(filter)
  }
  function match(row) {
    if (group === 'My apps') return !row.starter
    if (group === 'Starter apps') return row.starter
    return group === 'All' || scope(row) === group
  }
  function display() {
    const term = search.value.trim().toLowerCase()
    grid.replaceChildren()
    const filtered = rows.filter((row) => match(row) && row.name.toLowerCase().includes(term))
    filtered.sort((a, b) => {
      if (sort.value === 'name') return a.name.localeCompare(b.name)
      if (sort.value === 'size') return b.entries.length - a.entries.length
      return (b.at || 0) - (a.at || 0)
    })
    status.textContent = filtered.length
      ? filtered.length + ' of ' + rows.length
      : term || group !== 'All'
        ? 'No matches'
        : 'No saved projects yet'
    status.classList.toggle('searchActive', Boolean(term) || group !== 'All')
    function action(label, route, id) {
      const tile = document.createElement('button')
      tile.className = 'newWorkflowTile'
      tile.textContent = label
      if (id) tile.id = id
      tile.onclick = () => go(route)
      grid.append(tile)
    }
    if (!term && projects) {
      action('+ New graph', 'graph', 'freeform')
      action('Quick filters', 'nodes?tab=filters', 'quickFilters')
    }
    if (selected === 'templates' && !term && group === 'All' && sort.value === 'recent') {
      const blank = document.createElement('a')
      blank.href = '#graph?blank=1'
      blank.className = 'emptyGraph'
      blank.innerHTML =
        '<span aria-hidden="true">+</span><b>Blank graph</b><small>Choose your own steps</small>'
      grid.append(blank)
    }
    for (const row of filtered) {
      const el = document.createElement('button')
      el.innerHTML = '<img alt=""><b></b><small></small>'
      el.querySelector('img').src =
        row.entries.find((e) => e.image)?.image || photos[row.photo] || graphThumbnail(row.entries)
      el.querySelector('b').textContent = row.name
      if (apps) {
        const badge = document.createElement('span')
        badge.textContent = row.starter ? 'Starter' : 'Saved'
        el.append(badge)
      }
      el.querySelector('small').textContent =
        row.entries.length +
        ' nodes' +
        (projects && graphIssue(row.entries) ? ' · Draft' : '') +
        (row.version && !row.starter ? ' · v' + row.version : '') +
        (scope(row) === 'Paid media' ? ' · Paid media' : '') +
        (scope(row) === 'Browser effects' ? ' · On device' : '') +
        (row.entries.some(needsComfy) ? ' · ComfyUI' : '') +
        (row.entries.some((n) => n.type === 'wan') ? ' · Local video · Wan' : '') +
        (row.entries.some((n) => n.type === 'sprite') ? ' · Free pixel art · 36 MB' : '') +
        (row.entries.some((n) => modules[n.type].hosted) ? ' · Paid images' : '')
      el.onclick = () => {
        if (row.starter) return go('apps?starter=' + row.id)
        openTool(apps ? 'apps' : 'graph', row)
      }
      grid.append(el)
      if (selected === 'examples') {
        const description = document.createElement('small')
        description.textContent =
          row.entries[1].value === 'Cyanotype'
            ? 'Turn a portrait into a blue and white sun print.'
            : 'Mix color with a split-ink print to give a photograph a grainy finish.'
        el.querySelector('small').before(description)
        el.querySelector('small:last-child').textContent = 'OpenKrea · ' + row.entries.length + ' nodes'
        el.disabled = true
        loadExample(row, el.querySelector('img'), signal)
          .then((example) => {
            if (!example) return
            el.onclick = () => openTool('graph', example)
            el.disabled = false
          })
          .catch(() => {
            el.querySelector('small').textContent = 'Example unavailable'
          })
      }
    }
    if (apps && !term && group === 'All') action('Open app library →', 'apps')
  }
  sort.onchange = search.oninput = display
  display()
}

export async function apps(ctx) {
  const {
    db,
    screen,
    openTool,
    runner,
    openAsset,
    routeData,
    save,
    assets,
    upload,
    signal,
    toast,
  } = ctx
  screen.innerHTML = `<div class="library appLibrary"><a class="appBack" href="#nodes?tab=apps">Browse apps</a><h1>Apps</h1><div class="row"><select aria-label="App version"></select><button data-sort>Sort apps · Newest</button><button data-edit>Edit a copy</button><button data-export>Export app</button><button data-import>Import app</button><button data-delete>Delete</button><input hidden type="file" accept=".json"></div><p class="appLocked"></p><div class="appRun"></div><section data-app-history></section></div>`
  const $ = (s) => screen.querySelector(s),
    picker = $('[aria-label="App version"]'),
    sort = $('[data-sort]'),
    panel = $('.appRun')
  $('.appBack').prepend(createElement(ArrowLeft))
  let current,
    sortIndex = 0
  const populate = async (id) => {
    const saved = (await get(releaseKey, db)) || []
    if (signal.aborted) return
    const chosen = starters.find((row) => row.id === ctx.params.get('starter'))
    const rows = chosen || !saved.length ? [...saved, ...starters] : saved
    const compare = [
      null,
      (a, b) => (a.at || 0) - (b.at || 0),
      (a, b) => a.name.localeCompare(b.name),
      (a, b) => b.version - a.version,
    ][sortIndex]
    if (compare) rows.sort(compare)
    picker.replaceChildren()
    for (const row of rows)
      picker.add(new Option(row.name + (row.starter ? ' · Starter' : ' · v' + row.version), row.id))
    const initial = id || chosen?.id
    if (initial && rows.some((r) => r.id === initial)) picker.value = initial
    picker.onchange = () => {
      current = rows.find((r) => r.id === picker.value)
      $('[data-delete]').disabled = Boolean(current.starter)
      run(current)
    }
    if (current?.id !== picker.value) picker.onchange()
  }
  sort.onclick = () => {
    sortIndex = (sortIndex + 1) % 4
    sort.textContent = 'Sort apps · ' + ['Newest', 'Oldest', 'Name', 'Version'][sortIndex]
    populate(current?.id).catch(() => toast('Could not sort apps. Reopen the app library and try again.'))
  }
  $('[data-edit]').onclick = () =>
    openTool('graph', {
      name: current.name + ' copy',
      entries: current.entries,
      form: current.form,
    })
  $('[data-export]').onclick = () => {
    try {
      const content = JSON.stringify({
        format: 'openkrea-app/1',
        name: current.name,
        entries: portableGraph(current.entries),
        form: portableForm(current.entries, current.form, { strict: true }),
      })
      save(new Blob([content], { type: 'application/json' }), 'openkrea-app.json')
    } catch (error) {
      toast('Could not export this app. ' + error.message)
    }
  }
  $('[data-delete]').onclick = async () => {
    if (current.starter || !confirm('Delete this local app version?')) return
    const id = current.id
    try {
      await update(releaseKey, (rows) => rows.filter((r) => r.id !== id), db)
    } catch {
      return toast('This version could not be deleted. Reopen the app library and try again.')
    }
    await deleteHistory(id, db).catch(() => toast('Version deleted. Its run history could not be cleared.'))
    await populate().catch(() => toast('Version deleted. Reload the page to refresh the app list.'))
  }
  $('[data-import]').onclick = () => $('[type=file]').click()
  $('[type=file]').onchange = async (e) => {
    const file = e.target.files[0]
    e.target.value = ''
    if (!file) return
    try {
      if (file.size > 64000) throw Error('App file too large.')
      const app = JSON.parse(await file.text())
      if (app.format !== 'openkrea-app/1' || typeof app.name !== 'string' || !app.name.trim())
        throw Error('Use an OpenKrea app file.')
      const item = {
        id: crypto.randomUUID(),
        name: app.name.trim().slice(0, 65),
        version: 1,
        entries: portableGraph(app.entries),
        at: Date.now(),
      }
      item.form = portableForm(item.entries, app.form, { strict: true })
      await update(releaseKey, (rows = []) => [item, ...rows], db)
      await populate(item.id).catch(() => toast('App imported. Reload the page to refresh the list.'))
    } catch (e) {
      toast(e.message)
    }
  }
  const players = resultPlayers(ctx)
  function run(row) {
    players.clear()
    panel.innerHTML =
      '<div class="appInputs"><h2>Inputs</h2><button class="primary" data-run>Run app</button></div><div class="appOutput"><p>Choose your inputs and run the app to see the results.</p></div>'
    const cache = new Map(),
      inputs = new Map(),
      button = $('[data-run]'),
      result = $('.appOutput')
    const progress = runProgress(panel, signal, () => button.click())
    panel.prepend(panel.querySelector('.runProgress'))
    $('.appLibrary h1').textContent = row.name
    $('.appLocked').textContent =
      (row.starter ? 'Starter' : 'Locked version ' + row.version) +
      ' · ' +
      scope(row) +
      ' · Edit a copy to change the workflow.'
    const history = appHistory({
      id: row.id,
      version: row.version,
      db,
      container: $('[data-app-history]'),
      signal,
      toast,
    })
    const fields = new Map()
    const pendingImages = new Set()
    const changed = () => {
      if (!result.querySelector('.appRendered') || result.querySelector('[data-earlier]')) return
      const notice = document.createElement('p')
      notice.dataset.earlier = ''
      notice.textContent = 'These results are from the previous run. Run the app again to apply your changes.'
      result.prepend(notice)
    }
    $('.appInputs').oninput = changed
    // A workflow with text or media settings should remain editable even when
    // its author accepted the default form or imported an older portable file.
    const defaultFields =
      !row.starter && row.entries.some((n) => n.type === 'text' || modules[n.type].choices)
    const custom =
      row.form || defaultFields
        ? appInputs({ row, inputs, assets, upload, signal, button, toast, cache, fields })
        : null
    if (!custom) {
      for (const [index, n] of row.entries.filter((n) => n.type === 'input').entries()) {
        const group = document.createElement('div')
        group.innerHTML =
          '<b>Image ' +
          (index + 1) +
          '</b><img hidden alt="Selected image"><div class="row"><button>Select asset</button><button>Upload</button></div>'
        const img = group.querySelector('img')
        let revision = 0
        const select = async (src) => {
          const current = ++revision
          const selected = new Image()
          selected.src = src
          pendingImages.add(n.id)
          try {
            await selected.decode()
          } catch {
            if (current === revision && group.isConnected) toast('Could not read this picture. Try another image.')
            return
          } finally {
            if (current === revision) pendingImages.delete(n.id)
          }
          if (signal.aborted || current !== revision || !group.isConnected) return
          img.src = src
          img.hidden = false
          inputs.set(n.id, selected)
          changed()
        }
        const [pick, add] = group.querySelectorAll('button')
        pick.onclick = () => assets(select)
        add.onclick = () => upload(select)
        if (row.starter && photos[row.photo]) {
          const sample = document.createElement('button')
          sample.className = 'appSample'
          sample.textContent = 'Use example'
          sample.style.backgroundImage =
            'linear-gradient(0deg,#0d192b99,transparent),url(' + photos[row.photo] + ')'
          sample.onclick = () => select(photos[row.photo])
          img.before(sample)
        }
        button.before(group)
      }
      for (const n of row.entries.filter(isGenerator)) {
        const group = document.createElement('div')
        group.className = 'localPrompt'
        group.innerHTML =
          '<b>#' +
          n.id +
          ' · ' +
          modules[n.type].label +
          (modules[n.type].hosted
            ? ' · Paid'
            : n.type === 'sprite'
              ? ' · Browser · 16 × 16 · 36 MB'
              : ' · local ComfyUI') +
          '</b>' +
          modules[n.type].fields
        promptControls(
          group,
          n,
          cache,
          () => (result.textContent = 'Run app to review a new paid request.'),
        )
        button.before(group)
        fields.set(n.id, group)
      }
    }
    for (const n of row.entries.filter((n) => n.type === 'recording' || n.type === 'clip')) {
      const group = document.createElement('div')
      group.className = 'localPrompt'
      group.innerHTML =
        '<b>' +
        modules[n.type].label +
        ' #' +
        n.id +
        '</b>' +
        modules[n.type].fields +
        '<div class="mediaSlot"></div>'
      attachMedia(
        group.querySelector('input'),
        signal,
        (blob) => {
          inputs.set(n.id, blob)
          players.show(n.id, group.querySelector('.mediaSlot'), blob, false)
        },
        toast,
      )
      button.before(group)
    }
    if (
      row.entries.some((n) => ['wan', 'narration', 'upscale', 'subject', 'writer'].includes(n.type))
    ) {
      const warning = document.createElement('small')
      warning.textContent = [
        row.entries.some((n) => n.type === 'wan')
          ? 'Set up Wan in Video → Local video before running.'
          : '',
        row.entries.some((n) => n.type === 'writer')
          ? 'The local writer asks before a 367 MB first use.'
          : '',
        row.entries.some((n) => n.type === 'subject')
          ? 'Find subject may download 4.6 MB on first use.'
          : '',
        row.entries.some((n) => n.type === 'narration')
          ? 'Speech may download 124 MB on first use.'
          : '',
        row.entries.some((n) => n.type === 'upscale') ? 'RDN uses the bundled 2× upscaler.' : '',
      ]
        .filter(Boolean)
        .join(' ')
      button.before(warning)
    }
    if (row.entries.some(n => modules[n.type].paid)) {
      const warning = document.createElement('p')
      warning.className = 'providerWarning'
      warning.textContent = 'Paid media steps require a fal key. Review the rate and confirm permission before sending connected media.'
      button.before(warning)
    }
    const paid = row.entries.filter((n) => modules[n.type].hosted).length
    result.setAttribute('aria-live', 'polite')
    if (paid) {
      const warning = document.createElement('p')
      warning.className = 'providerWarning'
      warning.textContent =
        paid +
        ' hosted image ' +
        (paid === 1 ? 'node' : 'nodes') +
        '. Each new image requires a provider key. Review the prompt before confirming each paid request. Unchanged image requests reuse this session’s results.'
      const rates = document.createElement('a')
      rates.href = '#rates?kind=image'
      rates.target = '_blank'
      rates.rel = 'noopener noreferrer'
      rates.textContent = 'Compare image rates ↗'
      warning.append(' ', rates)
      button.before(warning)
      result.textContent =
        'Review your prompts, then run the app. Edits do not change the saved version.'
    } else if (row.entries.some((n) => n.type === 'sprite') && !row.entries.some(needsComfy)) {
      result.textContent =
        'Run app makes a small pixel image in this browser. The first run may download 36 MB. Use up to 12 English words.'
    } else if (row.entries.some(needsComfy))
      result.textContent =
        'Run app sends the displayed prompts and connected images to local ComfyUI. Edits apply to this run only.'
    const intro = document.createElement('div')
    intro.className = 'appPreview'
    const heading = document.createElement('h2')
    heading.textContent = 'Results'
    const empty = document.createElement('p')
    empty.textContent = result.textContent
    intro.append(createElement(Images), heading, empty)
    result.replaceChildren(intro)
    const outputs =
      custom?.outputs ||
      row.entries.filter(isOutput).map((n) => ({
        id: n.id,
        label: (n.type === 'output' ? 'Output' : modules[n.type].label) + ' #' + n.id,
      }))
    function showOutput(id, canvas) {
      const index = outputs.findIndex((n) => n.id === id)
      if (index < 0) return
      const wrap = document.createElement('section')
      wrap.className = 'appRendered'
      wrap.dataset.order = String(index)
      const heading = document.createElement('h2')
      heading.textContent = outputs[index].label
      wrap.append(heading)
      if (outputs[index].description) {
        const note = document.createElement('small')
        note.textContent = outputs[index].description
        wrap.append(note)
      }
      if (typeof canvas === 'string') {
        const slot = document.createElement('div')
        slot.className = 'textSlot'
        showText(slot, canvas, save, ctx.sendPrompt)
        wrap.append(slot)
      } else if (canvas instanceof Blob) {
        const slot = document.createElement('div')
        slot.className = 'mediaSlot'
        players.show(id, slot, canvas)
        wrap.append(slot)
      } else {
        canvas.setAttribute('aria-label', heading.textContent)
        const actions = document.createElement('div')
        actions.className = 'row'
        actions.innerHTML =
          '<button>Save to Files</button><button>Enhance</button><button>Use in Image</button>'
        const [store, enhance, image] = actions.children
        const download = document.createElement('button')
        download.append(createElement(ImageDown), 'Download PNG')
        download.onclick = () => canvas.toBlob((blob) =>
          blob ? save(blob, 'app-output-' + id + '.png') : toast('Could not make a PNG. Try a smaller picture.'))
        actions.append(download)
        store.onclick = async () => {
          store.disabled = true
          try {
            await savePicture(ctx, canvas, row.name + ' · v' + row.version)
            toast('Saved in Files.')
          } catch (error) {
            toast(error.message)
          } finally {
            store.disabled = false
          }
        }
        enhance.onclick = () => openAsset('enhancer', canvas.toDataURL())
        image.onclick = () => openAsset('image', canvas.toDataURL())

        wrap.append(canvas, actions)
      }
      const next = [...result.querySelectorAll('.appRendered')].find(
        (el) => Number(el.dataset.order) > index,
      )
      result.insertBefore(wrap, next || null)
    }
    button.onclick = async () => {
      if (pendingImages.size) return toast('Wait for pictures to load, then run again.')
      const message = document.createElement('p')
      for (const output of outputs) players.forget(output.id)
      result.replaceChildren(message)
      const note = (text) => (message.textContent = text)
      const started = performance.now()
      const controls = [$('.appLibrary > .row'), $('.appInputs'), result, $('[data-app-history]')]
      const job = progress.begin(row.entries)
      for (const element of controls) element.inert = true
      let failed = false
      try {
        mediaReady($('.appInputs'))
        const entries = custom
          ? await custom.read()
          : row.entries.map((n) =>
              fields.has(n.id) ? { ...n, ...readPrompt(fields.get(n.id)) } : n,
            )
        await renderGraph({
          entries,
          sources: inputs,
          cache,
          onUpdate: (id) => {
            const fresh = fields.get(id)?.querySelector('[data-fresh]')
            if (fresh) fresh.disabled = false
          },
          runner,
          signal: job,
          onStep: (entry, state, index, total) => {
            progress.step(entry, state, index, total)
            // Only outputs reached during this run are eligible. A failed branch
            // may still have an older canvas in the retry cache.
            if (!signal.aborted && isOutput(entry) && (state === 'Done' || state === 'Reused'))
              showOutput(entry.id, cache.get(entry.id).value)
          },
          allowGeneration: true,
          note,
        })
        if (signal.aborted) return
        message.remove()
      } catch (e) {
        failed = true
        note(job.aborted && !e.cancelFailed ? 'Stopped. A submitted request may finish on the service.' : e.message)
      } finally {
        // Saving metadata should never leave the form inert after the run ends.
        void history({
          started,
          status: job.aborted ? 'Stopped' : failed ? 'Failed' : 'Done',
          outputs: result.querySelectorAll('.appRendered').length,
        })
        progress.finish(failed)
        for (const element of controls) element.inert = false
      }
    }
  }
  await populate(routeData?.id)
}
