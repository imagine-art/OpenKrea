// fal-js 1.11.0, Ltx23TrainerV2T2vInput and Ltx2322bTextToVideoLoraInput.
// https://fal.ai/models/fal-ai/ltx23-trainer-v2/t2v/api
// https://fal.ai/models/fal-ai/ltx-2.3-22b/text-to-video/lora/api
import { randomUUID } from 'node:crypto'

export const trainVideo = 'fal-ai/ltx23-trainer-v2/t2v'
export const renderVideo = 'fal-ai/ltx-2.3-22b/text-to-video/lora'
const sizes = new Map([['16:9', 'landscape_16_9'], ['9:16', 'portrait_16_9'], ['1:1', 'square_hd']])
const handle = (id) => typeof id === 'string' && /^[\w-]{1,128}$/.test(id)

function resultUrl(file) {
  if (typeof file?.url !== 'string' || !/^https:\/\/(?:[\w-]+\.)*fal\.media\//i.test(file.url))
    throw Error('No usable file from fal. Check the original job before retrying.')
  return file.url
}

// These opaque handles exist only while the local app is open. The browser
// sends 4 MiB pieces under /media's 16 MiB JSON limit. fal-js handles the
// separate provider upload, including multipart transfers. Nothing goes on disk.
const stages = new Map()
const limit = 130_000_000
function discard(id) {
  const stage = stages.get(id)
  stage?.controller.abort()
  clearTimeout(stage?.expiry)
  stages.delete(id)
}
// fal-js uses its configured fetch for each multipart upload. Discarding the
// stage aborts active network requests as well as preventing a new job.
export function trainingTransfer(input, send) {
  if (input.kind !== 'train-video' || input.action !== 'upload') return send
  const signal = stages.get(input.upload)?.controller.signal
  if (!signal) throw Error('Start the upload again.')
  return (url, init = {}) => send(url, {
    ...init,
    signal: init.signal ? AbortSignal.any([signal, init.signal]) : signal,
  })
}
function stagePart({ upload, offset, part, bytes }) {
  if (!Number.isSafeInteger(bytes) || bytes < 4 || bytes > limit ||
      typeof part !== 'string' || part.length > 6_000_000 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(part))
    throw Error('Choose a smaller set and retry the upload.')
  const chunk = Buffer.from(part, 'base64')
  if (!upload) {
    if (stages.size >= 2 || offset !== 0 || chunk.length > bytes || chunk.length < 4 || chunk.readUInt32BE() !== 0x504b0304)
      throw Error('Cannot start this video archive. Wait for other uploads and try again.')
    upload = randomUUID()
    const expiry = setTimeout(() => discard(upload), 15 * 60 * 1000)
    expiry.unref()
    stages.set(upload, { parts: [], received: 0, bytes, expiry, controller: new AbortController() })
  }
  const stage = stages.get(upload)
  if (!stage || stage.busy || stage.url || bytes !== stage.bytes || offset !== stage.received ||
      !chunk.length || offset + chunk.length > bytes)
    throw Error('The video archive is incomplete or expired. Start again.')
  stage.parts.push(new Blob([chunk]))
  stage.received += chunk.length
  return { upload, received: stage.received }
}

async function uploadArchive(id, client) {
  const stage = stages.get(id)
  if (!stage || stage.busy || stage.url || stage.received !== stage.bytes)
    throw Error('Upload all the video files first.')
  stage.busy = true
  const archive = new Blob(stage.parts, { type: 'application/zip' })
  stage.parts = []
  try {
    const url = await client.storage.upload(archive, {
      lifecycle: { expiresIn: '1d' },
      onUploadProgress: ({ loaded }) => { stage.uploaded = loaded },
    })
    if (!stages.has(id)) throw Error('Upload discarded. Training did not start.')
    stage.url = resultUrl({ url })
    stage.busy = false
    return { uploaded: stage.bytes }
  } catch (error) {
    discard(id)
    throw error
  }
}

function trainingInput({ trigger, steps, rank, learningRate, ratio, resolution, upload }) {
  if (typeof trigger !== 'string' || !/^[a-zA-Z0-9_]{2,32}$/.test(trigger) ||
      ![500, 1000, 1500, 2000].includes(steps) || ![8, 16, 32, 64, 128].includes(rank) ||
      ![0.0001, 0.0002, 0.0004].includes(learningRate) || !sizes.has(ratio) ||
      !['low', 'medium', 'high'].includes(resolution))
    throw Error('Check the training word and video settings.')
  const stage = stages.get(upload)
  if (!stage?.url) throw Error('The upload is missing or already submitted. Check your fal jobs.')
  discard(upload)
  return {
    training_data_url: stage.url,
    trigger_phrase: trigger,
    number_of_steps: steps,
    learning_rate: learningRate,
    rank,
    aspect_ratio: ratio,
    resolution,
    number_of_frames: 89,
    frame_rate: 24,
    auto_scale_input: true,
    with_audio: false,
  }
}

async function renderInput({ trainer, prompt, ratio, scale, frames }, client) {
  if (!handle(trainer) || typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1500 ||
      !sizes.has(ratio) || !Number.isFinite(scale) || scale < 0.1 || scale > 2 ||
      ![73, 121, 193].includes(frames))
    throw Error('Choose a finished LTX 2.3 style and check the clip settings.')
  // Resolve the original training receipt again instead of accepting a pasted
  // URL or letting an image adapter reach the video model.
  const { data } = await client.queue.result(trainVideo, { requestId: trainer })
  return {
    prompt: prompt.trim(),
    loras: [{ path: resultUrl(data.lora_file), scale }],
    num_frames: frames,
    video_size: sizes.get(ratio),
    fps: 24,
    generate_audio: false,
    enable_prompt_expansion: false,
    enable_safety_checker: true,
  }
}

export async function videoTraining(job, client) {
  const { kind, action, requestId, upload } = job
  if (!['train-video', 'style-video'].includes(kind)) throw Error('Choose a supported video task.')
  const train = kind === 'train-video'
  const endpoint = train ? trainVideo : renderVideo
  if (train && action === 'discard') {
    discard(upload)
    return { discarded: true }
  }
  if (train && action === 'progress') {
    const stage = stages.get(upload)
    if (!stage) throw Error('Upload expired. Start again.')
    return { uploaded: stage.uploaded || 0, bytes: stage.bytes }
  }
  if (['submit', 'stage', 'upload'].includes(action)) {
    if (job.confirmed !== true || (train && job.rights !== true))
      throw Error('Confirm permission and provider charges first.')
    if (train && action === 'stage') return stagePart(job)
    if (train && action === 'upload') return uploadArchive(upload, client)
    if (action !== 'submit') throw Error('Invalid video action.')
    const input = train ? trainingInput(job) : await renderInput(job, client)
    const { request_id } = await client.queue.submit(endpoint, { input })
    if (!handle(request_id)) throw Error('Check your fal queue before submitting again.')
    return { requestId: request_id }
  }
  if (!handle(requestId)) throw Error('Check the original job ID.')
  if (action === 'cancel') {
    await client.queue.cancel(endpoint, { requestId })
    return { status: 'Cancellation requested' }
  }
  if (action !== 'status') throw Error('Invalid video action.')
  const { status, queue_position } = await client.queue.status(endpoint, { requestId })
  if (status !== 'COMPLETED') return { status, position: queue_position }
  const { data } = await client.queue.result(endpoint, { requestId })
  return { status, url: resultUrl(train ? data.lora_file : data.video) }
}
