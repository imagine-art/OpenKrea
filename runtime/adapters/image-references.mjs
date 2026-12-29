// fal-js handles nested Blob uploads and the job queue. See NOTICE-image-references.txt.
// Only select hosted model files here. A document cannot supply a URL or weights path.
import { imageSize } from 'image-size'
import { graphRate } from './graph-fal.mjs'
import { validateBoxes } from './region-layout.mjs'

const models = {
  references: 'fal-ai/lora',
  layout: 'blackforestlabs/flux-3/klein/edit-image/lora',
  'krea2-turbo': 'krea/v2/medium/turbo/text-to-image',
  'krea2-medium': 'krea/v2/medium/text-to-image',
  'krea2-large': 'krea/v2/large/text-to-image',
}
const sizes = ['square', 'square_hd', 'landscape_4_3', 'portrait_4_3', 'landscape_16_9', 'portrait_16_9']
// All three styles target exactly the same SDXL base as the ViT-H adapters.
// Resolve only these pinned files, never a URL or a FLUX training result from a draft.
const styles = {
  watercolor: 'https://huggingface.co/ostris/watercolor_style_lora_sdxl/resolve/0b65af0ac64347c8a35b82b4695ef5eadeffd5d7/watercolor_v1_sdxl.safetensors',
  crayon: 'https://huggingface.co/ostris/crayon_style_lora_sdxl/resolve/aef7fd10d197d2a80b008e9e8f0575da0a312025/crayons_v1_sdxl.safetensors',
  embroidery: 'https://huggingface.co/ostris/embroidery_style_lora_sdxl/resolve/757dd6cdb7701bd958eeaf47bac8ef369f24db4f/embroidered_style_v1_sdxl.safetensors',
}
// Both Plus variants use ViT-H, not the original SDXL adapter's bigG encoder.
const encoder = {
  image_encoder_path: 'h94/IP-Adapter',
  image_encoder_subfolder: 'models/image_encoder',
  image_encoder_weight_name: 'model.safetensors',
}

function picture(src) {
  const match = typeof src === 'string' &&
    /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(src)
  const invalid = 'Choose a PNG, JPEG or WebP picture.'
  if (!match) throw Error(invalid)
  const bytes = Buffer.from(match[2], 'base64')
  let dims
  try {
    dims = imageSize(bytes)
  } catch {
    throw Error(invalid)
  }
  if (!dims.width || !dims.height || Math.max(dims.width, dims.height) > 2048 ||
      bytes.toString('base64') !== match[2] || (dims.type === 'jpg' ? 'jpeg' : dims.type) !== match[1])
    throw Error(invalid)
  return { file: new Blob([bytes], { type: 'image/' + match[1] }), ...dims }
}

function references(request, format) {
  if (!sizes.includes(request.shape)) throw Error('Choose a supported image shape.')
  const adapters = []
  for (const key of ['appearance', 'identity']) {
    if (!request[key]) continue
    const scale = request[key + 'Weight']
    if (!Number.isFinite(scale) || scale < 0.05 || scale > 1)
      throw Error('Choose a reference weight from 5% to 100%.')
    adapters.push({
      ...encoder,
      path: 'h94/IP-Adapter',
      subfolder: 'sdxl_models',
      weight_name: key === 'identity'
        ? 'ip-adapter-plus-face_sdxl_vit-h.safetensors'
        : 'ip-adapter-plus_sdxl_vit-h.safetensors',
      image_url: picture(request[key]).file,
      scale,
    })
  }
  const { style, scale } = request
  if (style !== undefined) {
    if (typeof style !== 'string' || !Object.hasOwn(styles, style))
      throw Error('Choose a compatible SDXL style.')
    if (!Number.isFinite(scale) || scale < 0.05 || scale > 1.5)
      throw Error('Set the trained style between 5% and 150%.')
  } else if (!adapters.length) throw Error('Add a style picture, portrait or trained style first.')
  return {
    model_name: 'stabilityai/stable-diffusion-xl-base-1.0',
    image_size: request.shape,
    image_format: format,
    ...(adapters.length && { ...encoder, ip_adapter: adapters }),
    ...(style && { loras: [{ path: styles[style], scale }] }),
  }
}

// The generated IPAdapter type in fal-js 1.11.0 is shared across models.
// fal-ai/lora has its own field names, with the encoder only at the top level.
// Map the files once so fal-js still handles their uploads and queue retries.
// https://fal.ai/models/fal-ai/lora/api#schema
export function referenceClient(client) {
  return {
    queue: {
      ...client.queue,
      submit(endpoint, { input }) {
        if (endpoint === models.references && input.ip_adapter) {
          const ip_adapter = input.ip_adapter.map(({ path, subfolder, weight_name, scale, image_url }) => ({
            path, model_subfolder: subfolder, weight_name, scale, ip_adapter_image_url: image_url,
          }))
          input = { ...input, ip_adapter }
        }
        return client.queue.submit(endpoint, { input })
      },
    },
  }
}

// These are direct controls on the three hosted Krea 2 endpoints. A local
// board contributes individual images, never a supposed remote board UUID.
function styleMix({ ratio, creativity, intensity, complexity, movement, pictures = [] }) {
  if (!['1:1', '4:3', '3:2', '16:9', '2.35:1', '4:5', '3:4', '2:3', '9:16'].includes(ratio))
    throw Error('Choose a supported image shape.')
  if (!['raw', 'low', 'medium', 'high'].includes(creativity))
    throw Error('Choose how closely to follow the prompt.')
  if (![intensity, complexity, movement].every(value => Number.isInteger(value) && Math.abs(value) <= 100))
    throw Error('Keep each image control between −100 and 100.')
  if (!Array.isArray(pictures) || pictures.length > 10)
    throw Error('Choose up to ten style pictures.')
  const image_style_references = pictures.map(item => {
    if (!Number.isFinite(item?.strength) || Math.abs(item.strength) > 1)
      throw Error('Keep picture influence between −100% and 100%.')
    return { image_url: picture(item.image).file, strength: item.strength }
  })
  return { aspect_ratio: ratio, creativity, intensity, complexity, movement, image_style_references }
}

function layout({ source, boxes }, format) {
  const { file, width, height } = picture(source)
  const bounding_boxes = validateBoxes(boxes, width, height)
  if (!bounding_boxes?.length) throw Error('Add a region first.')
  return {
    image_urls: [file],
    bounding_boxes,
    output_format: format,
    enable_prompt_expansion: false,
  }
}

export async function runReferences(request, client, env) {
  const { action, kind, requestId, prompt, seed, format = 'png' } = request
  if (typeof kind !== 'string' || !Object.hasOwn(models, kind))
    throw Error('Choose a reference or layout tool.')
  const endpoint = models[kind]
  if (action === 'rate') return graphRate(endpoint, env.FAL_KEY)
  if (action === 'submit') {
    if (request.confirmed !== true || request.rights !== true)
      throw Error('Confirm permission and provider charges before sending.')
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 2000)
      throw Error('Enter an instruction of up to 2,000 characters.')
    if (seed !== undefined && (!Number.isSafeInteger(seed) || seed < 0 || seed > 2147483647))
      throw Error('Choose a seed between 0 and 2147483647.')
    if (!['jpeg', 'png'].includes(format)) throw Error('Choose PNG or JPEG.')
    if (kind !== 'references' && request.style !== undefined)
      throw Error('Use SDXL for that trained style. This model uses different weights.')
    if (kind.startsWith('krea2-') && request.format !== undefined)
      throw Error('Krea 2 chooses its own image format.')
    const input = {
      prompt: prompt.trim(),
      ...(seed !== undefined && { seed }),
      enable_safety_checker: true,
      ...(kind === 'layout' ? layout(request, format) :
        kind === 'references' ? references(request, format) : styleMix(request)),
    }
    const { request_id } = await client.queue.submit(endpoint, { input })
    if (typeof request_id !== 'string' || !/^[\w-]{1,128}$/.test(request_id))
      throw Error('Check your fal queue before submitting again.')
    return { requestId: request_id }
  }
  if (typeof requestId !== 'string' || !/^[\w-]{1,128}$/.test(requestId))
    throw Error('Invalid reference job.')
  if (action === 'cancel') {
    await client.queue.cancel(endpoint, { requestId })
    return { status: 'Cancellation requested' }
  }
  if (action !== 'status') throw Error('Unknown reference action.')
  const { status, error, queue_position } = await client.queue.status(endpoint, { requestId })
  if (error) return { status: 'FAILED' }
  if (status !== 'COMPLETED') return {
    status,
    ...(status === 'IN_QUEUE' && Number.isInteger(queue_position) && { position: queue_position }),
  }
  const { data } = await client.queue.result(endpoint, { requestId })
  const url = data?.images?.[0]?.url
  if (data?.has_nsfw_concepts?.[0] || typeof url !== 'string' || !/^https:\/\/(?:[\w-]+\.)*fal\.media\//i.test(url))
    throw Error('No usable image returned. Check your fal queue.')
  return { status, url }
}
