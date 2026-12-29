import { trainingTransfer, videoTraining } from './training.mjs'
import { styleSettings } from './direct-controls.mjs'
import { graphRate, graphQueue, oneSubmission } from './graph-fal.mjs'
import { runContinuation, continuationEndpoints } from './continuation.mjs'
import { restorationEndpoint, restorationInput } from './restoration.mjs'
import { transferEndpoints, transferInput } from './video-transfer.mjs'

// Only these reviewed operations can be submitted. Keep endpoint IDs and provider credentials server-side.
export const endpoints = {
  ...transferEndpoints,
  restore: restorationEndpoint,
  film: 'fal-ai/wan/v2.2-a14b/text-to-video',
  animate: 'fal-ai/wan/v2.2-5b/image-to-video',
  speech: 'fal-ai/kokoro/american-english',
  train: 'fal-ai/flux-lora-fast-training',
  mesh: 'fal-ai/trellis',
  remove: 'fal-ai/birefnet/v2',
  style: 'fal-ai/flux-lora',
}

function dataFile(data, pattern) {
  if (typeof data !== 'string' || !pattern.test(data)) throw Error('Select a compatible file.')
  const comma = data.indexOf(',')
  const type = data.slice(5, comma - 7)
  const payload = data.slice(comma + 1)
  const bytes = Buffer.from(payload, 'base64')
  if (!bytes.length || bytes.toString('base64') !== payload) throw Error('Select a readable file.')
  // Use a generic name with a real extension. The SDK otherwise uploads MOV files as .quicktime.
  const ext = { 'video/quicktime': 'mov', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' }[type] || type.split('/')[1]
  return new File([bytes], 'input.' + ext, { type })
}
function buildInput(request) {
  const { kind, prompt, source, ratio, voice, trigger, steps, rights, frames, resolution } = request
  if (kind === 'restore') return restorationInput(request)
  if (Object.hasOwn(transferEndpoints, kind)) return transferInput(request, dataFile)
  if (
    ['film', 'animate', 'speech', 'style'].includes(kind) &&
    (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000)
  )
    throw Error('Write a prompt of up to 2000 characters.')
  if (kind === 'train') {
    if (rights !== true || !/^[a-z0-9_]{2,32}$/i.test(trigger || '') || ![500, 1000, 1500].includes(steps))
      throw Error('Check dataset rights, trigger and training steps.')
    return {
      images_data_url: dataFile(source, /^data:application\/zip;base64,UEs/),
      trigger_word: trigger,
      // FLUX style mode ignores caption sidecars. With captions, the client
      // includes the trigger in each sidecar and we leave segmentation off.
      is_style: request.captions !== true,
      create_masks: false,
      data_archive_format: 'zip',
      steps,
    }
  }
  if (kind === 'speech') {
    if (!['af_heart', 'af_bella', 'am_michael', 'am_echo'].includes(voice)) throw Error('Select a voice.')
    const speed = request.speed ?? 1
    if (!Number.isFinite(speed) || speed < 0.5 || speed > 2)
      throw Error('Choose a reading speed between 0.5 and 2.')
    return { prompt, voice, speed }
  }
  if (kind === 'style') return { prompt, ...styleSettings(request) }
  const image = kind !== 'film' ? dataFile(source, /^data:image\/(?:png|jpeg|webp);base64,/) : null
  if (kind === 'remove') {
    const model = request.cutout ?? 'General Use (Light)'
    if (!['General Use (Light)', 'Portrait', 'Matting'].includes(model))
      throw Error('Choose a cutout mode.')
    return { image_url: image, model, output_format: 'png' }
  }
  if (kind === 'mesh') {
    const texture = request.texture ?? 1024
    if (![512, 1024, 2048].includes(texture)) throw Error('Choose a texture size.')
    return { image_url: image, texture_size: texture }
  }
  if (!['16:9', '9:16', '1:1'].includes(ratio)) throw Error('Invalid ratio.')
  const sizes = image ? ['580p', '720p'] : ['480p', '580p', '720p']
  if (resolution !== undefined && !sizes.includes(resolution)) throw Error('Unsupported resolution.')
  if (frames !== undefined && ![49, 81, 129, 161].includes(frames)) throw Error('Unsupported frame count.')
  return {
    prompt,
    aspect_ratio: ratio,
    ...(image && { image_url: image }),
    ...(frames && { num_frames: frames, frames_per_second: 16 }),
    ...(resolution && { resolution }),
  }
}

const validRequestId = id => typeof id === 'string' && /^[a-z0-9_-]{1,128}$/i.test(id)

export async function runMedia(request, client) {
  if (request.kind === 'audio') {
    const { runAudio } = await import('./audio.mjs')
    return runAudio(request, client, dataFile)
  }
  if (request.kind === 'enhance') return (await import('./enhance.mjs')).clarity(request, client)
  if (request.kind === 'train-video' || request.kind === 'style-video') {
    return videoTraining(request, client)
  }
  const { kind, action, requestId } = request
  if (Object.hasOwn(continuationEndpoints, kind)) return runContinuation(request, client)
  if (!Object.hasOwn(endpoints, kind) || typeof kind !== 'string') throw Error('Unsupported media task.')
  const endpoint = endpoints[kind]
  if (action === 'submit') {
    if (request.confirmed !== true) throw Error('Confirm provider charges before sending.')
    const input = buildInput(request)
    const { request_id } = await client.queue.submit(endpoint, { input })
    if (!validRequestId(request_id)) throw Error('The request ID is missing. Check the fal queue before submitting again.')
    return { requestId: request_id }
  }
  if (!validRequestId(requestId)) throw Error('Invalid request ID.')
  const params = { requestId }
  if (action === 'cancel') {
    await client.queue.cancel(endpoint, params)
    return { status: 'Cancellation requested' }
  }
  if (action !== 'status') throw Error('Unknown media action.')
  const { status, error, queue_position } = await client.queue.status(endpoint, params)
  if (error || status === 'FAILED') return { status: 'FAILED' }
  if (status !== 'COMPLETED')
    return { status, ...(status === 'IN_QUEUE' && Number.isInteger(queue_position) && { position: queue_position }) }
  const { data } = await client.queue.result(endpoint, params)
  const output = {
    train: data.diffusers_lora_file,
    mesh: data.model_mesh,
    film: data.video,
    restore: data.video,
    'motion-transfer': data.video,
    recast: data.video,
    'recast-standard': data.video,
    'recast-pro': data.video,
    'recast-4k': data.video,
    'portrait-audio': data.video,
    'portrait-script': data.video,
    lipsync: data.video,
    animate: data.video,
    speech: data.audio,
    remove: data.image,
    style: data.images?.[0],
  }[kind]
  if (!/^https:\/\//.test(output?.url)) throw Error('Result unavailable. Check the provider queue.')
  return { status, url: output.url }
}
export default {
  id: 'media',
  contract: 'fal-media/1',
  version: '1.1.0',
  async run(input, env) {
    if (!env.FAL_KEY) throw Error('Set FAL_KEY on your paired runner.')
    const { createFalClient } = await import('@fal-ai/client')
    const client = createFalClient({ credentials: env.FAL_KEY, fetch: trainingTransfer(input, oneSubmission()), retry: { maxRetries: 0 } })
    if (input.kind === 'references' || input.kind === 'layout' ||
        (typeof input.kind === 'string' && input.kind.startsWith('krea2-'))) {
      const { runReferences, referenceClient } = await import('./image-references.mjs')
      return runReferences(input, referenceClient(client), env)
    }
    if (input.action === 'rate' && (input.kind === 'style' || Object.hasOwn(transferEndpoints, input.kind)))
      return graphRate(endpoints[input.kind], env.FAL_KEY)
    if (input.workflow === true) return graphQueue(client)(input, env)
    return runMedia(input, client)
  },
}
