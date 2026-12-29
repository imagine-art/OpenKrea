import { newId } from './board.ts'
import { renderSketch } from './render.ts'
import { modules } from './registry.ts'
import { addResult, board, type Result, results, session } from './state.ts'
import type { Generator } from './types.ts'
import { filterGenerator } from './filter.ts'

export function generators(): Generator[] {
  return [filterGenerator, ...modules.flatMap((m) => (m.generator ? [m.generator] : []))]
}

export const currentGenerator = () => generators().find((g) => g.id === session.get().generatorId) ?? filterGenerator

/** Run the selected generator on the drawing. Does not touch the result list. */
export async function createResult(
  overrides: Partial<Pick<Result, 'prompt' | 'strength' | 'seed'>> = {},
  signal = new AbortController().signal,
): Promise<Result> {
  const generator = currentGenerator()
  const { prompt, strength, seed } = { ...session.get(), ...overrides }
  const sketch = await renderSketch(board.get().items)
  const image = await generator.generate({ sketch, prompt, strength, seed, signal })
  return { id: newId(), image, sketch, prompt, strength, seed, generatorId: generator.id, time: Date.now() }
}

export const generate = singleFlight(async () => {
  results.set({ busy: true, error: '' })
  try {
    addResult(await createResult())
  } catch (error) {
    results.set({ error: error instanceof Error ? error.message : String(error) })
  } finally {
    results.set({ busy: false })
  }
})

/** Never runs `task` twice at once. Calls made while busy collapse into one more run. */
export function singleFlight(task: () => Promise<void>): () => Promise<void> {
  let running: Promise<void> | undefined
  let again = false
  return () => {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        await task()
      } while (again)
      running = undefined
    })()
    return running
  }
}
