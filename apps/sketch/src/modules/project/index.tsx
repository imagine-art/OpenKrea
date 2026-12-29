import { useState } from 'react'
import { board, commit, session } from '../../core/state.ts'
import { createStore, useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { parse, type Project, serialize } from './project.ts'

const KEY = 'openkrea.autosave'
const status = createStore({ message: '' })

const snapshot = (): Project => {
  const { prompt, strength, seed } = session.get()
  return { items: board.get().items, prompt, strength, seed }
}

function load(project: Project) {
  const { items, ...settings } = project
  commit(items)
  session.set(settings)
}

// Restore the last drawing once, then save shortly after every change.
if (typeof window !== 'undefined') {
  const last = localStorage.getItem(KEY)
  if (last) {
    try {
      load(parse(last))
      board.set({ past: [] })
    } catch {
      status.set({ message: 'The automatic save could not be read, so it was left out.' })
    }
  }
  let timer: ReturnType<typeof setTimeout>
  const save = () => {
    clearTimeout(timer)
    timer = setTimeout(write, 500)
  }
  const write = () => {
    try {
      localStorage.setItem(KEY, serialize(snapshot()))
      status.set({ message: 'Saved in this browser.' })
    } catch {
      status.set({ message: 'Too large to save automatically. Use Save file.' })
    }
  }
  board.subscribe(save)
  session.subscribe(save)
  window.addEventListener('pagehide', write)
}

function Panel() {
  const { message } = useStore(status)
  const [error, setError] = useState('')

  function saveFile() {
    const url = URL.createObjectURL(new Blob([serialize(snapshot())], { type: 'application/json' }))
    const link = Object.assign(document.createElement('a'), { href: url, download: 'drawing.openkrea.json' })
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function openFile(file?: File) {
    if (!file) return
    setError('')
    try {
      if (file.size > 30 * 1024 * 1024) throw new Error('That file is over 30 MB')
      load(parse(await file.text()))
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <p className="note">Your drawing comes back after a reload. Save a file to keep several or move to another machine.</p>
      <button onClick={saveFile}>Save file</button>
      <label>
        Open a saved drawing{' '}
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            void openFile(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      <p className="status" role="status">
        {error || message}
      </p>
      <p className="note">Opening replaces the drawing. Undo brings the previous one back.</p>
    </>
  )
}

export default { id: 'project', title: 'Save and open', Component: Panel } satisfies AppModule
