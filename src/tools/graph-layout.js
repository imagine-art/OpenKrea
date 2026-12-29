import SelectionArea from '@viselect/vanilla'
import './graph-layout.css'

const blank = () => ({ groups: [], sections: [], notes: [] })
const number = (el) => Number(el.id.slice(5))

// Project-only layout. Runners and exported apps see the dataflow, never the
// notes or group labels. Drawflow assigns fresh IDs when restoring a project.
export function graphLayout({ flow, mount, node, tools, fit, note, signal, changed }) {
  let state = blank(),
    selecting = false,
    drag
  let selected = []
  const toggle = document.createElement('button')
  toggle.textContent = 'Select'
  toggle.setAttribute('aria-pressed', 'false')
  const panel = document.createElement('div')
  panel.className = 'graphOrganize'
  panel.hidden = true
  panel.innerHTML =
    '<span></span><button>Group</button><button>Ungroup</button><button>Section</button><button>Note</button><button>Clear labels</button><button>Clear selection</button>'
  const [group, ungroup, section, memo, clear, reset] = panel.querySelectorAll('button')
  const modes = document.createElement('div')
  modes.className = 'graphModes'
  const pan = document.createElement('button')
  pan.textContent = 'Pan'
  pan.setAttribute('aria-pressed', 'true')
  pan.title = 'Drag the background to pan. Hold Control or Command and drag to select.'
  toggle.title = 'Tap cards or drag a box. Hold Space to pan.'
  modes.append(pan, toggle)
  tools.append(modes, panel)
  let space = false
  const area = new SelectionArea({
    selectionAreaClass: 'graphMarquee',
    selectables: '.graphCanvas .drawflow-node',
    startAreas: [mount],
    boundaries: [mount],
    features: { touch: true, deselectOnBlur: false, range: false },
    behaviour: { intersect: 'touch', overlap: 'keep', startThreshold: { x: 4, y: 4 } },
  })
  // Trigger only from the dedicated selection mode. Ordinary drags keep
  // Drawflow's pan, zoom, wiring and form interactions.
  area.disable()
  area.on('move', ({ store }) => highlight(new Set([...store.stored, ...store.selected])))
  area.on('stop', ({ store }) => highlight(store.stored))
  function highlight(items) {
    selected = Array.from(items, number)
    for (const el of mount.querySelectorAll('.drawflow-node'))
      el.classList.toggle('groupSelected', selected.includes(number(el)))
    panel.querySelector('span').textContent = selected.length + ' selected'
    group.disabled = selected.length < 2
    memo.disabled = section.disabled = reset.disabled = !selected.length
    ungroup.disabled = !state.groups.some(overlap)
    clear.disabled = !state.sections.some(overlap) && !state.notes.some(overlap)
  }
  function clearSelection() {
    area.clearSelection(true, true)
    highlight([])
  }
  function mode(yes, fitNow = true) {
    selecting = yes
    if (!yes) clearSelection()
    panel.hidden = !yes
    mount.classList.toggle('selectNodes', yes)
    toggle.setAttribute('aria-pressed', String(yes))
    pan.setAttribute('aria-pressed', String(!yes))
    toggle.textContent = yes ? 'Done selecting' : 'Select'
    if (yes) note('Tap cards or drag a box around them. Select Done to return to editing.')
    else note('Drag a grouped card to move its group.')
    if (fitNow) fit.click()
  }
  mount.tabIndex = 0
  pan.onclick = () => {
    mode(false, false)
    mount.focus({ preventScroll: true })
  }
  toggle.onclick = () => {
    mode(!selecting)
    mount.focus({ preventScroll: true })
  }
  reset.onclick = clearSelection
  for (const event of ['mousedown', 'touchstart'])
    mount.addEventListener(
      event,
      (e) => {
        if (space) return
        if (
          !selecting &&
          (e.ctrlKey || e.metaKey || e.shiftKey) &&
          // The picture of an input is an upload button, but also most of its card.
          !e.target.closest('textarea,input,select,button:not([data-picture])')
        )
          mode(true, false)
        if (!selecting) return
        e.stopImmediatePropagation()
        e.preventDefault()
        area.trigger(e, true)
      },
      { signal, capture: true, passive: false },
    )
  mount.addEventListener(
    'click',
    (e) => {
      if (!selecting) return
      e.preventDefault()
      e.stopImmediatePropagation()
    },
    { signal, capture: true },
  )
  document.addEventListener(
    'keydown',
    (e) => {
      if (
        e.target.closest('textarea,input,select,[contenteditable=true]') ||
        mount.inert ||
        document.querySelector('dialog[open]')
      )
        return
      if (selecting && e.key === 'Escape') mode(false)
      if (e.code === 'Space' && !e.repeat && !e.target.closest('button')) {
        e.preventDefault()
        space = true
        flow.editor_mode = 'view'
        mount.classList.add('temporaryPan')
      }
    },
    { signal },
  )
  function releasePan() {
    space = false
    flow.editor_mode = 'edit'
    mount.classList.remove('temporaryPan')
  }
  document.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space') releasePan()
    },
    { signal },
  )
  window.addEventListener('blur', releasePan, { signal })
  mount.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.target.closest('textarea,input,select') || !e.deltaY || mount.inert) return
      e.preventDefault()
      if (e.deltaY > 0) flow.zoom_out()
      else flow.zoom_in()
    },
    { signal, passive: false },
  )
  signal.addEventListener('abort', () => area.destroy(), { once: true })
  const overlap = (item) => item.ids.some((id) => selected.includes(id))
  function draw() {
    mount.querySelectorAll('.graphFrame').forEach((el) => el.remove())
    for (const key of Object.keys(state)) {
      for (const item of state[key]) {
        const boxes = item.ids.map(node).filter(Boolean)
        if (!boxes.length) continue
        const x = Math.min(...boxes.map((n) => n.offsetLeft))
        const y = Math.min(...boxes.map((n) => n.offsetTop))
        const right = Math.max(...boxes.map((n) => n.offsetLeft + n.offsetWidth))
        const bottom = Math.max(...boxes.map((n) => n.offsetTop + n.offsetHeight))
        const label = document.createElement('div')
        label.className = 'graphFrame ' + key
        const pad = key === 'groups' ? 12 : 24
        Object.assign(label.style, {
          left: x - pad + 'px',
          width: right - x + pad * 2 + 'px',
          top: (key === 'notes' ? bottom + 14 : y - pad * 2 - 4) + 'px',
          height: key === 'notes' ? 'auto' : bottom - y + pad * 3 + 4 + 'px',
        })
        label.textContent = item.label
        flow.precanvas.prepend(label)
      }
    }
  }
  group.onclick = () => {
    if (selected.length < 2) return
    state.groups = state.groups.filter((item) => !overlap(item))
    state.groups.push({ ids: [...selected], label: 'Group · ' + selected.length })
    draw()
    mode(false)
    changed()
  }
  ungroup.onclick = () => {
    state.groups = state.groups.filter((item) => !overlap(item))
    draw()
    mode(false)
    changed()
  }
  function label(key, title, max) {
    if (!selected.length) return
    const existing = state[key].find(overlap)
    const text = prompt(title, existing?.label || '')
      ?.trim()
      .slice(0, max)
    if (!text) return
    state[key] = state[key].filter((item) => !overlap(item))
    state[key].push({ ids: [...selected], label: text })
    draw()
    mode(false)
    changed()
  }
  section.onclick = () => label('sections', 'Section title', 48)
  memo.onclick = () => label('notes', 'Project note', 160)
  clear.onclick = () => {
    for (const key of ['sections', 'notes'])
      state[key] = state[key].filter((item) => !overlap(item))
    draw()
    mode(false)
    changed()
  }

  // Synchronize both DOM coordinates and Drawflow's stored project coordinates.
  const data = () => flow.drawflow.drawflow.Home.data
  for (const event of ['mousedown', 'touchstart'])
    mount.addEventListener(
      event,
      (e) => {
        drag = null
        const card = e.target.closest('.drawflow-node')
        if (!card || selecting || space) return
        const id = number(card)
        const group = state.groups.find((g) => g.ids.includes(id))
        drag = {
          id,
          detach: e.altKey,
          x: card.offsetLeft,
          y: card.offsetTop,
          others: (e.altKey ? [] : group?.ids || [])
            .filter((n) => n !== id)
            .map((n) => ({ id: n, x: node(n).offsetLeft, y: node(n).offsetTop })),
        }
      },
      { signal, capture: true },
    )
  flow.on('mouseMove', () => {
    if (!drag || !flow.drag || !node(drag.id)) return
    const dx = node(drag.id).offsetLeft - drag.x,
      dy = node(drag.id).offsetTop - drag.y
    for (const member of drag.others) {
      const item = data()[member.id],
        el = node(member.id)
      if (!item || !el) continue
      item.pos_x = member.x + dx
      item.pos_y = member.y + dy
      el.style.left = item.pos_x + 'px'
      el.style.top = item.pos_y + 'px'
      flow.updateConnectionNodes('node-' + member.id)
    }
    draw()
  })
  flow.on('nodeMoved', () => {
    if (drag && (drag.detach || !drag.others.length)) {
      const card = node(drag.id)
      const x = card.offsetLeft + card.offsetWidth / 2,
        y = card.offsetTop + card.offsetHeight / 2
      for (const group of state.groups) group.ids = group.ids.filter((id) => id !== drag.id)
      state.groups = state.groups.filter((group) => group.ids.length >= 2)
      const target = state.groups.find((group) => {
        const boxes = group.ids.map(node)
        return (
          x >= Math.min(...boxes.map((n) => n.offsetLeft)) &&
          x <= Math.max(...boxes.map((n) => n.offsetLeft + n.offsetWidth)) &&
          y >= Math.min(...boxes.map((n) => n.offsetTop)) &&
          y <= Math.max(...boxes.map((n) => n.offsetTop + n.offsetHeight))
        )
      })
      if (target) target.ids.push(drag.id)
      for (const group of state.groups) group.label = 'Group · ' + group.ids.length
    }
    drag = null
    draw()
  })
  flow.on('nodeRemoved', (removed) => {
    for (const key of Object.keys(state)) {
      for (const item of state[key]) {
        item.ids = item.ids.filter((id) => id !== Number(removed))
        if (key === 'groups') item.label = 'Group · ' + item.ids.length
      }
      state[key] = state[key].filter((item) => item.ids.length >= (key === 'groups' ? 2 : 1))
    }
    draw()
  })
  highlight([])
  return {
    save: () => ({ ...structuredClone(state), selecting, selected: [...selected] }),
    restore(saved, ids) {
      if (selecting) mode(false)
      state = blank()
      for (const key of Object.keys(state)) {
        if (!Array.isArray(saved?.[key])) continue
        for (const entry of saved[key].slice(0, 24)) {
          if (!Array.isArray(entry?.ids) || typeof entry.label !== 'string') continue
          const members = [...new Set(entry.ids.map((id) => ids.get(id)).filter(Boolean))]
          if (members.length) state[key].push({ ids: members, label: entry.label.slice(0, 160) })
        }
      }
      draw()
      if (saved?.selecting === true && Array.isArray(saved.selected)) {
        mode(true, false)
        const items = saved.selected.slice(0, 24).map((id) => node(ids.get(id))).filter(Boolean)
        area.select(items, true)
        highlight(items)
      }
    },
    draw,
  }
}
