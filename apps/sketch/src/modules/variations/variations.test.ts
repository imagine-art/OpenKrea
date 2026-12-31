import { expect, it } from 'vitest'
import type { Result } from '../../core/state.ts'
import { type Card, plan, runAll, styled } from './variations.ts'

it('builds one job per style, then moves to the next seed', () => {
  const jobs = plan('a vase', 5, ['Ink drawing', 'Watercolour'], 4)
  expect(jobs.map((j) => j.seed)).toEqual([5, 5, 6, 6])
  expect(jobs[0].prompt).toBe('a vase, black ink line drawing, cross hatching, white paper')
  expect(styled('  ', '')).toBe('')
})

it('starts again from seed 1 after the largest seed', () => {
  const last = 2 ** 31 - 1
  expect(plan('x', last - 1, ['Same prompt'], 4).map((j) => j.seed)).toEqual([last - 1, last, 1, 2])
})

it('keeps going after one failure but not after a failed first job', async () => {
  const jobs = plan('x', 1, ['Same prompt'], 3)
  let cards: Card[] = []
  const signal = new AbortController().signal
  await runAll(jobs, async (j) => (j.seed === 2 ? Promise.reject(new Error('busy')) : ({} as Result)), (c) => (cards = c), signal)
  expect(cards.map((c) => c.error ?? 'ok')).toEqual(['ok', 'busy', 'ok'])
  let calls = 0
  await runAll(jobs, async () => Promise.reject(new Error(`no key ${++calls}`)), () => {}, signal)
  expect(calls).toBe(1)
})
