import { MODELS } from '../../../modules/fal/index.ts'
import { results, session } from '../../core/state.ts'
import { createStore, useStore } from '../../core/store.ts'
import type { AppModule, Generator } from '../../core/types.ts'

// Kept in memory only: the key is gone when the tab closes or reloads.
const settings = createStore({ key: '', model: Object.keys(MODELS)[0] })

const generator: Generator = {
  id: 'fal',
  title: 'fal.ai (your key, billed per image)',
  note: 'Sends your sketch and prompt to fal.ai. Each Generate is billed to your fal account.',
  paid: true,
  async generate({ sketch, prompt, strength, seed, signal }) {
    const response = await fetch('/api/fal/img2img', {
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
  const { key, model } = useStore(settings)
  const { generatorId } = useStore(session)
  return (
    <>
      <p className="note">
        No GPU needed. Your key stays in this tab's memory and is sent only to fal.ai through the app on your machine.
        Live preview is off for paid services. Not yet tried against the real fal.ai service.
      </p>
      <label>
        fal.ai key{' '}
        <input type="password" autoComplete="off" value={key} onChange={(e) => settings.set({ key: e.target.value.trim() })} />
      </label>
      <label>
        Model{' '}
        <select value={model} onChange={(e) => settings.set({ model: e.target.value })}>
          {Object.entries(MODELS).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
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

export default { id: 'fal', title: 'fal.ai', Component: Panel, generator } satisfies AppModule
