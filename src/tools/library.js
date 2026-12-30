import { delMany, getMany, set, update } from 'idb-keyval'
import {
  Plus,
  Folder,
  LayoutGrid,
  List,
  Heart,
  Trash2,
  Layers,
  Image,
  UploadCloud,
  ListFilter,
} from 'lucide'
import { archive, folderName, importFiles, savePicture } from './file-import.js'
import { previewFiles, shareFiles } from './file-preview.js'

const foldersKey = 'file-folders-v1'
const layoutKey = 'files-layout-v1'
function dateLabel(item) {
  if (!item.created) return 'Earlier'
  const date = new Date(item.created)
  return date.toDateString() === new Date().toDateString()
    ? 'Today'
    : date.toLocaleDateString(undefined, { dateStyle: 'medium' })
}
function foldersFor(items, saved) {
  const folders = new Set(saved)
  for (const path of [...saved, ...items.map((row) => row.collection).filter(Boolean)]) {
    const parts = path.split('/')
    for (let i = 1; i <= parts.length; i++) folders.add(parts.slice(0, i).join('/'))
  }
  return [...folders].sort((a, b) => a.localeCompare(b))
}

export async function library(ctx) {
  const {
    screen,
    $,
    ico,
    cards,
    flatten,
    save,
    toast,
    db,
    signal,
    openVideo,
    allFiles,
    storeFiles,
    filesReady,
    routeData,
  } = ctx
  await filesReady
  const settings = await getMany([foldersKey, layoutKey], db).catch(() => null)
  if (signal.aborted) return
  if (!settings) {
    screen.innerHTML = '<div class="library"><h2>Files</h2><p role="alert">Could not open your folders. Allow browser storage and try again.</p><button>Try again</button></div>'
    screen.querySelector('button').onclick = () => library(ctx)
    return
  }
  const [saved, previousLayout] = settings
  let preferences = previousLayout
  try {
    const stored = JSON.parse(localStorage.getItem(layoutKey))
    if (['grid', 'list'].includes(stored?.view)) preferences = stored
  } catch {
    // Some private browsing modes allow IndexedDB but block localStorage.
  }
  let folders = saved || [],
    mode = 'all',
    chosen = [],
    folder = ''
  const selected = new Set()
  // An unchanged file keeps its row, with the picture that it already shows.
  let drawn = new Map()
  screen.innerHTML = `<div class="library fileLibrary">
    <div class="fileHeader"><h2>Files</h2><nav id="breadcrumbs" aria-label="Current folder"></nav><span class="space"></span>
      <input type="search" placeholder="Search files" aria-label="Search files" id="fileSearch">
      <button id="uploadFile" disabled>${ico(Plus)}Upload</button>
      <input id="filePicker" type="file" multiple hidden><input id="folderPicker" type="file" webkitdirectory multiple hidden>
    </div>
    <div class="fileHeader fileViews">
      <button data-mode="all" aria-label="All files" title="All files">${ico(Layers)}<span>All</span></button>
      <button data-mode="images" aria-label="Images" title="Images">${ico(Image)}<span>Images</span></button>
      <button data-mode="uploads" aria-label="Uploads" title="Uploads">${ico(UploadCloud)}<span>Uploads</span></button>
      <label title="Favorites"><input type="checkbox" id="favorites" aria-label="Favorites">${ico(Heart)}<span>Favorites</span></label>
      <button data-mode="trash" aria-label="Trash" title="Trash">${ico(Trash2)}<span>Trash</span></button>
      <span class="space"></span><input type="range" min="120" max="320" value="186" id="tileSize" aria-label="Thumbnail size">
      <button id="moreFilters" aria-expanded="false" aria-label="Filter by date and type" title="Filter by date and type">${ico(ListFilter)}</button>
      <select id="fileSort" aria-label="Sort files"><option value="new">Newest</option><option value="old">Oldest</option><option value="title">Name</option></select>
      <button data-view="list" aria-label="List view" title="List view">${ico(List)}</button>
      <button data-view="grid" aria-label="Grid view" title="Grid view">${ico(LayoutGrid)}</button>
    </div>
    <div class="fileHeader" id="advancedFilters" hidden>
      <label>Created <input id="dateFilter" type="date"></label>
      <label>Type<select id="typeFilter"><option value="">Any</option><option>image</option><option>video</option><option>audio</option><option>application</option><option>text</option></select></label>
      <button id="clearFilters">Clear filters</button>
    </div>
    <div class="fileHeader" id="fileTools"><select aria-label="Collection" id="collection"></select>
      <button id="newFolder">New folder</button><button id="uploadFolder" disabled>Upload folder</button>
      <button id="saveCanvas">Save canvas</button><button id="exportFiles">Export selection ZIP</button><a href="#feed?sent=1">Manage shared files</a>
    </div>
    <div class="fileHeader" id="importProgress" hidden><span role="status" id="importStatus"></span>
      <button id="resumeImport">Resume</button><button id="cancelImport">Discard remaining</button>
    </div>
    <div id="folders"></div>
    <div class="fileHeader" id="selectedFiles" hidden>
      <b id="selectedCount"></b><button id="selectPage">Select visible</button><button id="clearSelection">Clear selection</button>
      <button id="moveFiles">Move</button><button id="shareFiles">Share</button>
      <button id="trashFiles">Move to Trash</button><button id="restoreFiles">Restore</button>
      <button id="purgeFiles">Delete permanently</button>
    </div>
    <div class="mediaGrid" id="filesList"></div>
  </div>`
  const grid = $('filesList')
  const preview = previewFiles(ctx, draw)
  let refreshClips
  const atPath = (file, path) =>
    !path || file.collection === path || file.collection?.startsWith(path + '/')
  const choose = () => chosen.filter((item) => selected.has(item.id))
  const safe =
    (fn) =>
    async (...args) => {
      try {
        await fn(...args)
      } catch (e) {
        toast(
          e.name === 'QuotaExceededError' ? 'Free some browser storage and try again.' : e.message,
        )
      }
    }
  function selection() {
    const rows = choose()
    $('selectedFiles').hidden = !rows.length
    $('selectedCount').textContent = rows.length + ' selected'
    for (const id of ['moveFiles', 'shareFiles', 'trashFiles']) $(id).hidden = mode === 'trash'
    for (const id of ['restoreFiles', 'purgeFiles']) $(id).hidden = mode !== 'trash'
    $('exportFiles').disabled = !chosen.length
    $('exportFiles').textContent = rows.length ? 'Export selection ZIP' : 'Export file grid ZIP'
    $('selectPage').textContent = chosen.length > 200 ? 'Select first 200' : 'Select visible'
    $('selectPage').disabled = !chosen.length || rows.length === chosen.length
  }
  function navigate(path) {
    folder = path
    selected.clear()
    draw()
  }
  function change(rows, patch) {
    const ids = new Set(rows.map((item) => item.id))
    return storeFiles(allFiles().map((f) => (ids.has(f.id) ? { ...f, ...patch } : f)))
  }
  async function move(rows, path) {
    if (path == null) return
    const collection = folderName(path)
    await change(rows, { collection })
    selected.clear()
    draw()
  }
  function folderButton(name, path, items) {
    const b = document.createElement('button')
    b.textContent = name
    if (items !== undefined) {
      const text = document.createElement('small')
      text.textContent = items + ' ' + (items === 1 ? 'item' : 'items')
      b.append(text)
      b.insertAdjacentHTML('afterbegin', ico(Folder))
    }
    b.onclick = () => navigate(path)
    b.ondragover = (e) => e.preventDefault()
    b.ondrop = safe(async (e) => {
      const id = e.dataTransfer.getData('application/x-openkrea-file')
      if (!id) return
      e.preventDefault()
      e.stopPropagation()
      await move(selected.has(id) ? choose() : chosen.filter((item) => item.id === id), path)
    })
    return b
  }
  function navigation(items) {
    const names = foldersFor(items, folders)
    $('collection').replaceChildren(
      new Option('All collections', ''),
      ...names.map((name) => new Option(name, name)),
    )
    if (!names.includes(folder)) folder = ''
    $('collection').value = folder
    $('breadcrumbs').replaceChildren()
    if (folder) {
      $('breadcrumbs').append(folderButton('All', ''))
      const parts = folder.split('/')
      parts.forEach((name, i) =>
        $('breadcrumbs').append(' / ', folderButton(name, parts.slice(0, i + 1).join('/'))),
      )
    }
    $('folders').replaceChildren()
    const filter = $('fileSearch').value.trim().toLowerCase()
    for (const path of names) {
      if (
        filter
          ? !path.toLowerCase().includes(filter)
          : path.split('/').slice(0, -1).join('/') !== folder
      )
        continue
      const count = items.filter((f) => atPath(f, path)).length
      $('folders').append(folderButton(filter ? path : path.split('/').at(-1), path, count))
    }
  }
  function draw() {
    if (signal.aborted) return
    const items = allFiles().filter((f) => Boolean(f.deletedAt) === (mode === 'trash'))
    navigation(items)
    const query = $('fileSearch').value.toLowerCase().trim()
    const sort = $('fileSort').value
    for (const button of screen.querySelectorAll('[data-mode]'))
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.mode === mode && !$('favorites').checked),
      )
    const mime = $('typeFilter').value
    const date = $('dateFilter').value
    const hasVideos = refreshClips?.({ mode, query, sort, mime, date, folder, favorites: $('favorites').checked })
    chosen = items.filter(
      (f) =>
        (!$('favorites').checked || f.star) &&
        (mode !== 'images' || f.src) &&
        (mode !== 'uploads' || ['attachment', 'upload'].includes(f.kind)) &&
        (!mime || (f.mime || (f.src ? 'image/png' : '')).startsWith(mime + '/')) &&
        (!date ||
          new Date(f.created).toDateString() === new Date(date + 'T00:00:00').toDateString()) &&
        atPath(f, folder) &&
        [
          f.id,
          f.title,
          f.collection,
          f.prompt,
          f.provenance?.origin,
          f.provenance?.model,
          f.provenance?.prompt,
          f.provenance?.trigger,
          f.provenance?.styleJob,
          f.provenance?.trainer,
          f.provenance?.version,
          f.provenance?.requestId,
          f.provenance?.conditioning?.style,
          f.provenance?.workspaceStyle?.name,
          f.provenance?.workspaceStyle?.code,
          f.recipe?.session,
          f.recipe?.batch,
          f.recipe?.model,
          f.recipe?.draft,
          f.generationContext?.community?.post,
          f.generationContext?.community?.artist,
          f.generationContext?.board?.id,
          f.generationContext?.board?.name,
          ...(f.generationContext?.refs || []).map(ref => ref.id),
          f.generationContext?.linkedStyle,
          f.generationContext?.linkedWorkspaceStyle?.name,
          f.generationContext?.linkedWorkspaceStyle?.code,
          f.recipe?.style,
          f.recipe?.aspect,
          ...(f.tags || []),
        ].some((s) => typeof s === 'string' && s.toLowerCase().includes(query)),
    )
    chosen.sort((a, b) =>
      sort === 'title'
        ? a.title.localeCompare(b.title)
        : ((a.created || 0) - (b.created || 0)) * (sort === 'new' ? -1 : 1),
    )
    for (const id of selected) if (!chosen.some((item) => item.id === id)) selected.delete(id)
    selection()
    const content = []
    if (!chosen.length && !hasVideos) {
      const empty = document.createElement('p')
      empty.className = 'filesEmpty'
      empty.textContent =
        items.length || mode === 'trash'
          ? 'No files to show.'
          : 'No files yet. Drop files here, upload a folder or save your current canvas.'
      content.push(empty)
    }
    let dateGroup
    const previous = drawn
    drawn = new Map()
    for (const item of chosen) {
      const stamp = dateLabel(item)
      if (sort !== 'title' && stamp !== dateGroup) {
        dateGroup = stamp
        const title = document.createElement('h3')
        title.textContent = stamp
        content.push(title)
      }
      const last = previous.get(item.id)
      const row = last?.item === item ? last.row : fileRow(item)
      row.querySelector('input').checked = selected.has(item.id)
      drawn.set(item.id, { item, row })
      content.push(row)
    }
    arrange(content)
  }
  // Move only what changed place. A picture that leaves the page and returns is
  // decoded again, which blocks the page in a large library.
  function arrange(content) {
    const kept = new Set(content)
    for (const node of [...grid.childNodes]) if (!kept.has(node)) node.remove()
    let next = grid.firstChild
    for (const node of content) {
      if (node === next) next = next.nextSibling
      else grid.insertBefore(node, next)
    }
  }
  function fileRow(item) {
    const template = document.createElement('template')
    template.innerHTML = item.src
      ? cards([item])
      : '<article><div class="fileKind"></div><strong></strong><div class="cardActions"><button data-act="fav">Favorite</button><button data-act="delete">Delete</button></div></article>'
    const row = template.content.firstElementChild
    if (!item.src) {
      row.dataset.id = item.id
      row.querySelector('.fileKind').textContent = item.mime || 'File'
      row.querySelector('strong').textContent = item.title
      row.querySelector('[data-act=fav]').classList.toggle('marked', Boolean(item.star))
    }
    row.draggable = !item.deletedAt
    row.ondragstart = (e) => e.dataTransfer.setData('application/x-openkrea-file', item.id)
    const box = document.createElement('input')
    box.type = 'checkbox'
    box.setAttribute('aria-label', 'Select ' + item.title)
    box.onchange = () => {
      if (box.checked && selected.size >= 200) {
        box.checked = false
        return toast('Choose up to 200 files.')
      }
      if (box.checked) selected.add(item.id)
      else selected.delete(item.id)
      selection()
    }
    const thumb = row.querySelector('img,.fileKind')
    thumb.tabIndex = 0
    thumb.setAttribute('role', 'button')
    thumb.setAttribute('aria-label', 'Preview ' + item.title)
    thumb.onclick = () => preview(item)
    thumb.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        preview(item)
      }
    }
    row.oncontextmenu = (e) => {
      e.preventDefault()
      preview(item)
    }
    row.prepend(box)
    const commands = row.querySelector('.cardActions')
    const button = document.createElement('button')
    if (item.deletedAt) {
      commands.replaceChildren()
      button.textContent = 'Restore'
      button.onclick = safe(() => setTrash([item], false))
    } else {
      button.textContent = item.collection || 'Add to collection'
      button.onclick = safe(() =>
        move(
          [item],
          prompt(
            'Collection name. Separate nested folders with a slash. Leave blank to remove.',
            item.collection || '',
          ),
        ),
      )
    }
    commands.append(button)
    return row
  }
  async function setTrash(rows, deleted) {
    if (deleted && !confirm('Move the selected files to Trash?')) return
    const deletedAt = deleted ? Date.now() : undefined
    await change(rows, { deletedAt })
    selected.clear()
    draw()
  }
  function layout(view) {
    grid.dataset.layout = view
    grid.style.setProperty('--thumb-size', $('tileSize').value + 'px')
    for (const b of screen.querySelectorAll('[data-view]'))
      b.setAttribute('aria-pressed', String(view === b.dataset.view))
  }
  function remember(view) {
    layout(view)
    const choice = { view, size: $('tileSize').value }
    try {
      // An immediate reload can interrupt a pending IndexedDB transaction.
      localStorage.setItem(layoutKey, JSON.stringify(choice))
    } catch {
      set(layoutKey, choice, db).catch(() => toast('Unable to save layout.'))
    }
  }
  $('tileSize').value = preferences?.size || '186'
  layout(preferences?.view || 'grid')
  $('tileSize').oninput = () => layout('grid')
  $('tileSize').onchange = () => remember('grid')
  for (const b of screen.querySelectorAll('[data-view]')) b.onclick = () => remember(b.dataset.view)
  for (const b of screen.querySelectorAll('[data-mode]'))
    b.onclick = () => {
      mode = b.dataset.mode
      $('favorites').checked = false
      navigate('')
    }
  $('moreFilters').onclick = () => {
    $('advancedFilters').hidden = !$('advancedFilters').hidden
    $('moreFilters').setAttribute('aria-expanded', String(!$('advancedFilters').hidden))
  }
  $('clearFilters').onclick = () => {
    for (const id of ['fileSearch', 'dateFilter', 'typeFilter']) $(id).value = ''
    $('favorites').checked = false
    draw()
  }
  $('fileSearch').oninput =
    $('favorites').onchange =
    $('fileSort').onchange =
    $('dateFilter').onchange =
    $('typeFilter').onchange =
      draw
  $('collection').onchange = () => navigate($('collection').value)
  $('newFolder').onclick = safe(async () => {
    const name = folderName(prompt('Folder name. Use a slash for nested folders.') || '')
    if (!name) return
    const path = folderName([folder, name].filter(Boolean).join('/'))
    const updated = [...new Set([...folders, path])]
    await set(foldersKey, updated, db)
    folders = updated
    navigate(path)
  })
  $('saveCanvas').onclick = safe(async () => {
    await savePicture(ctx, flatten(), 'Canvas', folder)
    draw()
  })
  grid.addEventListener('click', (e) => {
    if (e.target.closest('[data-act]')) setTimeout(draw, 0)
  })
  $('exportFiles').onclick = safe(async () => {
    const rows = selected.size ? choose() : chosen
    save(await archive(rows, db, true), 'collection.zip')
  })
  $('selectPage').onclick = () => {
    selected.clear()
    for (const item of chosen.slice(0, 200)) selected.add(item.id)
    draw()
  }
  $('clearSelection').onclick = () => {
    selected.clear()
    draw()
  }
  $('moveFiles').onclick = safe(() =>
    move(choose(), prompt('Move to folder. Leave blank for the top level.', folder)),
  )
  $('shareFiles').onclick = () => shareFiles(choose(), db, save, toast)
  $('trashFiles').onclick = safe(() => setTrash(choose(), true))
  $('restoreFiles').onclick = safe(() => setTrash(choose(), false))
  $('purgeFiles').onclick = safe(async () => {
    const rows = choose().filter((item) => item.deletedAt)
    if (!rows.length || !confirm('Delete these files permanently? This cannot be undone.')) return
    const ids = new Set(rows.map((item) => item.id))
    await storeFiles(allFiles().filter((item) => !ids.has(item.id)))
    await delMany(rows.map((item) => item.blobKey).filter(Boolean), db)
    selected.clear()
    draw()
  })
  screen.addEventListener(
    'keydown',
    (e) => {
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key === 'a' &&
        !e.target.matches('input,textarea,select') &&
        !screen.querySelector('dialog[open]')
      ) {
        e.preventDefault()
        $('selectPage').click()
      }
    },
    { signal },
  )
  window.addEventListener('files-change', draw, { signal })
  draw()
  if (routeData?.preview) {
    const item = allFiles().find((f) => f.id === routeData.preview && !f.deletedAt)
    if (item) preview(item)
    else toast('This file is no longer available. Check Trash in Files.')
  }
  await importFiles(ctx, () => folder, draw).catch(() => {
    if (!signal.aborted) toast('Could not open pending imports. Check browser storage and reopen Files.')
  })
  if (signal.aborted) return
  refreshClips = await videoLibrary(ctx, draw).catch(() => {
    if (!signal.aborted) toast('Could not load saved videos. Check browser storage and reopen Files.')
  })
  draw()
}

async function videoLibrary({ screen, db, save, signal, openVideo, openTool, toast }, draw) {
  const drafts = [
    ['video-editor', 'Open Video Editor project'],
    ['video-enhancer', 'Open Video Enhancer project'],
  ]
  const [list = [], ...saved] = await getMany([
    'video-library-v1', ...drafts.map(([id]) => 'movie-project-v1-' + id + '-saved'),
  ], db)
  if (signal.aborted) return
  const projects = document.createElement('div')
  projects.className = 'fileHeader'
  projects.innerHTML = '<h2>Video drafts</h2>'
  drafts.forEach(([id, text], index) => {
    if (!saved[index]) return
    const button = document.createElement('button')
    button.textContent = text
    button.onclick = () => openTool(id, { resumeMovieDraft: true })
    projects.append(button)
  })
  const section = document.createElement('div')
  section.innerHTML = '<h2>Videos</h2><div class="clipShelf"></div>'
  screen.querySelector('.library').append(projects, section)
  const clips = list.map((clip) => {
    const el = document.createElement('section')
    const url = URL.createObjectURL(clip.blob)
    signal.addEventListener('abort', () => URL.revokeObjectURL(url), { once: true })
    el.innerHTML =
      '<video controls preload="metadata" playsinline></video><b></b><div class="row"><button>Edit</button><button>Download</button><button>Delete</button><button>Favorite</button></div>'
    el.querySelector('video').src = url
    el.querySelector('b').textContent = clip.name
    const [edit, download, remove, favorite] = el.querySelectorAll('button')
    async function change(changes, purge = false) {
      el.inert = true
      try {
        await update(
          'video-library-v1',
          (rows) =>
            purge
              ? rows.filter((item) => item.id !== clip.id)
              : rows.map((item) => (item.id === clip.id ? { ...item, ...changes } : item)),
          db,
        )
        if (purge) {
          URL.revokeObjectURL(url)
          el.remove()
        } else Object.assign(clip, changes)
        draw()
      } catch {
        toast('Could not update this video. Check browser storage and try again.')
      } finally {
        el.inert = false
      }
    }
    favorite.onclick = () => change({ star: !clip.star })
    edit.onclick = () => (clip.deletedAt ? change({ deletedAt: undefined }) : openVideo(clip.blob))
    download.onclick = () => save(clip.blob, clip.name)
    remove.onclick = () => {
      if (clip.deletedAt) {
        if (confirm('Delete this video permanently? This cannot be undone.'))
          change(undefined, true)
      } else if (confirm('Move this video to Trash?')) change({ deletedAt: Date.now() })
    }
    section.lastElementChild.append(el)
    return { clip, el, favorite, edit, remove }
  })
  return ({ mode, query, sort, mime, date, folder, favorites }) => {
    const visible = !folder && (!mime || mime === 'video') && ['all', 'trash'].includes(mode)
    projects.hidden = true
    for (const item of projects.querySelectorAll('button')) {
      item.hidden = !visible || mode !== 'all' || favorites || !!date || !item.textContent.toLowerCase().includes(query)
      if (!item.hidden) projects.hidden = false
    }
    section.hidden = true
    const ordered = sort === 'title'
      ? [...clips].sort((a, b) => a.clip.name.localeCompare(b.clip.name))
      : sort === 'old' ? [...clips].reverse() : clips
    for (const [index, { clip, el, favorite, edit, remove }] of ordered.entries()) {
      if (!el.isConnected) continue
      el.hidden = !visible || Boolean(clip.deletedAt) !== (mode === 'trash') ||
        (favorites && !clip.star) || !clip.name.toLowerCase().includes(query) ||
        (!!date && new Date(clip.created).toDateString() !== new Date(date + 'T00:00:00').toDateString())
      el.style.order = String(index)
      favorite.hidden = !!clip.deletedAt
      favorite.setAttribute('aria-pressed', !!clip.star)
      edit.textContent = clip.deletedAt ? 'Restore' : 'Edit'
      remove.textContent = clip.deletedAt ? 'Delete permanently' : 'Delete'
      if (el.hidden) el.querySelector('video').pause()
      else section.hidden = false
    }
    return !section.hidden || !projects.hidden
  }
}
