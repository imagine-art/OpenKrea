// Keep styles for the eager tools in the browser entry so the tool registry also loads in Node.
import './tools/agent.css'
import './tools/library.css'
import './tools/image-sessions.css'
import './tools/local-video.css'
import { createStore, get, set, setMany } from 'idb-keyval'
import {
  createElement,
  Home,
  Ellipsis,
  PanelLeft,
  Menu,
  Video,
  Sparkle,
  Workflow,
  Blend,
  Folder,
  Plus,
  Search,
  ChevronRight,
  Cpu,
  Heart,
  Download,
  Trash2,
} from 'lucide'
import { photos } from './photos.js'
import { builtinTools } from './tools/index.js'
import { createRegistry } from './tools/registry.js'
import { toolStart } from './tools/tool-start.js'

const ico = (s) => createElement(s).outerHTML
const escape = (s) =>
  String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export function shell({ $, toast, save, flatten, place, resize, runner, tools = {} }) {
  const registry = createRegistry(builtinTools, tools)
  const states = new Map(registry.ids.map((id) => [id, {}]))
  const label = (id) => escape(registry.resolve(id).label)
  const badge = (id) =>
    '<span class="badge" style="--bg:' +
    registry.resolve(id).color +
    '">' +
    ico(registry.resolve(id).icon) +
    '</span>'
  const link = (id, inner) => '<a href="#' + id + '" data-tool="' + id + '">' + inner + '</a>'
  const nav = (id) => link(id, badge(id) + label(id))

  const db = createStore('openkrea-library', 'items'),
    screen = $('screens')
  let files = [],
    route = '',
    routeParams,
    target,
    uploading,
    closeStart
  const activeImages = () => files.filter((item) => item.src && !item.deletedAt)
  // A retry may retain a blend of two sources. Purging either must discard
  // those private pixels, including on results that arrive after the purge.
  function retainInputs(context, available) {
    if (!context?.referenceMix || context.refs.every((ref) => !ref.id || available(ref.id)))
      return context
    const { referenceMix, ...links } = context
    return links
  }
  async function storeFiles(next, changes = []) {
    const prior = files
    if (next.length < prior.length) {
      const ids = new Set(next.map((item) => item.id))
      next = next.map((item) => {
        const inputs = retainInputs(item.generationContext, (id) => ids.has(id))
        return inputs === item.generationContext ? item : { ...item, generationContext: inputs }
      })
    }
    files = next
    try {
      await setMany([['data', next], ...changes], db)
    } catch (error) {
      if (files === next) files = prior
      throw error
    }
  }
  const write = () =>
    set('data', files, db).catch(() => toast('Storage full. Download your work before leaving.'))
  function keep(src, title, kind = 'image', recipe, generationContext, provenance) {
    const item = { src, title, kind, id: crypto.randomUUID(), recipe, created: Date.now() }
    if (generationContext)
      item.generationContext = retainInputs(generationContext, (id) =>
        files.some((file) => file.id === id),
      )
    if (provenance) item.provenance = provenance
    files.unshift(item)
    write()
    return item
  }
  function refreshFiles() {
    // A history update must not replace an Image composer the user is editing.
    if (route === 'image') window.dispatchEvent(new Event('image-history-change'))
    else if (registry.resolve(route).tracksFiles) mount()
  }
  window.addEventListener('new-image', ({ detail }) => {
    keep(detail.src, detail.title, 'generation', detail.recipe, detail.generationContext)
    refreshFiles()
  })
  window.addEventListener('job', ({ detail }) => {
    if ($('job')) $('job').textContent = detail
  })
  const go = (id) => (location.hash = id)
  const rail = [
    ['home', Home],
    ['video', Video],
    ['image', registry.resolve('image').icon],
    ['realtime', registry.resolve('realtime').icon],
    ['nodes', Workflow],
    ['train', Blend],
    ['agent', Sparkle],
    ['files', Folder],
  ]
  $('rail').innerHTML =
    '<button id="collapse" title="Show or hide tools">' +
    ico(PanelLeft) +
    ico(Menu) +
    '</button>' +
    rail.map(([id, s]) => link(id, ico(s))).join('') +
    '<hr><button title="Model setup" id="hardwareButton">' +
    ico(Cpu) +
    '</button><button title="More" id="findMore">' +
    ico(Ellipsis) +
    '</button>'
  for (const a of $('rail').querySelectorAll('a')) a.title = registry.resolve(a.dataset.tool).label
  const narrow = matchMedia('(max-width:800px)')
  let desktopCollapsed = document.body.classList.contains('collapsed')
  function setSidebar(collapsed) {
    document.body.classList.toggle('collapsed', collapsed)
    $('collapse').setAttribute('aria-expanded', String(!collapsed))
    resize()
  }
  narrow.addEventListener('change', () => setSidebar(narrow.matches || desktopCollapsed))
  $('collapse').onclick = () => {
    const collapse = !document.body.classList.contains('collapsed')
    if (!narrow.matches) desktopCollapsed = collapse
    setSidebar(collapse)
  }
  document.addEventListener('keydown', (e) => {
    if (narrow.matches && e.key === 'Escape' && !document.querySelector('dialog[open]'))
      setSidebar(true)
  })
  $('hardwareButton').onclick = () => $('connect').click()
  $('sidebar').addEventListener('click', (e) => {
    if (narrow.matches && e.target.closest('a')) setSidebar(true)
  })
  $('desk').addEventListener(
    'click',
    (e) => {
      if (!narrow.matches || document.body.classList.contains('collapsed')) return
      e.preventDefault()
      e.stopPropagation()
      setSidebar(true)
    },
    true,
  )
  function search() {
    $('query').value = ''
    $('query').oninput()
    $('finder').showModal()
  }
  $('query').oninput = () => {
    const matches = (s) => s.toLowerCase().includes($('query').value.toLowerCase())
    $('matches').innerHTML =
      registry.ids
        .filter((id) => matches(registry.resolve(id).label) || matches(id))
        .map(nav)
        .join('') +
      files
        .filter((f) => !f.deletedAt && matches(f.title))
        .slice(0, 7)
        .map((f) => '<button data-file="' + f.id + '">' + escape(f.title) + '</button>')
        .join('')
  }
  $('matches').onclick = (e) => {
    const file = e.target.closest('[data-file]')
    if (file) {
      const match = files.find((f) => f.id === file.dataset.file && !f.deletedAt)
      if (match) openTool('files', { preview: match.id })
    }
    $('finder').close()
  }
  $('findMore').onclick = search
  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault()
      search()
    }
  })
  function menu() {
    const nodes = registry.resolve(route).projectMenu
    const training = ['train', 'style'].includes(route)
    $('sidebar').innerHTML =
      '<div class="brand">' +
      (nodes ? 'Workflows' : training ? 'Style training' : 'OpenKrea') +
      '<button id="search" title="Find tools and files">' +
      ico(Search) +
      '</button></div>' +
      (nodes
        ? link('nodes', badge('nodes') + 'Workflow library') +
          '<a href="#nodes?tab=apps" data-tool="apps">' +
          badge('apps') +
          'Run apps</a>' +
          '<a href="#workspace?tab=projects">Shared projects</a><a href="#workspace?tab=publish">Share apps</a>' +
          '<p>My graphs</p><button id="newNode">' +
          ico(Plus) +
          'Start a graph</button><div id="projectLinks"></div>'
        : training
          ? nav('train') + nav('style') + '<a href="#workspace?tab=styles">Style library</a><p>Your trained styles</p><div id="trainedLinks"></div>'
          : registry.ids
              .slice(0, 7)
              .map((id) =>
                id === 'home'
                  ? nav(id)
                  : '<div class="sideTool">' +
                    nav(id) +
                    '<button title="More ' +
                    label(id) +
                    ' tools" data-related="' +
                    id +
                    '">' +
                    ico(Ellipsis) +
                    '</button></div>',
              )
              .join('') +
            '<button id="more">' +
            ico(Ellipsis) +
            'More <span class="space"></span>' +
            ico(ChevronRight) +
            '</button><div id="secondary" ' +
            (registry.ids.slice(7).includes(route) ? '' : 'hidden') +
            '>' +
            registry.ids.slice(7).map(nav).join('') +
            '</div>') +
      '<div class="sideBottom">' +
      (route === 'files' ? '<a href="#workspace?tab=teams">Team workspace</a>' : '') +
      link('apps', 'Apps') +
      link('files', 'Files') +
      link('realtime', 'Realtime canvas') +
      '<button id="setup">Model setup ' +
      ico(ChevronRight) +
      '</button><button id="start">Start drawing</button></div>'
    if (nodes) {
      $('newNode').onclick = () => openTool('graph')
      const links = $('projectLinks')
      get('workflow-projects-v1', db)
        .then((rows = []) => {
          if (!links.isConnected) return
          for (const project of rows.slice(0, 12)) {
            const btn = document.createElement('button')
            btn.textContent = project.name
            btn.onclick = () => openTool('graph', project)
            links.append(btn)
          }
        })
        .catch(() => toast('Project history is unavailable.'))
    }
    if (training) {
      const links = $('trainedLinks')
      get('jobs-train', db)
        .then((rows = []) => {
          if (!links.isConnected) return
          const trained = rows.filter((row) => row.url && (!row.kind || row.kind === 'train'))
          for (const job of trained.slice(0, 12)) {
            const btn = document.createElement('button')
            btn.textContent = [job.title, job.trigger].filter(Boolean).join(' · ') || job.requestId
            btn.title = job.requestId || ''
            btn.onclick = () => openTool('style', {
              weights: job.url, trigger: job.trigger, styleJob: job.requestId,
            })
            links.append(btn)
          }
          if (!links.children.length) links.textContent = 'Finish training to use a style here.'
        })
        .catch(() => toast('Training history is unavailable.'))
    }
    if (route === 'agent') {
      const brand = $('sidebar').querySelector('.brand')
      brand.firstChild.textContent = 'Agent'
      const threads = document.createElement('div')
      threads.id = 'agentThreads'
      $('sidebar').querySelector('.sideBottom').insertAdjacentHTML('afterbegin', nav('connections'))
      $('sidebar').replaceChildren(brand, threads, $('sidebar').querySelector('.sideBottom'))
    }
    const shortcuts = {
      image: ['retouch', 'moodboards', 'style', 'train', 'realtime'],
      video: ['film', 'animate', 'video-editor', 'lipsync', 'recast', 'motion-transfer'],
      enhancer: ['video-enhancer', 'remove', 'vectorize'],
      ads: ['ad-studio', 'remove', 'moodboards'],
      edit: ['retouch', 'remove', 'vectorize', 'realtime'],
      motion: ['motion-studio', 'video', 'animate', 'video-editor', '3d'],
    }
    for (const b of $('sidebar').querySelectorAll('[data-related]'))
      b.onclick = () => {
        $('query').value = ''
        $('matches').innerHTML = shortcuts[b.dataset.related].map(nav).join('')
        $('finder').showModal()
      }
    $('search').onclick = search
    $('setup').onclick = () => {
      // Dismiss the phone drawer before forwarding the click into the workspace.
      if (narrow.matches) setSidebar(true)
      $('connect').click()
    }
    $('start').onclick = () => go('realtime')
    if (!nodes && !training && route !== 'agent') {
      const button = $('more'),
        list = $('secondary')
      button.setAttribute('aria-expanded', String(!list.hidden))
      button.onclick = () => {
        list.hidden = !list.hidden
        button.setAttribute('aria-expanded', String(!list.hidden))
      }
      if (!list.hidden) {
        const shortcut = list.querySelector('[data-tool="' + route + '"]')
        if (shortcut) {
          button.before(shortcut)
          list.hidden = true
          button.setAttribute('aria-expanded', 'false')
        }
      }
    }
    for (const a of document.querySelectorAll('nav a,aside a')) {
      const current = a.dataset.tool === route
      a.classList.toggle('active', current)
      if (current) a.setAttribute('aria-current', 'page')
      else a.removeAttribute('aria-current')
    }
  }
  function openTool(id, routeData) {
    target = { id, routeData }
    if (route === id) show()
    else go(id)
  }
  function openAsset(id, src, sourceId) {
    target = { id, src, sourceId }
    if (route === id) show()
    else go(id)
  }
  const demo = [12, 14, 4, 5, 7, 10, 6, 1]
  function upload(fn, origin, includeId = false) {
    uploading = (file) => read(file, fn, origin, includeId)
    $('upload').click()
  }
  function read(file, fn, origin, includeId = false) {
    if (
      !file ||
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      file.size > 25 * 1024 ** 2
    )
      return toast('Use a PNG, JPEG or WebP under 25 MB.')
    const reader = new FileReader()
    reader.onload = async () => {
      try {
        const img = new Image()
        img.src = reader.result
        await img.decode()
        // Record only the import path and observed dimensions. A supplied file
        // cannot prove which job, prompt or model produced its pixels.
        const provenance =
          origin === 'Colab'
            ? { origin, width: img.naturalWidth, height: img.naturalHeight }
            : undefined
        const saved = keep(img.src, file.name, 'upload', undefined, undefined, provenance)
        if (includeId) fn(img.src, saved.id)
        else fn(img.src)
      } catch {
        toast('This image could not open. Try a different PNG, JPEG or WebP.')
      }
    }
    reader.onerror = () => toast('The picture could not be read. Try a local copy.')
    reader.readAsDataURL(file)
  }
  $('upload').onchange = (e) => {
    if (e.target.files[0]) uploading?.(e.target.files[0])
    e.target.value = ''
  }
  function assets(fn, includeId = false) {
    const library = activeImages()
    const sources = [
      flatten().toDataURL(),
      ...library.map((f) => f.src),
      ...demo.map((i) => photos[i]),
    ]
    $('assetGrid').replaceChildren()
    sources.forEach((src, i) => {
      const b = document.createElement('button'),
        img = new Image()
      img.src = src
      img.alt = i === 0 ? 'Current canvas' : 'Asset ' + i
      if (library[i - 1]) b.title = library[i - 1].title
      b.append(img)
      b.onclick = () => {
        $('assets').close()
        if (includeId) fn(src, library[i - 1]?.id)
        else fn(src)
      }
      $('assetGrid').append(b)
    })
    $('assets').showModal()
  }
  function cards(items) {
    return items
      .map(
        (f) =>
          '<article data-id="' +
          f.id +
          '"><img ' +
          (f.recipe?.pixel ? 'style="image-rendering:pixelated" ' : '') +
          'src="' +
          f.src +
          '" alt=""><strong>' +
          escape(f.title) +
          '</strong><div class="cardActions"><button data-act="edit">Edit</button><button data-act="image">Variations</button><button data-act="retouch">Region</button><button data-act="enhancer">Enhance</button><button data-act="video">Video</button><button data-act="motion-studio">Motion</button><button data-act="3d">3D</button><button data-act="vectorize">SVG</button><button data-act="animate">AI video</button><button data-act="remove">Cutout</button><button data-act="fav" title="Favorite" class="' +
          (f.star ? 'marked' : '') +
          '">' +
          ico(Heart) +
          '</button><a download="openkrea.png" href="' +
          f.src +
          '" title="Download">' +
          ico(Download) +
          '</a><button data-act="delete" title="Delete">' +
          ico(Trash2) +
          '</button></div></article>',
      )
      .join('')
  }
  screen.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]')
    if (!btn) return
    const f = files.find((f) => f.id === btn.closest('article').dataset.id)
    const action = btn.dataset.act
    if (action === 'fav') {
      f.star = !f.star
      btn.classList.toggle('marked', !!f.star)
      write()
      if ($('favorites')?.checked && !f.star) btn.closest('article').remove()
    } else if (action === 'delete') {
      if (confirm('Move this file to Trash? You can restore it from Files.')) {
        f.deletedAt = Date.now()
        write()
        btn.closest('article').remove()
      }
    } else openAsset(action, f.src, f.id)
  })
  async function mount(src) {
    const context = {
      screen,
      $,
      src,
      routeData: target?.routeData,
      sourceId: target?.sourceId,
      params: routeParams,
      openTool,
      sourceVideo: target?.video,
      openVideo: (video) => {
        target = { id: 'video-editor', video }
        go('video-editor')
      },
      ico,
      nav,
      link,
      badge,
      label,
      // The free Audio and Speech links share one local workspace. The paid
      // provider form receives its own draft, without the private script.
      state: states.get(route === 'speech' && !routeParams.has('provider') ? 'audio' : route),
      write,
      listFiles: activeImages,
      allFiles: () => files,
      storeFiles,
      filesReady,
      sendPrompt: (text, reference) => {
        states.get('image').draft = text
        if (reference) openAsset('image', reference)
        else go('image')
      },
      cards,
      upload,
      readImage: read,
      assets,
      openAsset,
      keep,
      flatten,
      db,
      runner,
      save,
      place,
      go,
      resize,
      toast,
    }
    try {
      await registry.mount(route, context)
    } catch (err) {
      toast(err.message)
    }
  }
  function show() {
    closeStart?.()
    registry.dispose()
    if ($('settings').open) $('settings').close()
    $('auto').checked = false
    const [requested, query] = location.hash.slice(1).replace(/^\//, '').split('?')
    routeParams = new URLSearchParams(query)
    const aliases = new Map([
      ['bots', 'agent'],
      ['apps/edit/image-to-image', 'image'],
      ['apps/edit/remove-object', 'retouch'],
      ['apps/edit/remove-text', 'retouch'],
      ['feed', 'moodboards'],
      ['apps/lip-sync', 'lipsync'],
      ['apps/video-face-swap', 'recast'],
      ['apps/image-to-video', 'animate'],
      ['apps/background-remover', 'remove'],
      ['apps/vectorize', 'vectorize'],
      ['apps/ai-3d-model-generator', '3d'],
      ['apps/enhance', 'enhancer'],
      ['apps/sketch-to-image', 'realtime'],
      ['apps/enhance/image-upscaler', 'enhancer'],
      ['nodes/apps', 'apps'],
    ])
    const tool = registry.resolve(aliases.get(requested) ?? requested)
    route = tool.id
    document.body.dataset.tool = route
    document.title = tool.label + ' · OpenKrea'
    $('live').hidden = !tool.live
    screen.hidden = !$('live').hidden
    screen.innerHTML = ''
    $('desk').scrollTop = 0
    menu()
    closeStart = toolStart({
      id: route, $, openAsset, toast,
      onOpen: () => {
        if (narrow.matches) setSidebar(true)
      },
    })
    if (route === 'nodes' && routeParams.get('tab') === 'apps') {
      $('sidebar').querySelector('[data-tool=nodes]').classList.remove('active')
      $('sidebar').querySelector('[data-tool=apps]').classList.add('active')
    }
    $('sidebar').querySelector('a.active')?.scrollIntoView({ block: 'nearest' })
    mount(target?.id === route ? target.src : undefined)
    target = null
    setSidebar(narrow.matches || desktopCollapsed)
    if (route === 'image' && ['auto', 'manual'].includes(routeParams.get('setup'))) {
      $('connect').click()
      if (routeParams.get('setup') === 'manual') $('manualChoice').click()
    }
  }
  screen.ondrop = (e) => {
    if (route === 'files') return
    read(e.dataTransfer.files[0], (src, sourceId) =>
      openAsset(registry.resolve(route).acceptsAsset ? route : 'edit', src, sourceId),
      undefined, true,
    )
  }
  window.addEventListener('hashchange', show)
  const filesReady = get('data', db)
    .then((data) => {
      files = data || []
      if (route !== 'files') refreshFiles()
    })
    .catch(() => toast('Files could not open. Allow browser storage and reload the studio.'))
  show()
}
