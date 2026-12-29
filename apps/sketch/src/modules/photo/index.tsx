import { useState } from 'react'
import { loadImage } from '../../core/render.ts'
import { board, commit, session } from '../../core/state.ts'
import type { AppModule } from '../../core/types.ts'
import { check, fit, place } from './photo.ts'

/** Shrink to at most 1024 px a side so undo history and saved drawings stay small. */
async function read(file: File) {
  check(file)
  const url = URL.createObjectURL(file)
  try {
    const img = await loadImage(url)
    const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
  } finally {
    URL.revokeObjectURL(url)
  }
}

function Panel() {
  const [mode, setMode] = useState<'cover' | 'contain'>('cover')
  const [error, setError] = useState('')

  async function open(file?: File) {
    if (!file) return
    setError('')
    try {
      const { src, width, height } = await read(file)
      commit(place(board.get().items, src, fit(width, height, mode)))
      // A photo is usually meant to be kept, so start close to it.
      if (session.get().strength > 0.5) session.set({ strength: 0.45 })
    } catch (e) {
      setError((e as Error).message)
    }
  }

  return (
    <>
      <p className="note">
        Start from a photo or illustration and draw on top of it. "Change from sketch" sets how closely an AI model keeps
        to it. You can also drop a file on this box.
      </p>
      <label
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          void open(e.dataTransfer.files[0])
        }}
        style={{ border: '2px dashed #8886', borderRadius: 8, padding: 12 }}
      >
        Picture{' '}
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => {
            void open(e.target.files?.[0])
            e.target.value = ''
          }}
        />
      </label>
      <label>
        Placement{' '}
        <select value={mode} onChange={(e) => setMode(e.target.value as 'cover' | 'contain')}>
          <option value="cover">Fill the canvas (crops edges)</option>
          <option value="contain">Show the whole picture</option>
        </select>
      </label>
      <p className="status" role="alert">
        {error}
      </p>
    </>
  )
}

export default { id: 'photo', title: 'Start from a picture', Component: Panel } satisfies AppModule
