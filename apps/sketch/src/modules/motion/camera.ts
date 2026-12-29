export const MOVES = {
  'push-in': 'Push in',
  'pull-out': 'Pull out',
  'pan-right': 'Pan right',
  'pan-left': 'Pan left',
  rise: 'Rise',
}
export type Move = keyof typeof MOVES

/** The part of a square picture the camera sees at time t (0 to 1), as fractions of its side. */
export function frame(move: Move, t: number) {
  const e = Math.min(1, Math.max(0, t))
  const eased = e * e * (3 - 2 * e)
  let size = 0.8
  if (move === 'push-in') size = 1 - 0.3 * eased
  if (move === 'pull-out') size = 0.7 + 0.3 * eased
  const spare = 1 - size
  let x = spare / 2
  let y = spare / 2
  if (move === 'pan-right') x = spare * eased
  if (move === 'pan-left') x = spare * (1 - eased)
  if (move === 'rise') y = spare * (1 - eased)
  return { x, y, size }
}

export const FORMATS = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9', 'video/webm']
export const extension = (type: string) => (type.startsWith('video/mp4') ? 'mp4' : 'webm')
