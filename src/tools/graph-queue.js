import { readMovie } from './movie-reader.js'
import { mediaNodes } from './graph-media.js'
import { reviewHosted, rateLabel } from './hosted-images.js'

const encode = blob => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onerror = () => reject(Error('Could not read this file.'))
  reader.onload = () => resolve(reader.result)
  reader.readAsDataURL(blob)
})

async function preview(n, inputs, signal) {
  const payload = {}
  const info = []
  let seconds
  const ports = n.type === 'interpolate' ? ['video'] : mediaNodes[n.type].ports
  for (const [i, kind] of ports.entries()) {
    const input = inputs[i]
    if (kind === 'text') {
      info.push(input)
      payload.prompt = input
    } else if (kind === 'image') {
      info.push('Image · ' + input.width + ' × ' + input.height)
      payload.image = input.toDataURL()
    } else {
      if (input.size > 12000000) throw Error('Trim your media to under 12 MB before upload.')
      if (kind === 'video') {
        const reader = await readMovie(input, signal)
        seconds = reader.duration
        reader.close()
        if (n.type === 'transfer' && (seconds < 3 || seconds > 30))
          throw Error('Choose a motion clip between 3 and 30 seconds long.')
      }
      info.push(input.type + ' · ' + Math.ceil(input.size / 1024) + ' KB' +
        (kind === 'video' ? ' · ' + seconds.toFixed(2) + ' s' : ''))
      payload[kind] = await encode(input)
    }
  }
  if (JSON.stringify(payload).length > 16 * 1024 * 1024 - 8192)
    throw Error('Use less than 12 MB of combined media. Try a shorter clip.')
  return { payload, seconds, prompt: info.join('\n') }
}

async function download(url, image, signal) {
  if (!/^https:\/\/(?:[\w-]+\.)*fal\.media\//i.test(url)) throw Error('Unexpected result address.')
  const response = await fetch(url, { credentials: 'omit', redirect: 'error', signal })
  const blob = await response.blob()
  if (!response.ok || !blob.size || !(image ? /^image\/(png|jpeg|webp)$/ : /^video\/(mp4|webm)$/).test(blob.type))
    throw Error('Could not download the result.')
  if (!image) return blob
  const canvas = document.createElement('canvas')
  const bitmap = await createImageBitmap(blob)
  canvas.width = bitmap.width
  canvas.height = bitmap.height
  canvas.getContext('2d').drawImage(bitmap, 0, 0)
  bitmap.close()
  return canvas
}

// Receipts live alongside this run's cache. A transient poll or download error
// must resume the original request, even if the user presses Run graph again.
export async function paidStep({ n, inputs, runner, signal, note, cache }) {
  const slot = 'receipt-' + n.id
  const endpoint = n.value
  const send = runner.graphSession()
  const call = (action, body) => send({ workflow: true, kind: n.type, endpoint, action, ...body })
  let receipt = cache.get(slot)
  if (receipt?.endpoint !== endpoint || receipt?.inputs.some((v, i) => inputs[i] !== v))
    receipt = undefined
  if (!receipt) {
    const { payload, seconds, prompt } = await preview(n, inputs, signal)
    signal.throwIfAborted()
    note('Checking the current fal price…')
    const price = await call('rate')
    await reviewHosted({
      id: n.id, signal, prompt, endpoint,
      price: rateLabel(price, n.type === 'interpolate' ? undefined : seconds),
      attachments: payload,
    })
    signal.throwIfAborted()
    note('Submitting to fal…')
    const params = n.type === 'interpolate' ? { frames: n.frames } : {}
    const { requestId } = await call('submit', { ...payload, ...params, price, confirmed: true, rights: true })
      .catch(error => { throw Error(error.message + ' Check the fal queue before approving another request.') })
    if (!/^[\w-]{1,128}$/.test(requestId || '')) throw Error('Check your fal history before retrying.')
    receipt = { requestId, inputs, endpoint }
    cache.set(slot, receipt)
  }
  const { requestId } = receipt
  try {
    for (let i = 0; i < 900; i++) {
      signal.throwIfAborted()
      const job = await call('status', { requestId })
      signal.throwIfAborted()
      if (job.status === 'COMPLETED') {
        const result = await download(job.url, n.type === 'reference', signal)
        cache.delete(slot)
        return result
      }
      if (!['IN_QUEUE', 'IN_PROGRESS'].includes(job.status)) {
        cache.delete(slot)
        throw Error('The job ended. Review a new request to try again.')
      }
      note((job.status === 'IN_QUEUE' ? 'Queued' : 'Rendering') + ' · fal ' + requestId)
      await new Promise(resolve => setTimeout(resolve, 1500))
    }
    throw Error('Still waiting. Retry to check the same job.')
  } catch (e) {
    if (signal.aborted) {
      await call('cancel', { requestId }).then(() => cache.delete(slot)).catch(() => {})
      throw signal.reason
    }
    throw Error(e.message + ' · fal job ' + requestId)
  }
}
