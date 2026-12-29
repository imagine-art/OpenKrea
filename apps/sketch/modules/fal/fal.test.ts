import { describe, expect, it } from 'vitest'
import { falImage, type FalRequest } from './index.ts'

const request: FalRequest = {
  key: 'test-key',
  model: 'fal-ai/fast-sdxl/image-to-image',
  sketch: 'data:image/png;base64,AAAA',
  prompt: 'vase',
  strength: 0.5,
  seed: 4,
}

describe('fal.ai', () => {
  it('sends the sketch and key and returns the image', async () => {
    const image = await falImage(request, async (url, init) => {
      expect(url).toBe('https://fal.run/fal-ai/fast-sdxl/image-to-image')
      expect(new Headers(init!.headers).get('authorization')).toBe('Key test-key')
      expect(JSON.parse(String(init!.body))).toMatchObject({ image_url: request.sketch, strength: 0.5, seed: 4 })
      return Response.json({ images: [{ url: 'data:image/jpeg;base64,BBBB' }] })
    })
    expect(image).toBe('data:image/jpeg;base64,BBBB')
  })
  it('spends nothing on an incomplete or unknown request', async () => {
    const never = () => Promise.reject(new Error('called'))
    await expect(falImage({ ...request, key: '' }, never)).rejects.toThrow('key')
    await expect(falImage({ ...request, prompt: ' ' }, never)).rejects.toThrow('prompt')
    await expect(falImage({ ...request, model: '../../x' }, never)).rejects.toThrow('Unknown')
  })
  it('refuses image links outside fal', async () => {
    const elsewhere = async () => Response.json({ images: [{ url: 'http://127.0.0.1/secret' }] })
    await expect(falImage(request, elsewhere)).rejects.toThrow('did not return')
    await expect(falImage(request, async () => new Response('{}', { status: 401 }))).rejects.toThrow('rejected')
  })
})
