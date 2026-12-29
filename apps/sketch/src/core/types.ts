import type { ComponentType } from 'react'
import type { Item, Point } from './board.ts'

export type GenerateRequest = {
  /** The drawing as a PNG data URL, 512 by 512. */
  sketch: string
  prompt: string
  strength: number
  seed: number
  signal: AbortSignal
}

export type Generator = {
  id: string
  title: string
  note: string
  /** Set for services that bill per image. Live preview is then off and only the button runs it. */
  paid?: boolean
  /** Resolves to an image data URL. */
  generate: (request: GenerateRequest) => Promise<string>
}

export type Gesture = {
  move: (point: Point) => void
  end: () => void
}
export type Tool = {
  id: string
  title: string
  /** `preview` shows items while dragging; `commit` in state.ts saves them. */
  start: (point: Point, preview: (items: Item[]) => void) => Gesture | undefined
}

/** What src/modules/<name>/index.tsx default-exports. */
export type AppModule = {
  id: string
  title: string
  Component?: ComponentType
  tools?: Tool[]
  generator?: Generator
}
