import { get } from 'idb-keyval'
import { surface } from './references.js'

// Each project has its own record, and a small list names them, so the list opens
// without reading every picture and recording.
const listKey = (tool) => tool + '-list'
const itemKey = (tool, id) => tool + '/' + id

function change(db, tool, work) {
  return db(
    'readwrite',
    (store) =>
      new Promise((resolve, reject) => {
        const { transaction } = store
        let rows
        transaction.oncomplete = () => resolve(rows)
        transaction.onabort = () => reject(transaction.error || Error('Storage is unavailable.'))
        const list = store.get(listKey(tool))
        list.onsuccess = () => {
          const single = store.get(tool)
          single.onsuccess = () => {
            rows = list.result || []
            // Earlier versions kept a single project under the name of the tool.
            if (single.result) {
              const id = crypto.randomUUID()
              store.put(single.result, itemKey(tool, id))
              store.delete(tool)
              rows = [...rows, { id, name: single.result.name || 'Earlier project' }]
            }
            rows = work(store, rows)
            store.put(rows, listKey(tool))
          }
        }
      }),
  )
}

export const listProjects = (db, tool) => change(db, tool, (_, rows) => rows)
export async function readProject(db, tool, id) {
  const value = await get(itemKey(tool, id), db)
  if (!value) throw Error('This project is no longer in this browser.')
  return value
}
export const saveProject = (db, tool, { id, name, canvas }, value) =>
  change(db, tool, (store, rows) => {
    store.put(value, itemKey(tool, id))
    const row = { id, name: name.trim() || 'Untitled', at: Date.now(), preview: preview(canvas) }
    return [row, ...rows.filter((item) => item.id !== id)]
  })
export const removeProject = (db, tool, id) =>
  change(db, tool, (store, rows) => {
    store.delete(itemKey(tool, id))
    return rows.filter((item) => item.id !== id)
  })

function preview(canvas) {
  const scale = 144 / Math.max(canvas.width, canvas.height)
  const small = surface(
    Math.max(1, Math.round(canvas.width * scale)),
    Math.max(1, Math.round(canvas.height * scale)),
  )
  small.getContext('2d').drawImage(canvas, 0, 0, small.width, small.height)
  return small.toDataURL('image/webp', 0.8)
}

// Open the only saved project, or let the user choose or delete one of several.
export async function chooseProject({ screen, signal, db, tool, title, open, note }) {
  const rows = await listProjects(db, tool)
  if (signal.aborted) return
  if (!rows.length) throw Error('Save a project first.')
  if (rows.length === 1) return open(rows[0].id)
  const dialog = document.createElement('dialog')
  dialog.className = 'savedProjects'
  dialog.setAttribute('aria-label', title)
  dialog.innerHTML =
    '<div class="row"><b></b><span class="space"></span><button data-close>Close</button></div><ul></ul>'
  dialog.querySelector('b').textContent = title
  dialog.querySelector('[data-close]').onclick = () => dialog.close()
  dialog.onclose = () => dialog.remove()
  for (const row of rows) {
    const item = document.createElement('li')
    item.innerHTML =
      '<button data-project><img alt=""><span><b></b><small></small></span></button><button data-remove>Delete</button>'
    const image = item.querySelector('img')
    if (row.preview) image.src = row.preview
    else image.remove()
    item.querySelector('b').textContent = row.name
    item.querySelector('small').textContent = row.at
      ? new Date(row.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      : 'Saved earlier'
    item.querySelector('[data-project]').onclick = async () => {
      dialog.close()
      try {
        await open(row.id)
      } catch (error) {
        note(error.message)
      }
    }
    const remove = item.querySelector('[data-remove]')
    remove.setAttribute('aria-label', 'Delete ' + row.name)
    remove.onclick = async () => {
      if (!confirm('Delete “' + row.name + '” from this browser?')) return
      try {
        if (!(await removeProject(db, tool, row.id)).length) dialog.close()
        item.remove()
      } catch (error) {
        note(error.message)
      }
    }
    dialog.querySelector('ul').append(item)
  }
  screen.append(dialog)
  dialog.showModal()
}
