import { extension } from '../../core/download.ts'
import type { Result } from '../../core/state.ts'

export const fileName = (r: Result) => {
  const words = r.prompt.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
  return `openkrea-${words || 'sketch'}-${r.seed}.${extension(r.image)}`
}

/** Live preview makes a result per stroke. Kept versions are the ones the user asked to save. */
export function keep(kept: Result[], result: Result, limit = 24): Result[] {
  if (kept.some((r) => r.image === result.image)) return kept
  return [result, ...kept].slice(0, limit)
}
