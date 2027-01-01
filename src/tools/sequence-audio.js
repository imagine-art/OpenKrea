import { audioLane } from './motion-audio.js'
import { wav } from './wave-file.js'
import { applyLoudness, loudnessChoice, loudnessOptions } from './loudness-match.js'

// Both lanes are already trimmed and padded to the same duration at 48 kHz.
// Delay allocating the stereo mix until playback or export.
function combine(a, b, clip = true) {
  if (!a || !b) return a || b
  const mixed = new AudioBuffer({
    length: a.length,
    sampleRate: a.sampleRate,
    numberOfChannels: Math.max(a.numberOfChannels, b.numberOfChannels),
  })
  for (let c = 0; c < mixed.numberOfChannels; c++) {
    const out = mixed.getChannelData(c)
    const left = a.getChannelData(c % a.numberOfChannels)
    const right = b.getChannelData(c % b.numberOfChannels)
    for (let i = 0; i < out.length; i++) {
      const sum = left[i] + right[i]
      out[i] = clip ? Math.max(-1, Math.min(1, sum)) : sum
    }
  }
  return mixed
}

export function sequenceAudio({
  host,
  data,
  signal,
  stop,
  seek,
  change,
  task,
  note,
  save,
  standalone = false,
}) {
  host.innerHTML = `<summary>Sound <span></span></summary>
    <section class="motionAudio" aria-label="Track 1"></section>
    <section class="motionAudio" aria-label="Track 2"></section>
    <div class="seqTools" hidden><label><input type="checkbox"> Include audio in video</label>
    <label>Loudness<select aria-label="Mix loudness">${loudnessOptions}</select></label>
    <button>Download mix WAV</button><small>Lower both volumes if the mix sounds distorted.</small></div>`
  const summary = host.querySelector('summary span')
  const actions = host.querySelector('.seqTools')
  const enabled = actions.querySelector('input')
  const loudness = actions.querySelector('select')
  if (standalone) enabled.parentElement.hidden = true
  const tracks = (data.tracks ??= [])
  let cache
  enabled.checked = data.includeAudio !== false
  enabled.onchange = () => {
    data.includeAudio = enabled.checked
    change()
  }
  loudness.onchange = () => {
    data.loudness = loudness.value
    change()
  }
  const lanes = [...host.querySelectorAll('.motionAudio')].map((node, i) => {
    const lane = audioLane({
      host: node,
      medium: standalone ? 'mix' : 'video',
      signal,
      stop,
      seek,
      task,
      note,
      save,
      commit(track) {
        tracks[i] = track
        change()
      },
    })
    node.querySelector('b').textContent = 'Track ' + (i + 1)
    node.querySelector('[data-audio-wav]').textContent = 'Download track WAV'
    return lane
  })
  function mixed() {
    return (cache ??= combine(...lanes.map((l) => l.mixed())))
  }
  // Playback stays immediate at the lane volumes. Files get the chosen loudness.
  async function finished(stopped = signal) {
    const sound = mixed()
    const target = loudnessChoice(data.loudness)
    if (!sound || !target) return sound
    note('Matching loudness…')
    // Two loud tracks can add up to more than full scale. Lower that sum instead of clipping it.
    const sum = combine(...lanes.map((l) => l.mixed()), false)
    return applyLoudness(sum, 0, sum.duration, false, target, stopped)
  }
  actions.querySelector('button').onclick = () => {
    if (!mixed()) return
    if (!loudnessChoice(data.loudness)) return save(wav(mixed(), 0, mixed().duration, 1, false), 'sequence-mix.wav')
    return task(async () => {
      const sound = await finished()
      save(wav(sound, 0, sound.duration, 1, false), 'sequence-mix.wav')
      note(sound.summary)
    })
  }
  const included = () => enabled.checked && tracks.some(Boolean)
  function sync(seconds) {
    loudness.value = loudnessChoice(data.loudness)
    enabled.checked = data.includeAudio !== false
    const count = tracks.filter(Boolean).length
    summary.textContent = count
      ? '· ' + count + ' of 2 tracks' + (enabled.checked ? '' : ' · Muted')
      : '· Add up to two tracks'
    actions.hidden = !count
    for (const [i, lane] of lanes.entries()) {
      const item = tracks[i]
      if (item?.offset > seconds - 0.01) tracks[i] = { ...item, offset: seconds - 0.01 }
      const old = lane.mixed()
      lane.sync(tracks[i], seconds)
      if (lane.mixed() !== old) cache = null
    }
  }
  return {
    attach(file, name) {
      const available = lanes.findIndex((l, i) => !tracks[i])
      if (available < 0) return note('Both tracks are in use. Remove a track to add a recording.')
      return lanes[available].attach(file, name)
    },
    sync,
    included,
    render: async (stopped) => (included() ? finished(stopped) : undefined),
    play: (from) => lanes[0].play(from, mixed()),
    pause: lanes[0].pause,
    position: (t) => lanes.forEach((l) => l.position(t)),
  }
}
