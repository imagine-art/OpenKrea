import { css, signal as reactive } from '@benev/slate'
import { OmniTimeline } from '../../vendor/omniclip/s/components/omni-timeline/component.ts'
import { omnislate } from '../../vendor/omniclip/s/context/context.ts'
import { historical_state, non_historical_state } from '../../vendor/omniclip/s/context/state.ts'
import { historical, non_historical } from '../../vendor/omniclip/s/context/actions.ts'
import { Timeline } from '../../vendor/omniclip/s/context/controllers/timeline/controller.ts'

const length = ({ effects }) => Math.max(0, ...effects.map(e => e.start_at_position + e.end - e.start))
const id = () => crypto.randomUUID()

// Persist the cut, never a blob URL or a live controller. A pre-timeline draft
// becomes one uncut source, with its original render range in the inspector.
function effect(key, file, at, track) {
  const duration = file.duration * 1000
  return { id: id(), kind: 'video', file_hash: key, name: file.blob.name || 'Video clip',
    duration, raw_duration: duration, frames: Math.ceil(24 * file.duration),
    start: 0, end: duration, start_at_position: at, track }
}

export function videoTimeline(host, { signal, seek, stop, edited, note, history, undo, redo }) {
  const urls = new Map()
  let files = new Map()
  let project = structuredClone(historical_state)
  let selected, pending, initial
  const view = { ...structuredClone(non_historical_state), timebase: 24 }
  const state = reactive({})
  const refresh = () => {
    state.value = { ...project, ...view,
      selected_effect: project.effects.find(e => e.id === selected) || null }
  }
  const media = {
    get_file: key => files.get(key)?.blob,
    url(key) {
      if (!urls.has(key)) urls.set(key, URL.createObjectURL(files.get(key).blob))
      return urls.get(key)
    },
  }
  function release() {
    for (const url of urls.values()) URL.revokeObjectURL(url)
    urls.clear()
  }
  // One drag or split dispatches several Omniclip actions. Keep them in a
  // single undo step and never mutate the state captured by a controller.
  function commit() {
    if (!pending || signal.aborted) return
    const next = pending
    pending = null
    for (const clip of next.effects) {
      clip.start_at_position = Math.max(0, clip.start_at_position)
      clip.end = Math.min(clip.end, clip.duration)
      if (!(clip.start >= 0 && clip.start < clip.end) || !next.tracks[clip.track]) {
        refresh()
        return note('Keep at least one frame in each clip.')
      }
    }
    if (JSON.stringify(project) === JSON.stringify(next)) return refresh()
    project = next
    refresh()
    edited()
  }
  function change(apply) {
    if (!pending) {
      pending = structuredClone(project)
      queueMicrotask(commit)
    }
    apply(pending)
  }
  const actions = {}
  for (const [key, action] of Object.entries(historical))
    actions[key] = (...args) => change(next => action(next)(...args))
  for (const [key, action] of Object.entries(non_historical)) {
    actions[key] = (...args) => {
      if (key === 'set_timecode') return seek(args[0] / 1000)
      if (key === 'set_is_playing' && !args[0]) stop()
      if (key === 'set_selected_effect') selected = args[0]?.id
      else action(view)(...args)
      refresh()
    }
  }
  const timeline = new Timeline(actions, media)
  for (const name of ['split', 'remove_selected_effect', 'set_proposed_timecode']) {
    const run = timeline[name].bind(timeline)
    timeline[name] = (...args) => {
      const current = state.value
      const target = name === 'set_proposed_timecode' ? args[0].grabbed.effect :
        current.selected_effect || current.effects.find(e => e.start_at_position <= view.timecode &&
          e.start_at_position + e.end - e.start > view.timecode)
      if (current.tracks[target?.track]?.locked ||
        (name === 'set_proposed_timecode' && current.tracks[args[1].proposed_place.track]?.locked))
        return note('Unlock the track before changing it.')
      run(...args)
      if (name === 'split' && !pending) note('Place the playhead inside the clip you want to split.')
    }
  }
  refresh()
  omnislate.context = {
    theme: css`:host { font-family: inherit; --bg-a: #191919; --alpha: #68aaff; color: #eee }
      button { font: inherit; color: inherit; cursor: pointer } button:disabled { cursor: default }
      @media (max-width: 560px) { .toolbar .tools .flex { gap: 4px } }`,
    get state() { return state.value },
    actions, history, undo, redo, controllers: { timeline, media },
    clear_project() {
      if (!confirm('Remove all clips and tracks from this timeline? You can undo this.')) return
      selected = null
      actions.set_effects([])
      actions.remove_tracks()
    },
  }
  if (!customElements.get('openkrea-timeline')) customElements.define('openkrea-timeline', OmniTimeline)
  const element = document.createElement('openkrea-timeline')
  host.append(element)
  signal.addEventListener('abort', () => {
    element.remove()
    release()
    files = new Map()
    omnislate.context = undefined
  }, { once: true })

  return {
    get files() { return files },
    get duration() { return length(project) / 1000 },
    get clips() {
      return [...project.effects].sort((a, b) => a.track - b.track).map(e => ({
        id: e.id, key: e.file_hash, at: e.start_at_position / 1000, start: e.start / 1000,
        end: e.end / 1000, visible: project.tracks[e.track].visible, muted: project.tracks[e.track].muted,
      }))
    },
    open(sources, saved) {
      release()
      files = sources
      const [key, file] = files.entries().next().value
      pending = null
      initial = { ...structuredClone(historical_state), projectId: id(), effects: [effect(key, file, 0, 0)] }
      project = saved?.project || initial
      selected = saved?.selected
      view.timecode = 0
      view.zoom = saved?.zoom ?? -4
      refresh()
      requestAnimationFrame(() => {
        element.scrollLeft = saved?.left || 0
        element.scrollTop = saved?.top || 0
      })
    },
    append(sources, key) {
      files = sources
      const track = project.tracks.findIndex(t => !t.locked && t.visible)
      if (track < 0) actions.add_track()
      const clip = effect(key, files.get(key), length(project), track < 0 ? project.tracks.length : track)
      selected = clip.id
      actions.add_video_effect(clip)
      commit()
      seek(clip.start_at_position / 1000)
    },
    tick(time) {
      view.timecode = time * 1000
      refresh()
    },
    snapshot: () => ({ files, project, selected, zoom: view.zoom, left: element.scrollLeft, top: element.scrollTop }),
    cut: () => project,
    restore(cut) {
      pending = null
      project = cut || initial
      refresh()
    },
    refresh,
  }
}
