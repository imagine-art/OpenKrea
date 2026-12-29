import { useState } from 'react'
import { loadImage } from '../../core/render.ts'
import { results } from '../../core/state.ts'
import { useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { enlarge, sharpen } from './resample.ts'

async function upscale(src: string, factor: number, amount: number) {
  const img = await loadImage(src)
  if (Math.max(img.naturalWidth, img.naturalHeight) * factor > 4096)
    throw new Error('That would be over 4096 pixels. Pick a smaller factor.')
  const canvas = document.createElement('canvas')
  canvas.width = img.naturalWidth
  canvas.height = img.naturalHeight
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0)
  const big = sharpen(enlarge(ctx.getImageData(0, 0, canvas.width, canvas.height), factor), amount)
  canvas.width = big.width
  canvas.height = big.height
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(big.data), big.width, big.height), 0, 0)
  const blob = await new Promise<Blob>((ok, fail) =>
    canvas.toBlob((b) => (b ? ok(b) : fail(new Error('Could not save the image'))), 'image/png'),
  )
  return { url: URL.createObjectURL(blob), width: big.width, height: big.height, seed: 0 }
}

function Panel() {
  const { current } = useStore(results)
  const [factor, setFactor] = useState(2)
  const [amount, setAmount] = useState(0.5)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [out, setOut] = useState<Awaited<ReturnType<typeof upscale>>>()

  async function run() {
    setBusy(true)
    setError('')
    // Let the button repaint before the pixel loop takes over the page.
    await new Promise((r) => setTimeout(r, 30))
    try {
      const next = await upscale(current!.image, factor, amount)
      if (out) URL.revokeObjectURL(out.url)
      setOut({ ...next, seed: current!.seed })
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  return (
    <>
      <p className="note">
        Enlarge the current preview for download, on your machine. This is resampling and sharpening, not an AI upscaler,
        so it adds no new detail.
      </p>
      <label>
        Size{' '}
        <select value={factor} onChange={(e) => setFactor(Number(e.target.value))}>
          <option value={2}>2x</option>
          <option value={4}>4x</option>
        </select>
      </label>
      <label>
        Sharpen
        <input type="range" min={0} max={1.5} step={0.1} value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
      </label>
      <button onClick={() => void run()} disabled={!current || busy}>
        {busy ? 'Working…' : 'Upscale the preview'}
      </button>
      <p className="status" role="alert">
        {error}
      </p>
      {out && (
        <>
          <img src={out.url} alt={`Upscaled to ${out.width} by ${out.height}`} />
          <a href={out.url} download={`openkrea-${out.seed}-${out.width}px.png`}>
            Download {out.width} × {out.height}
          </a>
        </>
      )}
    </>
  )
}

export default { id: 'upscale', title: 'Upscale', Component: Panel } satisfies AppModule
