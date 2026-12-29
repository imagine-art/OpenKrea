import { getMany, update } from 'idb-keyval'
import { videoPrompt } from './training-video.js'

// Keep the existing image queue key for the style sidebar. Requests are
// resumed by provider ID. A status check never repeats a paid submission.
const keyFor = (kind) => kind === 'train' ? 'jobs-train' : 'jobs-video-styles'
const modelName = (job) => job.kind === 'train' ? 'FLUX' : 'LTX 2.3'
const storeJob = (job, db) => update(keyFor(job.kind), (items = []) => [
  job, ...items.filter((old) => old.requestId !== job.requestId),
], db)

export function trainingJobs(ctx, reopen) {
  const { $, db, signal, runner, openTool, toast, allFiles, filesReady, storeFiles } = ctx
  const list = $('mediaJobs')
  let generation = 0
  const checking = new Set()
  const guard = (fn) => async (event) => {
    const button = event.currentTarget
    button.disabled = true
    try {
      await fn(button)
    } catch (error) {
      if (!signal.aborted) toast(error.message)
    } finally {
      button.disabled = false
    }
  }

  async function submit(request, recipe) {
    let receipt
    try {
      receipt = await runner.media({ ...request, action: 'submit', confirmed: true })
    } catch (error) {
      throw Error(error.message + ' Check your fal jobs before submitting again.')
    }
    const job = { ...receipt, ...recipe, status: 'Submitted', kind: request.kind, created: Date.now() }
    try {
      await storeJob(job, db)
    } catch {
      throw Error('fal accepted job ' + receipt.requestId + '. Save this ID and check fal before retrying.')
    }
    await refresh()
    return receipt
  }

  async function saveResult(job) {
    const response = await fetch(job.url, { credentials: 'omit', signal })
    if (!response.ok) throw Error('Open the provider result to check if the file is still available.')
    const file = await response.blob()
    if (!file.size || /^(text\/|application\/json)/.test(file.type))
      throw Error('This file is unavailable. Check the job on fal.')
    await filesReady
    signal.throwIfAborted()
    const id = crypto.randomUUID()
    const clip = job.kind === 'style-video'
    if (clip && !['video/mp4', 'application/octet-stream'].includes(file.type))
      throw Error('Open the provider result to download this video.')
    const row = {
      id, blobKey: 'attachment-' + id, kind: 'attachment', title: job.trigger + (clip ? '.mp4' : '.safetensors'),
      created: Date.now(), size: file.size, mime: clip ? 'video/mp4' : file.type, collection: 'Trained styles',
      provenance: {
        origin: 'fal', model: modelName(job), trigger: job.trigger, requestId: job.requestId,
        kind: job.kind, trainer: job.trainer, version: job.version, steps: job.steps,
        prompt: job.prompt, styleStrength: job.scale,
      },
    }
    await storeFiles([row, ...allFiles()], [[row.blobKey, file]])
    toast('Saved to Files.')
  }

  function jobRow(entry, versions) {
    const job = { kind: 'train', ...entry }
    const row = document.createElement('div')
    row.className = 'studioPanel trainingVersion'
    const title = document.createElement('h3')
    title.textContent = [job.title, modelName(job), job.trigger, job.steps ? job.steps + ' steps' : job.prompt].filter(Boolean).join(' · ')
    const status = document.createElement('output')
    const position = Number.isInteger(job.position) ? ' · Queue position ' + job.position : ''
    status.textContent = job.status + position + ' · ' + job.requestId
    const actions = document.createElement('div')
    actions.className = 'row'
    row.append(title, status, actions)
    function action(label, fn) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = label
      button.onclick = guard(fn)
      actions.append(button)
    }
    if (job.version && versions.has(job.version)) action('Edit and retrain', () => reopen(job.version))
    if (job.url) {
      const link = document.createElement('a')
      link.href = job.url
      link.target = '_blank'
      link.rel = 'noreferrer'
      link.textContent = 'Open provider result ↗'
      row.append(link)
      action('Save to Files', () => saveResult(job))
      if (job.kind === 'train') {
        action('Generate with this LoRA', () =>
          openTool('style', { weights: job.url, trigger: job.trigger, styleJob: job.requestId }))
      } else if (job.kind === 'train-video') {
        const prompt = videoPrompt(job, submit, () => {
          if (runner.hostedReady('fal')) return true
          runner.pair('fal')
          return false
        }, guard)
        row.append(prompt)
        action('Generate video with this style', (button) => {
          prompt.hidden = !prompt.hidden
          button.setAttribute('aria-expanded', String(!prompt.hidden))
          if (!prompt.hidden) prompt.querySelector('textarea').focus()
        })
      } else {
        const player = document.createElement('video')
        player.src = job.url
        player.controls = player.playsInline = true
        player.preload = 'none'
        row.append(player)
      }
      return row
    }
    async function run(command) {
      if (!runner.hostedReady('fal')) return runner.pair('fal')
      if (checking.has(job.requestId)) return
      checking.add(job.requestId)
      try {
        status.textContent = (command === 'status' ? 'Checking fal…' : 'Requesting cancellation…') +
          ' · ' + job.requestId
        const result = await runner.media({ action: command, requestId: job.requestId, kind: job.kind })
        await storeJob({ ...job, ...result }, db)
        await refresh()
      } catch (error) {
        status.textContent = [job.requestId, error.message, 'Check fal before starting again.'].join(' · ')
      } finally {
        checking.delete(job.requestId)
      }
    }
    action('Check status', () => run('status'))
    action('Request cancellation', () => run('cancel'))
    return row
  }
  async function refresh() {
    const revision = ++generation
    const [images = [], video = [], saved = []] = await getMany(
      ['jobs-train', 'jobs-video-styles', 'training-versions-v1'], db)
    const versions = new Set(saved.map((entry) => entry.id))
    const jobs = [...images, ...video].sort((a, b) => (b.created || 0) - (a.created || 0))
    if (signal.aborted || generation !== revision) return
    list.replaceChildren(...jobs.map((entry) => jobRow(entry, versions)))
    if (!jobs.length) list.textContent = 'Submitted jobs will appear here. Reopen a saved set to train again.'
  }
  return { refresh, submit }
}
