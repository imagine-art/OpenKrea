import { MAX_SEED, type Result } from '../../core/state.ts'

export const STYLES = {
  'Same prompt': '',
  'Gouache poster': 'gouache poster, flat paint, visible brushstrokes, crisp shadow',
  'Product photograph': 'product photograph, studio backdrop, hard afternoon sunlight, sharp focus',
  'Ink drawing': 'black ink line drawing, cross hatching, white paper',
  Watercolour: 'loose watercolour painting, soft washes, paper texture',
  'Clay 3D': 'soft clay 3D render, rounded forms, gentle studio light',
}

export function styled(prompt: string, style: string) {
  return [prompt.trim(), style].filter(Boolean).join(', ')
}

export type Job = { label: string; prompt: string; seed: number }

/** One job per chosen style. With only one style, vary the seed instead. */
export function plan(prompt: string, seed: number, styles: string[], count: number): Job[] {
  return Array.from({ length: count }, (_, i) => {
    const label = styles[i % styles.length] as keyof typeof STYLES
    return { label, prompt: styled(prompt, STYLES[label] ?? ''), seed: ((seed - 1 + Math.floor(i / styles.length)) % MAX_SEED) + 1 }
  })
}

export type Card = Job & { result?: Result; error?: string }

/** Runs one at a time, so a single local GPU is not asked to do four images at once. */
export async function runAll(
  jobs: Job[],
  make: (job: Job) => Promise<Result>,
  report: (cards: Card[]) => void,
  signal: AbortSignal,
) {
  const cards: Card[] = [...jobs]
  for (let i = 0; i < jobs.length && !signal.aborted; i++) {
    try {
      cards[i] = { ...jobs[i], result: await make(jobs[i]) }
    } catch (error) {
      if (signal.aborted) return
      cards[i] = { ...jobs[i], error: (error as Error).message }
    }
    report([...cards])
    // The same setup error would repeat for every remaining job.
    if (cards[i].error && i === 0) return
  }
}
