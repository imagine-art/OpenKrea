import { option } from './controls.js'
import { liveFrame } from './live-frame.js'
import { surface } from './references.js'
import { cameras, shot, drawSequence, encodeFrames } from './shot-render.js'
import { readMovie } from './movie-reader.js'
import { wav } from './wave-file.js'

const sizes = [
  '512 × 288',
  '288 × 512',
  '256 × 256',
  '512 × 512',
  '768 × 768',
  '1024 × 768',
  '768 × 1024',
  '1024 × 1024',
]
const select = (title, choices) => ({ choices, fields: option('', title, choices) })
export const paidNames = {
  'fal-ai/flux-pro/kontext': 'Kontext Pro',
  'fal-ai/flux-kontext/dev': 'Kontext Dev',
  'fal-ai/sync-lipsync/v2': 'Lip sync 2',
  'fal-ai/kling-video/v3/standard/motion-control': 'Kling 3 Standard',
  'fal-ai/kling-video/v3/pro/motion-control': 'Kling 3 Pro',
}
function paidModel(choices) {
  return {
    choices, paid: true, run: true,
    fields: '<label>Model<select>' + choices.map(id =>
      '<option value="' + id + '">' + paidNames[id] + '</option>').join('') + '</select></label>',
  }
}
const outlet = (label, kind) => ({ label, inputs: 1, ports: [kind], output: null, fields: '' })
export const mediaNodes = {
  reference: {
    label: 'Reference edit', inputs: 2, ports: ['image', 'text'],
    ...paidModel(['fal-ai/flux-pro/kontext', 'fal-ai/flux-kontext/dev']),
  },
  lipSync: {
    label: 'Lip sync', inputs: 2, ports: ['video', 'audio'], output: 'video',
    ...paidModel(['fal-ai/sync-lipsync/v2']),
  },
  transfer: {
    label: 'Motion transfer', inputs: 2, ports: ['image', 'video'], output: 'video',
    ...paidModel(['fal-ai/kling-video/v3/standard/motion-control', 'fal-ai/kling-video/v3/pro/motion-control']),
  },
  relief: {
    ...outlet('3D relief', 'image'),
    ...select('Format', ['GLB', 'STL', 'OBJ', 'PLY', 'FBX']),
    run: true,
  },
  join: {
    label: 'Join text',
    inputs: 2,
    ports: ['text', 'text'],
    output: 'text',
    ...select('Between', ['Space', 'New line', 'Comma', 'Dash']),
  },
  split: {
    label: 'Split text',
    inputs: 1,
    ports: ['text'],
    output: 'text',
    ...select('Keep', [
      'First line',
      'Second line',
      'Third line',
      'Last line',
      'First sentence',
      'Last sentence',
    ]),
  },
  writer: {
    label: 'Local writer',
    inputs: 1,
    ports: ['text'],
    output: 'text',
    run: true,
    ...select('Token limit', ['64', '128', '256']),
  },
  textOut: outlet('Text output', 'text'),
  overlay: {
    label: 'Overlay',
    inputs: 2,
    ...select('Position', [
      'Center',
      'Top left',
      'Top right',
      'Bottom left',
      'Bottom right',
      'Fit',
    ]),
  },
  mask: {
    label: 'Image mask',
    inputs: 2,
    ...select('Mask', ['White keeps', 'Black keeps', 'Alpha keeps', 'Alpha removes']),
  },
  subject: {
    label: 'Find subject',
    inputs: 1,
    run: true,
    ...select('Trim edge', ['0', '-20', '-10', '10', '20']),
  },
  cutout: {
    label: 'Cutout',
    inputs: 1,
    run: true,
    ...select('Tolerance', ['42', '10', '25', '60', '90']),
  },
  resize: { label: 'Resize', inputs: 1, ...select('Crop to', sizes) },
  upscale: {
    label: 'AI upscale',
    inputs: 1,
    fields: '<small>RDN · 2× · up to 1024 px in</small>',
    run: true,
  },
  motion: {
    label: 'Camera clip',
    inputs: 1,
    output: 'video',
    ...select('Move', Object.keys(cameras)),
    run: true,
  },
  clip: {
    label: 'Video input',
    inputs: 0,
    output: 'video',
    fields:
      '<input type="file" aria-label="Choose video" accept="video/mp4,video/webm"><small>MP4 or WebM · 40 MB · 45 s · 1920 px</small>',
  },
  frame: {
    label: 'Extract frame',
    inputs: 1,
    ports: ['video'],
    run: true,
    ...select('Position', ['0%', '25%', '50%', '75%', '100%']),
  },
  trim: {
    label: 'Trim clip',
    inputs: 1,
    ports: ['video'],
    output: 'video',
    run: true,
    ...select('Format', ['WebM', 'MP4']),
  },
  stitch: {
    label: 'Stitch clips',
    inputs: 2,
    ports: ['video', 'video'],
    output: 'video',
    run: true,
    ...select('Format', ['WebM', 'MP4']),
  },
  recording: {
    label: 'Audio input',
    inputs: 0,
    output: 'audio',
    fields:
      '<input type="file" aria-label="Choose sound" accept="audio/*"><small>WAV, MP3 or compatible sound · up to 45 s</small>',
  },
  narration: {
    label: 'Speech',
    inputs: 1,
    ports: ['text'],
    output: 'audio',
    ...select('Speed', ['1', '0.75', '1.25', '1.5']),
    run: true,
  },
  wan: {
    label: 'Wan clip',
    inputs: 2,
    ports: ['image', 'text'],
    output: 'video',
    ...select('Seconds', ['3', '4', '5']),
    run: true,
  },
  mux: {
    label: 'Set soundtrack',
    inputs: 2,
    ports: ['video', 'audio'],
    output: 'video',
    ...select('Format', ['WebM', 'MP4']),
    run: true,
  },
  audioOut: outlet('Audio output', 'audio'),
  videoOut: outlet('Video output', 'video'),
}
mediaNodes.reference.fields += '<small>Paid · Requires a fal key · Image and edit instructions</small>'
mediaNodes.transfer.fields += '<small>Paid · Requires a fal key · Portrait and motion clip, 3–30 s</small>'
mediaNodes.lipSync.fields += '<small>Paid · Requires a fal key · Clip and voice recording</small>'
mediaNodes.relief.fields += '<small>Open surface · 32,768 triangles</small>'
mediaNodes.overlay.fields += '<small>Base first, overlay second</small>'
mediaNodes.mask.fields += '<small>Image first, mask second</small>'
mediaNodes.writer.fields += '<small>SmolLM2 · 367 MB on first use</small>'
mediaNodes.trim.fields +=
  '<label>Start %<input name="from" type="number" min="0" max="99" value="0" required></label><label>End %<input name="to" type="number" min="1" max="100" value="50" required></label>'
mediaNodes.stitch.fields += '<small>First then second · up to 45 s</small>'
mediaNodes.subject.fields += '<small>U²-NetP · 4.6 MB on first use</small>'
mediaNodes.cutout.fields += '<small>Plain backdrop · Transparent PNG</small>'
mediaNodes.motion.fields += '<small>Browser · 3 s · WebM</small>'
mediaNodes.narration.fields += '<small>English · 124 MB on first use</small>'
mediaNodes.wan.fields +=
  '<label>Seed<input name="seed" type="number" min="0" max="2147483647" value="1" required></label><small>Local model · Silent MP4</small>'
mediaNodes.mux.fields += '<small>Replaces sound, cut to clip length</small>'

export function validateMedia(node, n) {
  const spec = mediaNodes[n.type]
  if (spec.choices) {
    if (!spec.choices.includes(n.value))
      throw Error('Choose a valid setting for ' + spec.label + '.')
    node.value = n.value
  }
  if (n.type === 'trim') {
    if (
      !Number.isInteger(n.from) ||
      !Number.isInteger(n.to) ||
      n.from < 0 ||
      n.to > 100 ||
      n.from >= n.to
    )
      throw Error('Set a trim start before the end, from 0 to 100 percent.')
    node.from = n.from
    node.to = n.to
  }
  if (n.type === 'wan') {
    if (!Number.isInteger(n.seed) || n.seed < 0 || n.seed > 2147483647)
      throw Error('Choose an integer seed from 0 to 2147483647.')
    node.seed = n.seed
  }
}
export async function soundFile(file) {
  if (!file || file.size > 40000000) throw Error('Choose an audio file under 40 MB.')
  const context = new OfflineAudioContext(2, 1, 48000)
  const decoded = await context.decodeAudioData(await file.arrayBuffer()).catch(() => null)
  if (!decoded || decoded.duration < 0.01 || decoded.duration > 45)
    throw Error('Use a playable sound from 0.01 to 45 seconds long.')
  return wav(decoded, 0, decoded.duration, 1, false)
}
async function encodeTrack(video, sound, format, signal, progress) {
  const reader = await readMovie(video, signal)
  try {
    if (reader.duration > 45) throw Error('Use a video of 45 seconds or less.')
    // MP4 needs an even width and height. Round up by a pixel, as for an odd clip.
    const even = (n) => n + (n % 2)
    const canvas = surface(even(reader.video.videoWidth), even(reader.video.videoHeight))
    const context = new OfflineAudioContext(2, Math.ceil(reader.duration * 48000), 48000)
    const source = context.createBufferSource()
    source.buffer = await context.decodeAudioData(await sound.arrayBuffer())
    source.connect(context.destination)
    source.start()
    const audio = await context.startRendering()
    signal.throwIfAborted()
    return await encodeFrames({
      canvas,
      total: reader.duration,
      format: format.toLowerCase(),
      audio,
      signal,
      progress,
      draw: async (time) =>
        canvas.getContext('2d').drawImage(await reader.seek(time), 0, 0, canvas.width, canvas.height),
    })
  } finally {
    reader.close()
  }
}
function delay(signal, ms) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, ms)
    function cancel() {
      clearTimeout(timer)
      reject(signal.reason)
    }
    signal.addEventListener('abort', cancel, { once: true })
  })
}
export async function checkWan(runner, signal) {
  if (!runner.launched())
    throw Error('Open the local app and choose Video → Local video to set up Wan.')
  const status = await runner.videoRequest({ action: 'inspect' }, signal)
  if (status.model !== 'wan-t2v' || status.license !== 'Apache-2.0' || !status.ready)
    throw Error('Open Video → Local video to set up Wan, then retry.')
}
async function wanClip(n, [image, prompt], runner, signal, note) {
  const ratio = image.width === image.height ? '1:1' : image.width > image.height ? '16:9' : '9:16'
  const scale = Math.min(1, 1024 / Math.max(image.width, image.height))
  const frame = liveFrame(image, {
    width: Math.round(image.width * scale),
    height: Math.round(image.height * scale),
  })
  const ref = frame.toDataURL('image/jpeg', 0.95)
  signal.throwIfAborted()
  // Let acceptance finish so Stop can use the returned handle even if the
  // user closes the workspace while the local service is accepting the job.
  const answer = await runner.videoRequest({
    action: 'submit',
    prompt,
    ratio,
    seconds: +n.value,
    seed: n.seed,
    images: [ref],
  })
  if (!/^[\w-]{1,128}$/.test(answer?.id || ''))
    throw Error('The video service did not accept the clip.')
  const id = answer.id
  const started = performance.now()
  let finished = false
  try {
    for (let i = 0; i < 1200; i++) {
      signal.throwIfAborted()
      const response = await runner.videoRequest({ action: 'status', id }, signal)
      finished = ['failed', 'completed', 'cancelled'].includes(response.state)
      if (response.state === 'completed' && response.video?.startsWith('data:video/mp4;base64,')) {
        const video = await (await fetch(response.video)).blob()
        if (video.size > 0) return video
      }
      if (response.state !== 'pending')
        throw Error(response.reason || 'The local clip failed. Retry the video step.')
      note('Rendering local video · ' + Math.floor((performance.now() - started) / 1000) + ' s')
      await delay(signal, 2000)
    }
    throw Error('The local video is taking too long. Check the local queue.')
  } catch (error) {
    if (finished) throw error
    try {
      const response = await runner.videoRequest({ action: 'cancel', id })
      if (response.state !== 'cancelled') throw Error('Cancellation not confirmed.')
    } catch (cause) {
      const message = signal.aborted ? 'Workflow stopped.' : error.message
      const warning = Error(message + ' The clip may still be running. Check the local video queue before retrying.', { cause })
      warning.cancelFailed = true
      throw warning
    }
    throw error
  }
}
export async function mediaStep({ n, inputs, source, runner, signal, note }) {
  const progress = (p) => note(mediaNodes[n.type].label + ' · ' + p + '%')
  switch (n.type) {
    case 'relief': {
      const { exportRelief } = await import('./relief.js')
      signal.throwIfAborted()
      return exportRelief(inputs[0], n.value)
    }
    case 'writer': {
      const { draft } = await import('./graph-text.js')
      return draft(inputs[0], +n.value, runner, signal, note)
    }
    case 'join':
    case 'split': {
      const { combine, split } = await import('./graph-text.js')
      return n.type === 'join' ? combine(inputs, n.value) : split(inputs[0], n.value)
    }
    case 'overlay':
    case 'mask': {
      const { overlay, applyMask } = await import('./graph-layers.js')
      return n.type === 'overlay' ? overlay(inputs, n.value) : applyMask(inputs, n.value)
    }
    case 'subject': {
      const [{ subjectMask }, { composeCutout }] = await Promise.all([
        import('./subject.js'),
        import('./cutout.js'),
      ])
      signal.throwIfAborted()
      return composeCutout(inputs[0], await subjectMask(inputs[0], signal, note, +n.value))
    }
    case 'cutout': {
      const { composeCutout, edgeMask } = await import('./cutout.js')
      signal.throwIfAborted()
      return composeCutout(inputs[0], edgeMask(inputs[0], +n.value))
    }
    case 'resize': {
      const [width, height] = n.value.split(' × ').map(Number)
      const canvas = surface(width, height)
      canvas.getContext('2d').drawImage(liveFrame(inputs[0], { width, height }), 0, 0)
      return canvas
    }
    case 'upscale': {
      if (Math.max(inputs[0].width, inputs[0].height) > 1024)
        throw Error('Add Resize before AI upscale and choose up to 1024 pixels.')
      const { upscale } = await import('./upscale.js')
      signal.throwIfAborted()
      return upscale(inputs[0], signal, progress)
    }
    case 'motion': {
      const image = inputs[0]
      const scale = Math.min(1, 1280 / Math.max(image.width, image.height))
      const canvas = surface(
        2 * Math.round((image.width * scale) / 2),
        2 * Math.round((image.height * scale) / 2),
      )
      const shots = [shot('source', n.value)],
        images = new Map([['source', image]])
      return encodeFrames({
        canvas,
        total: 3,
        format: 'webm',
        signal,
        progress,
        draw: (time) => drawSequence(canvas, shots, images, time),
      })
    }
    case 'frame':
    case 'trim':
    case 'stitch': {
      const { cutClips } = await import('./graph-video.js')
      return cutClips(n, inputs, signal, progress)
    }
    case 'clip':
    case 'recording':
      return source
    case 'narration': {
      const { speak } = await import('../local/voice/client.ts')
      signal.throwIfAborted()
      return speak({
        text: inputs[0],
        voice: 'af_heart',
        speed: +n.value,
        signal,
        localFiles: runner.launched(),
        onStatus: note,
      })
    }
    case 'wan':
      return wanClip(n, inputs, runner, signal, note)
    case 'mux':
      return encodeTrack(inputs[0], inputs[1], n.value, signal, progress)
    case 'textOut':
    case 'audioOut':
    case 'videoOut':
      return inputs[0]
  }
}
