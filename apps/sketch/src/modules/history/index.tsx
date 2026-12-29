import { useState } from 'react'
import { results, session } from '../../core/state.ts'
import { createStore, useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { fileName, keep } from './history.ts'

const kept = createStore({ list: [] as ReturnType<typeof keep> })

function Panel() {
  const { current, list: recent } = useStore(results)
  const { list } = useStore(kept)
  const [chosen, setChosen] = useState<string>()
  const [wipe, setWipe] = useState(50)
  const shown = [...list, ...recent].find((r) => r.id === chosen) ?? current

  if (!shown) return <p className="note">Draw something to get a first preview.</p>
  return (
    <>
      <div style={{ position: 'relative' }}>
        <img src={shown.image} alt="Selected version" style={{ display: 'block', width: '100%' }} />
        <img
          src={shown.sketch}
          alt="Its sketch"
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', clipPath: `inset(0 ${100 - wipe}% 0 0)` }}
        />
      </div>
      <label>
        Sketch / result
        <input type="range" min={0} max={100} value={wipe} onChange={(e) => setWipe(Number(e.target.value))} />
      </label>
      <p className="note">
        Seed {shown.seed}. {shown.prompt || 'No prompt.'}
      </p>
      <div className="row">
        <button onClick={() => kept.set({ list: keep(list, shown) })}>Keep this version</button>
        <button
          onClick={() => {
            session.set({ live: false, prompt: shown.prompt, seed: shown.seed, strength: shown.strength })
            results.set({ current: shown })
          }}
        >
          Restore it
        </button>
        <a href={shown.image} download={fileName(shown)}>
          Download
        </a>
      </div>
      <Strip title="Kept" items={list} onPick={setChosen} />
      <Strip title="Recent" items={recent} onPick={setChosen} />
      <button onClick={() => setChosen(undefined)}>Follow the live preview</button>
      <p className="note">Versions are held until you close or reload the tab. Download the ones you want.</p>
    </>
  )
}

function Strip({ title, items, onPick }: { title: string; items: ReturnType<typeof keep>; onPick: (id: string) => void }) {
  if (!items.length) return null
  return (
    <>
      <p className="note">{title}</p>
      <div style={{ display: 'flex', gap: 6, overflowX: 'auto', marginBottom: 8 }}>
        {items.map((r, i) => (
          <button key={r.id} onClick={() => onPick(r.id)} aria-label={`${title} version ${i + 1}`} style={{ padding: 2 }}>
            <img src={r.image} alt="" width={56} height={56} />
          </button>
        ))}
      </div>
    </>
  )
}

export default { id: 'history', title: 'Versions', Component: Panel } satisfies AppModule
