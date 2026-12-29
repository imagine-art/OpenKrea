import { useRef, useState } from 'react'
import { createResult, currentGenerator } from '../../core/generate.ts'
import { addResult, session } from '../../core/state.ts'
import { useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { type Card, plan, runAll, STYLES } from './variations.ts'

function Panel() {
  const { prompt, seed } = useStore(session)
  const [styles, setStyles] = useState(['Gouache poster', 'Product photograph'])
  const [count, setCount] = useState(4)
  const [cards, setCards] = useState<Card[]>([])
  const [running, setRunning] = useState(false)
  const abort = useRef<AbortController>(undefined)
  const paid = currentGenerator().paid

  async function start() {
    const jobs = plan(prompt, seed, styles.length ? styles : ['Same prompt'], count)
    abort.current = new AbortController()
    const { signal } = abort.current
    setRunning(true)
    setCards(jobs)
    await runAll(jobs, (job) => createResult({ prompt: job.prompt, seed: job.seed }, signal), setCards, signal)
    setRunning(false)
  }

  return (
    <>
      <p className="note">
        Try the same sketch in several styles side by side, then keep one. Styles are words added to your prompt, so they
        need an AI model. The offline filter only varies its grain.
      </p>
      <fieldset>
        <legend>Styles</legend>
        {Object.keys(STYLES).map((name) => (
          <label key={name}>
            <input
              type="checkbox"
              checked={styles.includes(name)}
              onChange={(e) => setStyles(e.target.checked ? [...styles, name] : styles.filter((s) => s !== name))}
            />{' '}
            {name}
          </label>
        ))}
      </fieldset>
      <label>
        Images{' '}
        <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
          {[2, 4, 6].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      {running ? (
        <button onClick={() => abort.current?.abort()}>Stop after this one</button>
      ) : (
        <button onClick={() => void start()}>
          Make {count} variations{paid ? ` (${count} billed requests)` : ''}
        </button>
      )}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 8 }}>
        {cards.map((card, i) => (
          <figure key={i} style={{ margin: 0 }}>
            {card.result ? (
              <img src={card.result.image} alt={`${card.label}, seed ${card.seed}`} />
            ) : (
              <p className="note">{card.error ?? (running ? 'Waiting…' : 'Not made')}</p>
            )}
            <figcaption className="note">
              {card.label}, seed {card.seed}{' '}
              {card.result && (
                <button
                  onClick={() => {
                    // Live preview would overwrite the choice as soon as the seed changes.
                    session.set({ live: false, prompt: card.prompt, seed: card.seed })
                    addResult(card.result!)
                  }}
                >
                  Keep
                </button>
              )}
            </figcaption>
          </figure>
        ))}
      </div>
    </>
  )
}

export default { id: 'variations', title: 'Compare styles', Component: Panel } satisfies AppModule
