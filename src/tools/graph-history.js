import { JSUndoManager } from '../local/vendor/scene-undo.js'

// A single Drawflow edit may emit several events, for example removing all
// wires before removing a card. Keep media references out of serialized state.
export function graphHistory({ undo, redo, read, restore, signal, busy }) {
  let commands
  let current
  let field
  let scheduled = false
  const sync = () => {
    undo.disabled = !commands.canUndo()
    redo.disabled = !commands.canRedo()
  }
  function reset() {
    commands = new JSUndoManager(32)
    field = null
    current = read()
    sync()
  }
  function apply(snapshot) {
    field = null
    restore(snapshot)
    current = snapshot
    sync()
  }
  function remember(input) {
    if (signal.aborted || !current) return
    const next = read()
    if (
      JSON.stringify(current.document) === JSON.stringify(next.document) &&
      current.sources.size === next.sources.size &&
      [...next.sources].every(([id, value]) => current.sources.get(id) === value)
    ) return
    // Typing in one field and dragging a slider are one edit until change/blur.
    if (input && field === input) {
      Object.assign(current, next)
      return
    }
    const before = current
    current = next
    field = input
    commands.record({ undo: () => apply(before), redo: () => apply(next) })
    sync()
  }
  undo.onclick = () => { if (!busy()) commands.undo() }
  redo.onclick = () => { if (!busy()) commands.redo() }
  document.addEventListener('keydown', (e) => {
    if (busy() || e.defaultPrevented || e.altKey || !(e.ctrlKey || e.metaKey) ||
        e.target.closest('input,textarea,select,[contenteditable]') || document.querySelector('dialog[open]')) return
    const key = e.key.toLowerCase()
    if (!['z', 'y'].includes(key)) return
    e.preventDefault()
    e.stopPropagation()
    const action = key === 'y' || e.shiftKey ? redo : undo
    action.click()
  }, { signal })
  return {
    reset,
    input: (e) => {
      if (e.target.type !== 'file') remember(e.target)
    },
    commit() {
      field = null
      if (scheduled) return
      scheduled = true
      queueMicrotask(() => {
        scheduled = false
        remember()
      })
    },
  }
}
