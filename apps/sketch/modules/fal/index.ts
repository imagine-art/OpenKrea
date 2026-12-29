// Sends the sketch to a fal.ai image-to-image model with the user's own key. The key arrives with
// each request and is never written to disk or logged.
import type { ServerModule } from '../../server/api.ts'

export const MODELS = {
  'fal-ai/fast-sdxl/image-to-image': 'Fast SDXL',
  'fal-ai/flux/dev/image-to-image': 'FLUX.1 dev',
}

export type FalRequest = { key: string; model: string; sketch: string; prompt: string; strength: number; seed: number }

export async function falImage(r: FalRequest, send: typeof fetch = fetch): Promise<string> {
  if (!r.key) throw new Error('Add your fal.ai key in the fal.ai panel')
  if (!Object.hasOwn(MODELS, r.model)) throw new Error('Unknown model')
  if (!String(r.prompt).trim()) throw new Error('Write a prompt first')
  const response = await send(`https://fal.run/${r.model}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Key ${r.key}` },
    body: JSON.stringify({
      image_url: r.sketch,
      prompt: r.prompt,
      strength: Math.min(1, Math.max(0.05, Number(r.strength) || 0.6)),
      seed: Math.round(Number(r.seed)) || 1,
      num_images: 1,
      sync_mode: true,
      enable_safety_checker: true,
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(280_000),
  })
  const out = (await response.json().catch(() => ({}))) as { images?: { url?: string }[]; detail?: unknown }
  if (response.status === 401 || response.status === 403) throw new Error('fal.ai rejected the key or the account')
  if (!response.ok)
    throw new Error(`fal.ai answered ${response.status}${typeof out.detail === 'string' ? `: ${out.detail}` : ''}`)
  const url = out.images?.[0]?.url ?? ''
  if (url.startsWith('data:image/')) return url
  // Some models answer with a hosted file even in sync mode. Fetch it so the app stays self-contained.
  if (!/^https:\/\/([a-z0-9-]+\.)*fal\.(media|ai|run)\//i.test(url)) throw new Error('fal.ai did not return an image')
  const file = await send(url, { redirect: 'error' })
  const type = file.headers.get('content-type') ?? ''
  if (!file.ok || !type.startsWith('image/')) throw new Error('Could not download the image from fal.ai')
  return `data:${type};base64,${Buffer.from(await file.arrayBuffer()).toString('base64')}`
}

export default {
  id: 'fal',
  routes: [
    {
      method: 'POST',
      path: '/img2img',
      async handler(body) {
        try {
          return { json: { image: await falImage(body as FalRequest) } }
        } catch (error) {
          return { status: 502, json: { error: (error as Error).message } }
        }
      },
    },
  ],
} satisfies ServerModule
