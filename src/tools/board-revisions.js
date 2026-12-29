// Same bounded undo/redo approach as Motion Studio. A revision stores ordered
// references, never the pixels themselves. One transaction commits it with the board.
import { get } from 'idb-keyval'
import { mergeRecords, reuseRecords, sharedRecords } from './shared-records.js'
const keys = ['moodboards-v1', 'moodboards-cursor-v1']

// What another tab saved becomes part of every step. Undo and redo then change
// only what this tab edited, and never remove a board that appeared elsewhere.
const rebase = (steps, before, boards) =>
  steps.map((step) => ({ ...step, boards: mergeRecords(step.boards, before, boards) }))

export async function revisions(db, { signal, follow = () => {} } = {}) {
  const boards = []
  let past = [], future = [], current = { boards: [] }
  const records = sharedRecords(keys[0], db, (rows, remote, before) => {
    past = rebase(past, before, rows)
    future = rebase(future, before, rows)
    const next = structuredClone(mergeRecords(rows, before, boards))
    boards.splice(0, boards.length, ...reuseRecords(boards, next))
    current = { ...current, boards: structuredClone(boards) }
    follow(remote)
  })
  signal?.addEventListener('abort', records.stop, { once: true })
  try {
    const [cursor = {}] = await Promise.all([get(keys[1], db), records.load()])
    past = cursor.past || []
    future = cursor.future || []
    current.id = cursor.id
  } catch (error) {
    records.stop()
    throw error
  }
  function commit(id, edit) {
    if (edit) {
      past.push(current)
      if (past.length > 24) past.shift()
      future = []
    }
    const after = structuredClone(boards)
    const steps = [past, future].map((list) => [...list])
    let merged = after
    current = { boards: after, id }
    return {
      after: structuredClone(after),
      prepare: (rows) => (merged = rows),
      cursor: [keys[1], () => {
        const [past, future] = steps.map((list) => rebase(list, after, merged))
        return { id, past, future }
      }],
    }
  }
  return {
    boards,
    get activeId() { return current.id },
    get canUndo() { return !!past.length },
    get canRedo() { return !!future.length },
    step(back) {
      const entry = (back ? past : future).pop()
      if (!entry) return
      const stack = back ? future : past
      stack.push(current)
      current = entry
      boards.splice(0, boards.length, ...structuredClone(entry.boards))
      return current.id
    },
    changes(id, edit = true) {
      const { after, prepare, cursor } = commit(id, edit)
      return [records.change(after, prepare), cursor]
    },
    save(id, edit = true) {
      const { after, prepare, cursor } = commit(id, edit)
      return records.save(after, [cursor], prepare)
    },
  }
}
