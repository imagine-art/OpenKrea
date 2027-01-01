// Forwards image-to-image requests to a Stable Diffusion server on this machine that speaks the
// AUTOMATIC1111 HTTP API (stable-diffusion.cpp's sd-server, or a web UI started with --api).
import type { ServerModule } from '../../server/api.ts'

export type LocalRequest = {
  url: string
  sketch: string
  prompt: string
  strength: number
  seed: number
  steps: number
  guidance: number
}

/** Only this machine is allowed, so the app cannot be used to reach other hosts. */
export function endpoint(url: string): string {
  const parsed = new URL(url)
  if (parsed.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname))
    throw new Error('Use an http address on this machine, such as http://127.0.0.1:7860')
  return `${parsed.origin}/sdapi/v1/img2img`
}

const within = (n: unknown, low: number, high: number) => Math.min(high, Math.max(low, Number(n) || low))

export function payload(r: LocalRequest) {
  return {
    init_images: [r.sketch],
    prompt: String(r.prompt),
    denoising_strength: within(r.strength, 0, 1),
    seed: Math.round(within(r.seed, 1, 2 ** 31 - 1)),
    steps: Math.round(within(r.steps, 1, 80)),
    cfg_scale: within(r.guidance, 1, 20),
    width: 512,
    height: 512,
    batch_size: 1,
  }
}

export async function img2img(request: LocalRequest, send: typeof fetch = fetch): Promise<string> {
  const target = endpoint(request.url)
  let response: Response
  try {
    response = await send(target, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload(request)),
      redirect: 'error',
      signal: AbortSignal.timeout(280_000),
    })
  } catch {
    throw new Error(`No answer from ${new URL(target).host}. Is your image server running?`)
  }
  if (!response.ok) throw new Error(`The image server answered ${response.status}`)
  const image = ((await response.json()) as { images?: unknown[] }).images?.[0]
  if (typeof image !== 'string' || !/^(data:image\/\w+;base64,)?[A-Za-z0-9+/=\s]+$/.test(image))
    throw new Error('The image server did not return an image')
  return image.startsWith('data:') ? image : `data:image/png;base64,${image}`
}

export default {
  id: 'local-model',
  routes: [
    {
      method: 'POST',
      path: '/img2img',
      async handler(body) {
        try {
          return { json: { image: await img2img(body as LocalRequest) } }
        } catch (error) {
          return { status: 502, json: { error: (error as Error).message } }
        }
      },
    },
  ],
} satisfies ServerModule
