// Fuse.js (Apache-2.0, public/licenses/fuse.txt) searches the same model
// definitions that feed the picker. Speeds are measured locally, never ranked.
import Fuse from 'fuse.js'
import { localModels } from './model-choice.js'

const profiles = {
  'z-image': ['Draft or full detail', '512–1024 px · 12.2 GB', '8 steps'],
  sdxl: ['Full detail', '1024 px · 7 GB', '22 steps by default'],
  sd15: ['Standard detail', '512 px · 4.3 GB', '22 steps by default'],
  pixel: ['Pixel icons', '16 × 16 · 36 MB', 'In browser'],
  browser: ['Live filters', 'Canvas size', 'In browser'],
  fal: ['Quick draft', 'Provider default size', 'Provider queue'],
  replicate: ['Quick draft', 'Provider default size', 'Provider queue'],
  imagineart: ['Illustration', 'Provider default size', 'Provider queue'],
  film: ['Silent clip', '480p–720p · 3–10 s', 'Provider queue'],
  animate: ['Image animation', '580p or 720p · 3–10 s', 'Provider queue'],
  video: ['Silent clip', 'Up to 512 px · 3–5 s', 'Local rendering'],
  lipsync: ['Speech alignment', 'Source clip · 11 MB combined', 'Provider queue'],
  recast: ['Keep sound', '720–2160 px · 3–10 s', 'Provider queue'],
  speech: ['English speech', 'Audio file', 'Provider queue'],
  'speech-local': ['English speech', '24 kHz WAV', 'In browser'],
  remove: ['Transparent cutout', 'Source up to 11 MB', 'Provider queue'],
  enhancer: ['2× detail', 'Up to 4096 px', 'In browser'],
  mesh: ['3D reconstruction', 'Source up to 11 MB', 'Provider queue'],
  style: ['Trained style', 'Choose output shape', 'Provider queue'],
}

export function modelDescription(id) {
  const profile = profiles[id]
  if (!profile) return ''
  let last = ''
  try {
    const ms = Number(localStorage.getItem('model-time/' + id))
    if (Number.isFinite(ms) && ms > 0) last = ' · Last run ' + (ms / 1000).toFixed(1) + ' s'
  } catch { /* Private tabs can block persistence. */ }
  return profile.join(' · ') + last
}

export function recordTime(id, ms) {
  if (!Object.hasOwn(profiles, id) || !Number.isFinite(ms) || ms <= 0) return
  try { localStorage.setItem('model-time/' + id, String(Math.ceil(ms))) } catch {}
}

export function modelIndex(catalog) {
  const items = catalog.map(entry => {
    const [name, route, host, caption, , engine, file] = entry
    const local = host === 'ComfyUI' || host === 'Browser'
    const id = localModels.find(m => m.file === file)?.id ||
      (route === 'speech' && local ? 'speech-local' : route === 'image' ? engine : route)
    const kind = ['film', 'animate', 'recast', 'lipsync', 'video'].includes(route)
      ? 'video' : ['mesh', 'speech'].includes(route) ? route : 'image'
    const info = modelDescription(id)
    return { name, host, caption, kind, local, info, entry }
  })
  const index = new Fuse(items, {
    keys: ['name', 'caption', 'host', 'info', 'kind'], threshold: 0.26, ignoreLocation: true,
  })
  return ({ term = '', host, kind, cost } = {}) => {
    const matches = term.trim() ? index.search(term.trim()).map(r => r.item) : items
    return matches.filter(m => (!host || m.host === host) && (!kind || m.kind === kind) &&
      (!cost || (m.local ? 'local' : 'paid') === cost))
  }
}

export function estimate(rate, count) {
  if (typeof rate !== 'string' || !/^\d{1,5}(\.\d{1,6})?$/.test(rate) ||
    !Number.isInteger(count) || count < 1 || count > 1000 || +rate <= 0) return null
  return new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 6,
  }).format(+rate * count)
}

// A provider's subscription or a negotiated rate cannot be inferred from a key.
export function planReview(box, provider) {
  const rate = box.querySelector('[data-rate]')
  const count = box.querySelector('[data-quantity]')
  const output = box.querySelector('output')
  if (box.dataset.provider !== provider) {
    box.dataset.provider = provider
    count.value = '1'
    rate.value = ''
    try { rate.value = sessionStorage.getItem('rate/' + provider) || '' } catch {}
  }
  function update() {
    const total = estimate(rate.value, count.valueAsNumber)
    output.textContent = total ? 'Your estimate for ' + count.value + ' · ' + total :
      'Enter your provider’s price per image and a whole number of images.'
    try {
      if (estimate(rate.value, 1)) sessionStorage.setItem('rate/' + provider, rate.value)
      else sessionStorage.removeItem('rate/' + provider)
    } catch {}
  }
  rate.oninput = count.oninput = update
  update()
}
export function imageCharge(provider) {
  let rate
  try { rate = estimate(sessionStorage.getItem('rate/' + provider), 1) } catch {}
  return rate ? 'Your estimate for one image is ' + rate + '. Your provider sets the final price.' :
    'One image request. Check your plan for the price.'
}
