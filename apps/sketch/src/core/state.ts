// Shared app state. Modules read and change the app through this file.
import type { Item } from './board.ts'
import { createStore } from './store.ts'

export const PAPER = '#ffffff'

export const board = createStore({ items: [] as Item[], past: [] as Item[][], future: [] as Item[][] })

/** Replace the drawing as one undoable step. */
export function commit(items: Item[]) {
  const { items: before, past } = board.get()
  board.set({ items, past: [...past.slice(-99), before], future: [] })
}
export function undo() {
  const { items, past, future } = board.get()
  if (past.length) board.set({ items: past[past.length - 1], past: past.slice(0, -1), future: [items, ...future] })
}
export function redo() {
  const { items, past, future } = board.get()
  if (future.length) board.set({ items: future[0], past: [...past, items], future: future.slice(1) })
}

export const MAX_SEED = 2 ** 31 - 1

/** Whole seeds from 1 to MAX_SEED, the range that saved drawings and generators accept. */
export const safeSeed = (value: number) => Math.min(MAX_SEED, Math.max(1, Math.trunc(value) || 1))

export const session = createStore({
  prompt: '',
  /** 0 keeps the sketch, 1 ignores it. */
  strength: 0.6,
  seed: 1,
  generatorId: 'filter',
  live: true,
})

export const brush = createStore({ toolId: 'brush', color: '#1d4ed8', size: 12 })

export type Result = {
  id: string
  /** PNG or JPEG data URL. */
  image: string
  sketch: string
  prompt: string
  strength: number
  seed: number
  generatorId: string
  time: number
}

export const results = createStore({
  list: [] as Result[],
  current: undefined as Result | undefined,
  busy: false,
  error: '',
})

export function addResult(result: Result) {
  results.set({ list: [result, ...results.get().list].slice(0, 30), current: result })
}
