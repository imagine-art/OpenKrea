import assert from 'node:assert/strict'
import test from 'node:test'
import { runMedia } from '../adapters/media.mjs'

const person = { rights: true, target: 'the presenter', image: 'data:image/png;base64,AQ==' }
const base = {
  kind: 'motion-transfer', confirmed: true, rights: true, video: 'data:video/quicktime;base64,AQ==',
  people: [person], action: 'submit', keepSound: false, orientation: 'image',
}

test('no upload before complete consent and all settings are valid', async () => {
  const client = { queue: { submit: () => assert.fail('unexpected submission') } }
  for (const patch of [
    { rights: false }, { confirmed: 'true' }, { people: [{ ...person, rights: false }] },
    { video: 'https://example.org/input.mp4' }, { video: 'data:video/mp4;base64,###' },
    { orientation: 'both' }, { people: [person, person] }, { keepSound: 'false' },
    { kind: 'recast', people: [{ ...person, target: ' ' }] },
    { kind: 'lipsync', audio: 'data:audio/wav;base64,AQ==', syncMode: 'guess' },
  ]) await assert.rejects(runMedia({ ...base, ...patch }, client), /permission|charges|compatible|readable|direction|sound|replace|length|duration setting/)
})

test('transfer settings reach the reviewed endpoint and original sound can be kept or removed', async () => {
  const client = { queue: { submit(endpoint, { input }) {
    assert.equal(input.video_url.name, 'input.mov')
    assert.equal(input.enable_safety_checker, true)
    assert.equal(input.rights, undefined)
    if (endpoint === 'fal-ai/kling-video/v2.6/pro/motion-control') {
      assert.equal(input.image_url.type, 'image/png')
      assert.equal(input.keep_original_sound, false)
      assert.equal(input.character_orientation, 'image')
    } else if (endpoint === 'fal-ai/kling-video/o1/video-to-video/edit') {
      assert.equal(input.keep_audio, true)
      assert.match(input.prompt, /presenter using @Image1.*coat using @Image2/)
    } else {
      assert.equal(endpoint, 'fal-ai/sync-lipsync/v2')
      assert.equal(input.audio_url.name, 'input.mp3')
      assert.equal(input.sync_mode, 'loop')
    }
    return { request_id: 'submitted' }
  } } }
  await runMedia(base, client)
  await runMedia({ ...base, kind: 'recast', keepSound: true, people: [person, { ...person, target: 'coat' }] }, client)
  await runMedia({ ...base, kind: 'lipsync', audio: 'data:audio/mpeg;base64,AQ==', syncMode: 'loop' }, client)
})

for (const kind of ['film', 'animate', 'lipsync', 'recast', 'motion-transfer']) {
  test(kind + ' reuses a single job ID for status, cancellation and video download', async () => {
    const requestId = 'existing-job'
    const call = action => runMedia({ kind, action, requestId }, { queue })
    let endpoint, status = 'IN_QUEUE'
    const queue = {
      status(name, params) {
        endpoint ||= name
        assert.equal(endpoint, name)
        assert.deepEqual(params, { requestId })
        return { status, queue_position: 2 }
      },
      result(name, params) {
        assert.equal(name, endpoint)
        assert.deepEqual(params, { requestId })
        return { data: { video: { url: 'https://fal.media/movie.mp4' } } }
      },
      cancel(name, params) {
        assert.equal(name, endpoint)
        assert.deepEqual(params, { requestId })
      },
    }
    assert.deepEqual(await call('status'), { status, position: 2 })
    assert.equal((await call('cancel')).status, 'Cancellation requested')
    status = 'COMPLETED'
    assert.equal((await call('status')).url, 'https://fal.media/movie.mp4')
    queue.status = () => ({ status, error: 'cancelled' })
    assert.deepEqual(await call('status'), { status: 'FAILED' })
  })
}
