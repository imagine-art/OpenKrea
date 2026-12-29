import { get, update } from 'idb-keyval'
import { saveRecording } from './audio-files.js'
import { downloadResult, resultName } from './provider-result.js'

const finished = new Set(['CANCELED', 'CANCELLED', 'FAILED', 'EXPIRED'])
const labels = {
  IN_PROGRESS: 'Running', IN_QUEUE: 'Waiting in line',
  CANCELED: 'Cancelled', CANCELLED: 'Cancelled', EXPIRED: 'Expired', FAILED: 'Failed',
  COMPLETED: 'Ready at fal',
}
function button(text, click) {
  const el = document.createElement('button')
  el.type = 'button'
  el.textContent = text
  el.onclick = click
  return el
}

// A row owns one timer. A refresh, cancellation or remount can never submit a second job.
export function providerHistory(ctx, { clip, transfer, heading, dataURL, list }) {
  const { id, runner, db, signal, save, openVideo, openTool, $, toast, go } = ctx
  const tasks = list || $('mediaJobs')
  const key = 'jobs-' + id
  const urls = new Set()
  const timers = new Set()
  signal.addEventListener('abort', () => {
    for (const timer of timers) clearTimeout(timer)
    for (const url of urls) URL.revokeObjectURL(url)
  }, { once: true })
  const empty = () => {
    if (!tasks.children.length) tasks.textContent = 'Reviewed requests and results will appear here.'
  }
  function show(entry, prepend = false) {
    if (signal.aborted) return
    if (!tasks.children.length) tasks.replaceChildren()
    const row = document.createElement('article')
    row.className = 'studioPanel'
    row.innerHTML = '<b></b><small role="status"></small><div class="row"></div>'
    const label = row.firstChild
    const note = row.querySelector('small')
    const controls = row.lastChild
    if (prepend) tasks.prepend(row)
    else tasks.append(row)
    let timer, busy, localURL
    const persist = async changes => {
      entry = { ...entry, ...changes }
      await update(key, items => items.map(item => item.requestId === entry.requestId ? entry : item), db)
    }
    function title() {
      const position = entry.status === 'IN_QUEUE' && Number.isInteger(entry.position)
        ? ' · Queue position ' + entry.position : ''
      label.textContent = (entry.model ? entry.model + ' · ' : '') + (labels[entry.status] || entry.status) + position + ' · ' + entry.requestId
    }
    function remove() {
      controls.append(button('Remove from history', async () => {
        if (!confirm('Remove this job and its browser copy? Files you saved separately will stay.')) return
        try {
          await update(key, items => items.filter(item => item.requestId !== entry.requestId), db)
          if (localURL) {
            URL.revokeObjectURL(localURL)
            urls.delete(localURL)
          }
          row.remove()
          empty()
        } catch {
          toast('Could not remove the job. Check browser storage and try again.')
        }
      }))
    }
    function showFile() {
      const { blob } = entry
      const name = resultName(id, blob)
      const preview = row.querySelector('video, audio, img')
      if (preview) {
        localURL = URL.createObjectURL(blob)
        urls.add(localURL)
        preview.src = localURL
      }
      controls.append(button('Download ' + name.split('.').pop().toUpperCase(), () => save(blob, name)))
      if (clip) controls.append(button('Edit video', () => openVideo(blob)))
      controls.append(button('Save to Files', async event => {
        const control = event.currentTarget
        control.disabled = true
        try {
          await ctx.filesReady
          if (clip) {
            const item = { id: crypto.randomUUID(), blob, name, created: Date.now() }
            await update('video-library-v1', (list = []) => [item, ...list], db)
          } else if (['remove', 'style', 'references'].includes(id)) {
            const item = { id: crypto.randomUUID(), src: await dataURL(blob), kind: 'image', title: heading, created: Date.now() }
            const image = await createImageBitmap(blob)
            item.provenance = {
              origin: 'fal', model: entry.model || heading, requestId: entry.requestId,
              width: image.width, height: image.height,
              ...(entry.trigger && { trigger: entry.trigger }),
              ...(entry.workspaceStyle ? { workspaceStyle: entry.workspaceStyle } :
                entry.styleJob && { styleJob: entry.styleJob }),
              ...(entry.scale != null && { styleStrength: entry.scale }),
              ...(entry.conditioning && { conditioning: entry.conditioning }),
            }
            image.close()
            if (entry.recipe) item.recipe = entry.recipe
            if (entry.generationContext) item.generationContext = entry.generationContext
            await ctx.storeFiles([item, ...ctx.allFiles()])
          } else await saveRecording(ctx, blob, name)
          if (!signal.aborted) go('files')
        } catch {
          toast('Files could not save this result. Download it instead.')
          control.disabled = false
        }
      }))
      remove()
      if (transfer && !entry.kind?.startsWith('portrait-')) transfer.review(row, blob, entry)
    }
    async function retrieve() {
      if (busy || signal.aborted) return
      busy = true
      note.textContent = 'Downloading and checking the result…'
      row.querySelector('[data-retry]')?.remove()
      try {
        const blob = await downloadResult(id, entry.url, signal)
        signal.throwIfAborted()
        try {
          await persist({ blob })
          note.textContent = 'Saved in this browser.'
        } catch {
          note.textContent = 'Browser storage is full. Download your result before leaving.'
        }
      } catch {
        if (signal.aborted) return
        note.textContent = 'Could not save a readable copy. Retry the download or open the result at fal.'
        const retry = button('Retry download', retrieve)
        retry.dataset.retry = ''
        controls.append(retry)
        if (!controls.querySelector('[data-remove]')) {
          remove()
          controls.lastChild.dataset.remove = ''
        }
        return
      } finally {
        busy = false
      }
      if (!signal.aborted) {
        controls.querySelector('[data-remove]')?.remove()
        showFile()
      }
    }
    function result() {
      title()
      controls.replaceChildren()
      const link = document.createElement('a')
      link.href = entry.url
      link.target = '_blank'
      link.rel = 'noreferrer'
      link.textContent = 'Open provider result ↗'
      controls.append(link)
      if (id === 'train') {
        controls.append(button('Generate with this LoRA', () =>
          openTool('style', { weights: entry.url, trigger: entry.trigger })))
      } else if (id !== 'mesh') {
        const preview = document.createElement(clip ? 'video' : id === 'speech' ? 'audio' : 'img')
        if (preview.tagName === 'IMG') preview.alt = heading
        else {
          preview.preload = 'none'
          preview.controls = preview.playsInline = true
        }
        if (!entry.blob && preview.tagName !== 'IMG') preview.src = entry.url
        row.insertBefore(preview, controls)
      }
      if (entry.blob) {
        note.textContent = 'Saved in this browser.'
        showFile()
      } else void retrieve()
    }
    function schedule() {
      timer = setTimeout(() => {
        timers.delete(timer)
        if (signal.aborted) return
        if (document.hidden || !runner.hostedReady('fal')) return schedule()
        void check('status')
      }, 6000)
      timers.add(timer)
    }
    function pending() {
      title()
      controls.replaceChildren()
      if (finished.has(entry.status)) {
        note.textContent = 'Check your fal history before starting a new request.'
        remove()
        return
      }
      controls.append(button('Check status', () => check('status')))
      if (entry.status !== 'Cancellation requested')
        controls.append(button('Request cancellation', () => check('cancel')))
      note.textContent = runner.hostedReady('fal')
        ? 'Status updates while this page is open.' : 'Connect fal to check this request.'
      schedule()
    }
    async function check(action) {
      if (busy || signal.aborted) return
      if (!runner.hostedReady('fal')) return runner.pair('fal')
      clearTimeout(timer)
      timers.delete(timer)
      busy = controls.inert = true
      note.textContent = action === 'cancel' ? 'Requesting cancellation…' : 'Checking with fal…'
      try {
        const changes = await runner.media({ kind: entry.kind || id, requestId: entry.requestId, action },
          action === 'status' ? signal : undefined)
        await persist(changes)
      } catch (error) {
        note.textContent = error.message + ' Check the existing job again before sending another request.'
        return
      } finally {
        busy = controls.inert = false
      }
      if (!signal.aborted) entry.url ? result() : pending()
    }
    if (entry.url) result()
    else pending()
  }
  const ready = get(key, db).then((items = []) => {
    for (const item of items) show(item)
    empty()
  }).catch(() => toast('Job history is unavailable. Check your requests at fal.'))
  return async job => {
    await ready
    try {
      await update(key, (items = []) => [job, ...items.filter(x => x.requestId !== job.requestId)], db)
    } catch {
      toast('Request sent. Keep this ID and check fal before retrying. ' + job.requestId)
    }
    show(job, true)
  }
}
