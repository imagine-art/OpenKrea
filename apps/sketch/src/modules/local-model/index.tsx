import { results, session } from '../../core/state.ts'
import { createStore, useStore } from '../../core/store.ts'
import type { AppModule, Generator } from '../../core/types.ts'

const defaults = { url: 'http://127.0.0.1:8368', steps: 4, guidance: 1 }
const saved = () => {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('openkrea.local-model') ?? '{}') }
  } catch {
    return defaults
  }
}
const settings = createStore<typeof defaults>(typeof window === 'undefined' ? defaults : saved())
settings.subscribe(() => localStorage.setItem('openkrea.local-model', JSON.stringify(settings.get())))

const generator: Generator = {
  id: 'local-model',
  title: 'Local model on this machine',
  note: 'Uses the server set in the "Local model" panel.',
  async generate({ sketch, prompt, strength, seed, signal }) {
    const response = await fetch('/api/local-model/img2img', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...settings.get(), sketch, prompt, strength, seed }),
      signal,
    })
    const out = (await response.json()) as { image?: string; error?: string }
    if (!out.image) throw new Error(out.error ?? `Request failed (${response.status})`)
    return out.image
  },
}

function Panel() {
  const { url, steps, guidance } = useStore(settings)
  const { generatorId } = useStore(session)
  return (
    <>
      <p className="note">
        Run your own Stable Diffusion server, then point OpenKrea at it: stable-diffusion.cpp's <code>sd-server</code>, or
        a web UI that has the AUTOMATIC1111 API turned on. No model is bundled. The defaults suit SD-Turbo.
      </p>
      <label>
        Server address <input type="text" value={url} onChange={(e) => settings.set({ url: e.target.value })} />
      </label>
      <label>
        Steps{' '}
        <input type="number" min={1} max={80} value={steps} onChange={(e) => settings.set({ steps: Number(e.target.value) })} />
      </label>
      <label>
        Guidance{' '}
        <input
          type="number"
          min={1}
          max={20}
          step={0.5}
          value={guidance}
          onChange={(e) => settings.set({ guidance: Number(e.target.value) })}
        />
      </label>
      <button
        disabled={generatorId === generator.id}
        onClick={() => {
          results.set({ error: '' })
          session.set({ generatorId: generator.id })
        }}
      >
        {generatorId === generator.id ? 'In use' : 'Use this for the preview'}
      </button>
    </>
  )
}

export default { id: 'local-model', title: 'Local model', Component: Panel, generator } satisfies AppModule
