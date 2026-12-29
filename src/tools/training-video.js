export async function checkClip(file, signal) {
  const player = document.createElement('video')
  const url = URL.createObjectURL(file)
  player.preload = 'metadata'
  const stop = AbortSignal.any([signal, AbortSignal.timeout(15000)])
  try {
    await new Promise((resolve, reject) => {
      const fail = () => reject(Error('Cannot preview ' + file.name + '. Try an H.264 MP4 clip.'))
      player.onloadedmetadata = () =>
        player.videoWidth && player.duration > 0 ? resolve() : fail()
      player.onerror = fail
      stop.addEventListener('abort', fail, { once: true })
      player.src = url
    })
  } finally {
    player.onerror = player.onloadedmetadata = null
    player.removeAttribute('src')
    player.load()
    URL.revokeObjectURL(url)
  }
}

// Separate the transfer from the billable submission so stopping an upload
// never queues a training job. Only acknowledged bytes enter the display.
export async function uploadClips({ runner, dataURL }, blob, signal, say) {
  let upload, timer
  const send = (action, extra) => runner.media({
    kind: 'train-video', action, upload, confirmed: true, rights: true, ...extra,
  })
  const discard = () => {
    if (upload) send('discard').catch(() => {})
  }
  const bytes = blob.size
  signal.addEventListener('abort', discard, { once: true })
  try {
    let offset = 0
    while (offset < bytes) {
      signal.throwIfAborted()
      const piece = blob.slice(offset, offset + 4 * 1024 ** 2)
      const part = (await dataURL(piece)).split(',')[1]
      signal.throwIfAborted()
      const result = await send('stage', { offset, bytes, part })
      upload = result.upload
      if (!upload || result.received !== offset + piece.size)
        throw Error('The local app could not receive the clips. Update it and try again.')
      offset = result.received
      say('Preparing video upload · ' + Math.floor(100 * offset / bytes) + '%')
    }
    signal.throwIfAborted()
    say('Sending clips to fal…')
    let active = true
    const progress = async () => {
      const result = await send('progress').catch(() => null)
      if (!active || signal.aborted) return
      if (result?.uploaded) say('Sending clips to fal · ' + Math.floor(100 * result.uploaded / bytes) + '%')
      timer = setTimeout(progress, 2000)
    }
    timer = setTimeout(progress, 2000)
    try {
      await send('upload')
    } finally {
      active = false
    }
    signal.throwIfAborted()
    return upload
  } catch (error) {
    discard()
    if (signal.aborted) throw Error('Stopped. Training did not start.')
    throw error
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', discard)
  }
}

export function videoPrompt(job, submit, connected, guard) {
  const panel = document.createElement('div')
  panel.hidden = true
  panel.className = 'trainingVideoPrompt'
  panel.innerHTML = `<label>Describe a clip<textarea rows="3" maxlength="1450"
      placeholder="A blue canoe drifts across still water."></textarea></label>
    <label>Style strength<input type="number" min="0.1" max="2" step="0.1" value="1" required></label>
    <label>Shape<select name="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select></label>
    <label>Length<select name="frames"><option value="73">3 seconds</option><option value="121" selected>5 seconds</option><option value="193">8 seconds</option></select></label>
    <small>Uses your paid fal account for one silent video. The trigger is added to your prompt.</small>
    <button class="primary" type="button">Review paid video →</button>`
  const find = (selector) => panel.querySelector(selector)
  find('[name=ratio]').value = job.ratio || '16:9'
  find('button').onclick = guard(async () => {
    if (!connected()) return
    const text = find('textarea').value.trim()
    if (!text || !find('input').checkValidity()) throw Error('Describe the clip and choose a strength from 0.1 to 2.')
    const prompt = job.trigger + ', ' + text
    const ratio = find('[name=ratio]').value
    const scale = +find('input').value
    const frames = +find('[name=frames]').value
    const trainer = job.requestId
    if (!confirm('Send “' + prompt + '” to fal with your trained LTX 2.3 style at strength ' + scale +
        ' for a ' + ratio + ' video of ' + (frames - 1) / 24 + ' seconds? This is one paid request. Check fal for the current cost.')) return
    const request = { trainer, ratio, scale, frames, prompt }
    await submit({ ...request, kind: 'style-video' }, {
      ...request, title: job.title, trigger: job.trigger, version: job.version,
    })
  })
  return panel
}
