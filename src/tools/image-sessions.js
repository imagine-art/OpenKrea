import { get, update } from 'idb-keyval'
import { batchButton } from './image-actions.js'
import { mergeRecords } from './shared-records.js'

const key = 'image-sessions-v1'
const initial = () => ({
  current: 'default',
  sessions: [{ id: 'default', name: 'My images' }],
  hidden: [],
})

// Apply what this tab changed since it last saw the stored sessions, so that the
// sessions, names and removed rows of another tab stay.
export function mergeSessions(stored, before, after) {
  const removed = new Set(stored.hidden)
  for (const id of after.hidden) if (!before.hidden.includes(id)) removed.add(id)
  for (const id of before.hidden) if (!after.hidden.includes(id)) removed.delete(id)
  return {
    current: after.current,
    sessions: mergeRecords(stored.sessions, before.sessions, after.sessions),
    hidden: [...removed],
  }
}

// Sessions are references to Files. Removing a prompt row never removes the
// image bytes or makes the pictures disappear from other tools.
export function imageSessions({ $, db, listFiles, signal, toast, cards, save }, renderCard) {
  const menu = $('imageSessions')
  const grid = $('imageHistory')
  menu.innerHTML = `<select aria-label="Image session"></select>
    <button id="newImageSession">New session</button>
    <button id="renameImageSession">Rename</button>
    <button id="loadImageSettings">Load settings</button>
    <input type="file" accept=".json,application/json" id="imageSettingsFile" hidden>
    <label><input id="showRemoved" type="checkbox">Removed rows</label>`
  const picker = menu.querySelector('select')
  let index = initial()
  let seen = initial()
  const hidden = $('showRemoved')
  const ready = get(key, db)
    .then((saved) => {
      if (signal.aborted) return
      if (saved) {
        index = saved
        seen = structuredClone(saved)
      }
      draw()
      menu.inert = false
    })
    .catch(() => {
      if (signal.aborted) return
      toast('Sessions are available in this tab. Download your work before closing.')
      menu.inert = false
      draw()
    })
  menu.inert = true
  async function persist() {
    menu.inert = grid.inert = true
    menu.setAttribute('aria-busy', 'true')
    try {
      let merged
      await update(key, (stored = initial()) => (merged = mergeSessions(stored, seen, index)), db)
      index = merged
      seen = structuredClone(merged)
    } catch {
      toast('Could not save session details. Free browser storage.')
    } finally {
      draw()
      menu.inert = grid.inert = false
      menu.setAttribute('aria-busy', 'false')
    }
  }
  $('newImageSession').onclick = () => {
    const name = prompt('New session name')?.trim().slice(0, 64)
    if (!name) return
    index.current = crypto.randomUUID()
    index.sessions.unshift({ name, id: index.current })
    hidden.checked = false
    persist()
    $('description').focus()
  }
  $('renameImageSession').onclick = () => {
    const current = index.sessions.find((s) => s.id === index.current)
    const name = prompt('Session name', current.name)?.trim().slice(0, 64)
    if (!name) return
    current.name = name
    persist()
  }
  picker.onchange = () => {
    index.current = picker.value
    hidden.checked = false
    persist()
  }
  hidden.onchange = () => draw()
  function draw() {
    if (signal.aborted) return
    picker.replaceChildren(...index.sessions.map((session) => new Option(session.name, session.id)))
    picker.value = index.current
    const removed = new Set(index.hidden)
    const groups = new Map()
    for (const item of listFiles()) {
      if (item.kind !== 'generation' || (item.recipe?.session || 'default') !== index.current)
        continue
      const id = item.recipe?.batch || item.id
      if (removed.has(id) !== hidden.checked) continue
      if (!groups.has(id)) groups.set(id, [])
      groups.get(id).push(item)
    }
    grid.replaceChildren()
    for (const [id, items] of groups) {
      const section = document.createElement('section')
      section.className = 'promptGroup'
      section.innerHTML =
        '<div class="groupHeader"><h3></h3><span></span><button></button></div><div class="mediaGrid"></div>'
      section.querySelector('h3').textContent =
        items[0].prompt || items[0].recipe?.draft || items[0].title
      section.querySelector('span').textContent =
        items.length + (items.length === 1 ? ' image' : ' variations')
      const toggle = section.querySelector('button')
      toggle.before(batchButton(items, db, save, toast))
      toggle.textContent = hidden.checked ? 'Restore row' : 'Remove row'
      toggle.title = hidden.checked
        ? 'Show the prompt again'
        : 'Remove this row from the session. Keep all images in Files.'
      toggle.onclick = () => {
        if (hidden.checked) removed.delete(id)
        else removed.add(id)
        index.hidden = [...removed]
        persist()
        toast(removed.has(id) ? 'Row removed. Your pictures are still in Files.' : 'Row restored.')
      }
      const results = section.querySelector('.mediaGrid')
      results.innerHTML = cards(items)
      for (const [i, article] of [...results.children].entries()) {
        renderCard(article, items[i])
        article
          .querySelector('[data-act=delete]')
          .addEventListener('click', () => setTimeout(draw, 0))
      }
      grid.append(section)
    }
    if (hidden.checked && !groups.size) grid.textContent = 'No removed rows in this session.'
  }
  async function begin() {
    await ready
    signal.throwIfAborted()
    hidden.checked = false
    return { session: index.current, batch: crypto.randomUUID() }
  }
  return { draw, begin }
}
