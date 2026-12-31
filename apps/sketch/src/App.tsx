import { useEffect, useRef, useState } from 'react'
import { HEIGHT, type Item, type Point, WIDTH } from './core/board.ts'
import { currentGenerator, generate, generators } from './core/generate.ts'
import { modules } from './core/registry.ts'
import { drawItems } from './core/render.ts'
import { board, brush, commit, MAX_SEED, redo, results, safeSeed, session, undo } from './core/state.ts'
import { useStore } from './core/store.ts'
import { coreTools } from './core/tools.ts'
import type { Gesture } from './core/types.ts'

const tools = [...coreTools, ...modules.flatMap((m) => m.tools ?? [])]

export function App() {
  return (
    <>
      <header>
        <h1>OpenKrea</h1>
        <p>Draw on the left, preview on the right.</p>
      </header>
      <Toolbar />
      <main>
        <Canvas />
        <Preview />
      </main>
      <div className="modules">
        {modules.map(
          ({ id, title, Component }) =>
            Component && (
              <section key={id} className="panel">
                <h2>{title}</h2>
                <Component />
              </section>
            ),
        )}
      </div>
    </>
  )
}

function Toolbar() {
  const { toolId, color, size } = useStore(brush)
  const { past, future, items } = useStore(board)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input[type="text"], textarea')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="row toolbar" role="toolbar" aria-label="Drawing tools">
      {tools.map((tool) => (
        <button key={tool.id} aria-pressed={tool.id === toolId} onClick={() => brush.set({ toolId: tool.id })}>
          {tool.title}
        </button>
      ))}
      <label>
        Color <input type="color" value={color} onChange={(e) => brush.set({ color: e.target.value })} />
      </label>
      <label>
        Size{' '}
        <input type="range" min={1} max={60} value={size} onChange={(e) => brush.set({ size: Number(e.target.value) })} />
      </label>
      <button onClick={undo} disabled={!past.length}>
        Undo
      </button>
      <button onClick={redo} disabled={!future.length}>
        Redo
      </button>
      <button onClick={() => commit([])} disabled={!items.length}>
        Clear
      </button>
    </div>
  )
}

function Canvas() {
  const ref = useRef<HTMLCanvasElement>(null)
  const gesture = useRef<Gesture | undefined>(undefined)
  const { items } = useStore(board)
  const [dragging, setDragging] = useState<Item[]>()

  useEffect(() => {
    void drawItems(ref.current!.getContext('2d')!, dragging ?? items)
  }, [items, dragging])

  const point = (e: React.PointerEvent): Point => {
    const box = ref.current!.getBoundingClientRect()
    return [((e.clientX - box.left) * WIDTH) / box.width, ((e.clientY - box.top) * HEIGHT) / box.height]
  }
  const finish = () => {
    gesture.current?.end()
    gesture.current = undefined
    setDragging(undefined)
  }

  return (
    <canvas
      ref={ref}
      width={WIDTH}
      height={HEIGHT}
      aria-label="Sketch canvas"
      onPointerDown={(e) => {
        if (e.button !== 0 || gesture.current) return
        e.currentTarget.setPointerCapture(e.pointerId)
        const tool = tools.find((t) => t.id === brush.get().toolId) ?? coreTools[0]
        // Copy so tools that reuse an array still redraw.
        gesture.current = tool.start(point(e), (next) => setDragging([...next]))
      }}
      onPointerMove={(e) => gesture.current?.move(point(e))}
      onPointerUp={finish}
      onPointerCancel={finish}
    />
  )
}

function Preview() {
  const { prompt, strength, seed, generatorId, live } = useStore(session)
  const { current, busy, error } = useStore(results)
  const { items } = useStore(board)
  const generator = currentGenerator()

  useEffect(() => {
    if (!live || generator.paid) return
    const timer = setTimeout(() => void generate(), 350)
    return () => clearTimeout(timer)
  }, [items, prompt, strength, seed, generatorId, live, generator.paid])

  return (
    <div className="preview">
      {current ? <img src={current.image} alt="Generated preview" /> : <div className="empty">Preview</div>}
      <p className="status" role="status">
        {error || (busy ? 'Generating…' : '')}
      </p>
      <label>
        Generator
        <select value={generator.id} onChange={(e) => session.set({ generatorId: e.target.value })}>
          {generators().map((g) => (
            <option key={g.id} value={g.id}>
              {g.title}
            </option>
          ))}
        </select>
      </label>
      <p className="note">{generator.note}</p>
      <label>
        Prompt
        <input
          type="text"
          value={prompt}
          placeholder="gouache poster, flat cobalt paint"
          onChange={(e) => session.set({ prompt: e.target.value })}
        />
      </label>
      <label>
        Change from sketch: {strength.toFixed(2)}
        <input
          type="range"
          min={0.1}
          max={1}
          step={0.05}
          value={strength}
          onChange={(e) => session.set({ strength: Number(e.target.value) })}
        />
      </label>
      <label>
        Seed
        <input
          type="number"
          min={1}
          max={MAX_SEED}
          value={seed}
          onChange={(e) => session.set({ seed: safeSeed(Number(e.target.value)) })}
        />
      </label>
      <div className="row">
        <button onClick={() => void generate()} disabled={busy}>
          {generator.paid ? 'Generate (billed by your provider)' : 'Generate'}
        </button>
        <label>
          <input
            type="checkbox"
            checked={live && !generator.paid}
            disabled={generator.paid}
            onChange={(e) => session.set({ live: e.target.checked })}
          />{' '}
          Live
        </label>
        {current && (
          <a href={current.image} download={`openkrea-${current.seed}.png`}>
            Download
          </a>
        )}
      </div>
    </div>
  )
}
