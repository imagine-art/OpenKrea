import { describe, expect, it } from 'vitest'
import { endpoint, img2img, type LocalRequest } from './index.ts'

const request: LocalRequest = {
  url: 'http://127.0.0.1:7860/',
  sketch: 'data:image/png;base64,AAAA',
  prompt: 'vase',
  strength: 7,
  seed: 3,
  steps: 500,
  guidance: 1,
}

describe('local model', () => {
  it('only talks to this machine', () => {
    expect(endpoint('http://localhost:8368')).toBe('http://localhost:8368/sdapi/v1/img2img')
    for (const url of ['http://example.com', 'http://127.0.0.1.example.com', 'file:///etc/passwd', 'nonsense'])
      expect(() => endpoint(url)).toThrow()
  })
  it('sends a clamped img2img request and returns a data URL', async () => {
    let sent: Record<string, unknown> = {}
    const image = await img2img(request, async (_url, init) => {
      sent = JSON.parse(String(init!.body))
      return Response.json({ images: ['BBBB'] })
    })
    expect(sent).toMatchObject({ init_images: [request.sketch], denoising_strength: 1, steps: 80, seed: 3 })
    expect(image).toBe('data:image/png;base64,BBBB')
  })
  it('explains failures', async () => {
    await expect(img2img(request, async () => Promise.reject(new Error('refused')))).rejects.toThrow('running')
    await expect(img2img(request, async () => Response.json({}))).rejects.toThrow('did not return')
    await expect(img2img(request, async () => new Response('', { status: 404 }))).rejects.toThrow('404')
  })
})
