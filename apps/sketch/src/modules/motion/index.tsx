import { useEffect, useState } from 'react'
import { loadImage } from '../../core/render.ts'
import { results } from '../../core/state.ts'
import { useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { extension, FORMATS, frame, type Move, MOVES } from './camera.ts'

const SIDE = 720

async function record(src: string, move: Move, seconds: number): Promise<Blob> {
  const type = typeof MediaRecorder !== 'undefined' && FORMATS.find((f) => MediaRecorder.isTypeSupported(f))
  if (!type) throw new Error('This browser cannot record video. Try Chrome, Edge or Firefox.')
  const img = await loadImage(src)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = SIDE
  const ctx = canvas.getContext('2d')!
  const draw = (t: number) => {
    const f = frame(move, t)
    const w = img.naturalWidth
    const h = img.naturalHeight
    ctx.drawImage(img, f.x * w, f.y * h, f.size * w, f.size * h, 0, 0, SIDE, SIDE)
  }
  draw(0)
  const stream = canvas.captureStream(30)
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 6_000_000 })
  const chunks: Blob[] = []
  recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data)
  const stopped = new Promise((r) => (recorder.onstop = r))
  recorder.start()
  const began = performance.now()
  // A timer, not animation frames, so recording still finishes if the tab is in the background.
  await new Promise<void>((done) => {
    const timer = setInterval(() => {
      const t = (performance.now() - began) / (seconds * 1000)
      draw(t)
      if (t >= 1) {
        clearInterval(timer)
        done()
      }
    }, 1000 / 30)
  })
  recorder.stop()
  await stopped
  stream.getTracks().forEach((track) => track.stop())
  return new Blob(chunks, { type })
}

function Panel() {
  const { current } = useStore(results)
  const [move, setMove] = useState<Move>('push-in')
  const [seconds, setSeconds] = useState(3)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [clip, setClip] = useState<{ url: string; type: string }>()

  useEffect(() => () => void (clip && URL.revokeObjectURL(clip.url)), [clip])

  async function run() {
    setBusy(true)
    setError('')
    try {
      const blob = await record(current!.image, move, seconds)
      setClip({ url: URL.createObjectURL(blob), type: blob.type })
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      <p className="note">
        Turn the current preview into a short clip with a camera move, recorded on your machine. The picture itself does
        not animate: this is not an AI video model.
      </p>
      <label>
        Camera{' '}
        <select value={move} onChange={(e) => setMove(e.target.value as Move)}>
          {Object.entries(MOVES).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Length{' '}
        <select value={seconds} onChange={(e) => setSeconds(Number(e.target.value))}>
          {[2, 3, 5, 8].map((n) => (
            <option key={n} value={n}>
              {n} seconds
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => void run()} disabled={!current || busy}>
        {busy ? 'Recording…' : 'Make a clip'}
      </button>
      <p className="status" role="alert">
        {error}
      </p>
      {clip && (
        <>
          <video src={clip.url} controls loop muted playsInline style={{ width: '100%' }} />
          <a href={clip.url} download={`openkrea-clip.${extension(clip.type)}`}>
            Download {extension(clip.type).toUpperCase()}
          </a>
        </>
      )}
    </>
  )
}

export default { id: 'motion', title: 'Make a clip', Component: Panel } satisfies AppModule
