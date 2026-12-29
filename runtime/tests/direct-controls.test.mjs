import test from 'node:test'
import assert from 'node:assert/strict'
import { runMedia } from '../adapters/media.mjs'

const fixture = { action: 'submit', confirmed: true, rights: true, video: 'data:video/mp4;base64,YQ==' }
const submit = async input => {
  let call
  const result = await runMedia({ ...fixture, ...input }, { queue: {
    submit: async (endpoint, { input }) => {
      call = { endpoint, ...input }
      return { request_id: 'one' }
    },
  } })
  assert.equal(result.requestId, 'one')
  return call
}
test('sync model and length handling use the SDK enum and consent gate', async () => {
  const job = { kind: 'lipsync', audio: 'data:audio/wav;base64,YQ==', lipModel: 'lipsync-2-pro' }
  for (const sync of ['loop', 'bounce', 'remap', 'silence', 'cut_off']) {
    const request = await submit({ ...job, sync })
    assert.equal(request.endpoint, 'fal-ai/sync-lipsync/v2')
    assert.equal(request.model, job.lipModel)
    assert.equal(request.sync_mode, sync)
    assert.equal(request.audio_url.type, 'audio/wav')
  }
  await assert.rejects(submit({ ...job, rights: false }), /permission/)
  await assert.rejects(submit({ ...job, sync: 'bad' }), /duration/)
})
test('recast directions and portraits retain order and sound choice', async () => {
  const people = ['right', 'left', 'center'].map(target =>
    ({ target, image: 'data:image/png;base64,YQ==', rights: true }))
  const job = { kind: 'recast', people, prompt: 'Keep the sky.', keepAudio: false }
  const request = await submit(job)
  assert.equal(request.endpoint, 'fal-ai/kling-video/o1/video-to-video/edit')
  assert.equal(request.keep_audio, false)
  assert.match(request.prompt, /right.*@Image1.*left.*@Image2.*center.*@Image3.*Keep the sky/)
  assert.equal(request.image_urls.length, 3)
  people[1].rights = false
  await assert.rejects(submit(job), /permission/)
})
test('FLUX generation uses the selected adapter, strength, shape, format and seed', async () => {
  const job = { kind: 'style', prompt: 'Teapot', path: 'https://fal.media/style.safetensors',
    scale: 0.84, format: 'png', shape: 'portrait_4_3', seed: 0 }
  assert.deepEqual(await submit(job), {
    endpoint: 'fal-ai/flux-lora', loras: [{ path: job.path, scale: 0.84 }], prompt: job.prompt,
    output_format: 'png', image_size: 'portrait_4_3', seed: 0,
    num_images: 1, enable_safety_checker: true,
  })
  for (const fields of [{ scale: 0 }, { scale: 5 }, { path: 'https://fal.media.example.org/link' },
    { shape: 'unknown' }, { format: 'gif' }, { seed: -1 }])
    await assert.rejects(submit({ ...job, ...fields }))
})
