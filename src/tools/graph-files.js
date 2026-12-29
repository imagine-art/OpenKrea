import { saveRecording } from './audio-files.js'
import { update } from 'idb-keyval'
import { soundFile } from './graph-media.js'

// A previously decoded file can still be visible while its replacement loads.
export function mediaReady(scope) {
  if (scope.querySelector('input[type=file]:disabled,[data-picture]:disabled')) {
    throw Error('Wait for your media to finish loading, then try again.')
  }
}

export function attachMedia(input, signal, onFile, note) {
  let revision = 0
  input.onchange = async () => {
    const file = input.files[0]
    if (!file) return
    const version = ++revision
    input.disabled = true
    try {
      const blob = input.accept.startsWith('video/')
        ? await (await import('./graph-video.js')).clipFile(file, signal)
        : await soundFile(file)
      if (!signal.aborted && input.isConnected && revision === version) {
        input.disabled = false
        onFile(blob)
      }
    } catch (error) {
      if (!signal.aborted && input.isConnected && revision === version) {
        input.value = ''
        note(error.message)
      }
    } finally {
      input.disabled = false
    }
  }
}

export function resultPlayers({
  db,
  save,
  openTool,
  openVideo,
  storeFiles,
  allFiles,
  signal,
  toast,
}) {
  const active = new Map()
  const forget = (id) => {
    const prior = active.get(id)
    if (!prior) return
    prior.player.pause()
    prior.player.removeAttribute('src')
    URL.revokeObjectURL(prior.url)
    active.delete(id)
  }
  const clear = () => {
    for (const id of active.keys()) forget(id)
  }
  signal.addEventListener('abort', clear, { once: true })
  function show(id, host, blob, actions = true) {
    if (signal.aborted) return
    forget(id)
    if (blob.type.startsWith('model/')) {
      const ext = blob.type === 'model/gltf-binary' ? 'glb' : blob.type.slice(6)
      const details = document.createElement('small')
      details.textContent = '3D relief · ' + Math.ceil(blob.size / 1024) + ' KB'
      const download = document.createElement('button')
      download.textContent = 'Download ' + ext.toUpperCase()
      download.onclick = () => save(blob, 'workflow-relief.' + ext)
      host.replaceChildren(details, download)
      return
    }
    const video = blob.type.startsWith('video/')
    const player = document.createElement(video ? 'video' : 'audio')
    const url = URL.createObjectURL(blob)
    active.set(id, { player, url })
    player.controls = true
    player.preload = 'metadata'
    if (video) player.playsInline = true
    player.src = url
    host.replaceChildren(player)
    if (!actions) return
    const controls = document.createElement('div')
    controls.className = 'outputActions'
    const ext = video ? (blob.type === 'video/mp4' ? 'mp4' : 'webm') : 'wav'
    const name = 'Workflow-' + id + '-' + Date.now() + '.' + ext
    const action = (title, click) => {
      const b = document.createElement('button')
      b.textContent = title
      b.onclick = click
      controls.append(b)
      return b
    }
    const keep = action('Save to Files', async () => {
      keep.disabled = true
      try {
        if (video) {
          const key = crypto.randomUUID()
          await update('video-library-v1', (items = []) => [{ id: key, blob, name }, ...items], db)
        } else await saveRecording({ allFiles, storeFiles }, blob, name)
        keep.textContent = 'Saved'
        toast('Saved in Files.')
      } catch {
        keep.disabled = false
        toast('Storage is full. Download this result instead.')
      }
    })
    action('Download ' + ext.toUpperCase(), () => save(blob, name))
    action(video ? 'Edit video' : 'Edit audio', () =>
      video ? openVideo(blob) : openTool('audio', { audio: blob }),
    )
    host.append(controls)
  }
  return { clear, forget, show }
}
