import { ChevronDown, Film, Plus } from 'lucide'
import { get, setMany, delMany } from 'idb-keyval'
import { photos } from '../photos.js'
import { studioShortcuts } from './studio-shortcuts.js'

export function movieProjects(ctx, { upload, load, snapshot, note, redraw }) {
  const { screen, id, signal, ico, badge, label, db } = ctx
  const enhance = id === 'video-enhancer'
  const title = label(id)
  const key = 'movie-project-v1-' + id
  const welcome = screen.querySelector('.movieWelcome')
  welcome.innerHTML = `
    <div class="modelbar"><button data-tools><span>Source</span> Local video ${ico(ChevronDown)}</button></div>
    <div class="landing"><div class="intro enhance-photo">
      <img alt="" src="${photos[enhance ? 0 : 3]}"><h1>${badge(id)}${title}</h1>
      <p>${enhance ? 'Clean up noisy footage, smooth motion and slow down a clip.' : 'Trim, crop and adjust color while the video stays on this device.'}</p>
      <div class="row"><button data-upload>${ico(Plus)} Upload</button><button data-assets>${ico(Film)} Select asset</button></div>
      <small data-feedback aria-live="polite">MP4, MOV or WebM · Up to 250 MB</small>
      <div class="relatedTools"><button data-resume hidden>Open saved draft</button>
      <a href="${enhance ? '#enhancer' : '#video'}">${enhance ? 'Image Enhancer' : 'Video'} ↗</a></div>
    </div></div>`
  const modal = document.createElement('dialog')
  modal.className = 'moviePicker'
  modal.setAttribute('aria-label', 'Video sources')
  modal.innerHTML = `<div class="row"><b>Video sources</b><span class="space"></span><button data-close>Close</button></div>
   <button data-upload>Choose a video from this device</button>
   <div class="row" data-stored hidden><button data-resume>Open saved draft</button><button data-delete>Delete draft</button></div>
   <small>Videos saved in Files</small><section></section>
   <div class="row"><a href="#video">Make a video ↗</a><a href="${enhance ? '#video-editor' : '#video-enhancer'}">${enhance ? 'Video Editor' : 'Video Enhancer'} ↗</a></div>`
  screen.append(modal)
  const launch = () => modal.showModal()
  const close = () => modal.close()
  const stored = modal.querySelector('[data-stored]')
  const resume = welcome.querySelector('[data-resume]')
  const draft = screen.querySelector('[data-draft]')
  const fields = [...screen.querySelectorAll('.movieProps fieldset [name]')]
  const values = () =>
    Object.fromEntries(
      fields.map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]),
    )
  function apply(data) {
    for (const field of fields) {
      if (!Object.hasOwn(data, field.name)) continue
      const value = data[field.name]
      if (field.type === 'checkbox') field.checked = !!value
      else field.value = value
    }
  }
  const defaults = values()
  const [undo, redo, reset] = screen.querySelectorAll('.movieHistory button')
  const compare = screen.querySelector('[data-compare]')
  const divider = screen.querySelector('.movieCompare [type=range]')
  const panels = [...screen.querySelectorAll('.movieProps fieldset details')]
  studioShortcuts({ signal, undo, redo, save: draft, play: screen.querySelector('[data-play]') })
  const previous = [],
    next = []
  let last, editing, initial
  function controls() {
    undo.disabled = !previous.length
    redo.disabled = !next.length
  }
  function remember(target) {
    if (!target || editing !== target || target.type === 'checkbox' || target.tagName === 'SELECT') {
      previous.push(last)
      if (previous.length > 50) previous.shift()
    }
    editing = target
    last = values()
    next.length = 0
    controls()
  }
  function travel(from, to) {
    if (!from.length) return
    editing = null
    to.push(last)
    last = from.pop()
    apply(last)
    controls()
    redraw()
  }
  undo.onclick = () => travel(previous, next)
  redo.onclick = () => travel(next, previous)
  reset.onclick = () => {
    apply(initial)
    remember()
    redraw()
  }
  screen.querySelector('fieldset').onchange = () => {
    editing = null
  }
  screen.querySelector('fieldset').onfocusout = () => {
    editing = null
  }
  function begin(item) {
    current = !!item
    welcome.hidden = true
    apply({
      ...defaults,
      start: fields.find((f) => f.name === 'start').value,
      end: fields.find((f) => f.name === 'end').value,
    })
    initial = values()
    if (item) apply(item.fields || {})
    previous.length = next.length = 0
    // Merge new controls into older drafts so undo never leaves a setting behind.
    for (const entry of item?.undo || []) previous.push({ ...initial, ...entry })
    for (const entry of item?.redo || []) next.push({ ...initial, ...entry })
    compare.checked = !!item?.compare
    divider.value = item?.divider ?? 50
    divider.parentElement.hidden = !compare.checked
    panels.forEach((panel, i) => { panel.open = !!item?.panels?.[i] })
    screen.querySelector('.movieProps').scrollTop = item?.scroll || 0
    editing = null
    last = values()
    controls()
  }
  let current = false,
    exists = false
  function present(value) {
    exists = value
    stored.hidden = resume.hidden = !value
  }
  // Read only a small flag on the landing screen. Load the source on request.
  get(key + '-saved', db)
    .then((flag) => {
      if (!signal.aborted) present(!!flag)
    })
    .catch(() => note('Could not list your draft. Try reopening the editor.'))
  modal.querySelector('[data-close]').onclick = close
  for (const button of screen.querySelectorAll('[data-assets],[data-tools]'))
    button.onclick = launch
  for (const button of screen.querySelectorAll('[data-upload]'))
    button.onclick = () => {
      close()
      upload()
    }
  for (const button of screen.querySelectorAll('[data-resume]'))
    button.onclick = async () => {
      close()
      try {
        const item = await get(key, db)
        if (signal.aborted) return
        if (!item?.file) throw Error()
        load(item.file, item)
      } catch {
        note('Could not open that draft. Choose a video to begin again.')
      }
    }
  modal.querySelector('[data-delete]').onclick = async () => {
    if (!confirm('Delete this saved draft and its copy of the video?')) return
    try {
      await delMany([key, key + '-saved'], db)
      present(false)
      current = false
    } catch {
      note('Could not delete the draft. Try again.')
    }
  }
  draft.onclick = async () => {
    if (
      exists &&
      !current &&
      !confirm('Replace your previous ' + title + ' draft with this clip and these edits?')
    )
      return
    draft.disabled = true
    const item = snapshot()
    try {
      Object.assign(item, {
        fields: values(), compare: compare.checked, divider: divider.value,
        panels: panels.map((panel) => panel.open), scroll: screen.querySelector('.movieProps').scrollTop,
        undo: previous.slice(), redo: next.slice(),
      })
      await setMany(
        [
          [key, item],
          [key + '-saved', true],
        ],
        db,
      )
      if (signal.aborted) return
      present(true)
      current = snapshot().file === item.file
      if (current) note('Draft saved in this browser. Reopen it from ' + title + '.')
    } catch {
      note('Storage full. Download a rendered clip or try a smaller file.')
    } finally {
      draft.disabled = false
    }
  }
  const desk = screen.querySelector('.movieDesk')
  desk.addEventListener(
    'dragover',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
    },
    { signal },
  )
  desk.addEventListener(
    'drop',
    (event) => {
      event.preventDefault()
      event.stopPropagation()
      load(event.dataTransfer.files[0])
    },
    { signal },
  )
  return {
    clips(items) {
      const list = modal.querySelector('section')
      list.replaceChildren()
      if (!items.length) list.textContent = 'No saved clips yet. Upload one or make a video.'
      for (const item of items) {
        const button = document.createElement('button')
        button.textContent = item.name + ' · ' + (item.blob.size / 1e6).toFixed(1) + ' MB'
        button.onclick = () => {
          close()
          load(item.blob)
        }
        list.append(button)
      }
    },
    show: begin,
    remember,
    feedback(text) {
      if (!welcome.hidden) welcome.querySelector('[data-feedback]').textContent = text
    },
  }
}
