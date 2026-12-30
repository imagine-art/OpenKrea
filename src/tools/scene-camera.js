import { Scene, Color, PerspectiveCamera, WebGLRenderer, HemisphereLight } from 'three'
import { buildRelief } from './relief.js'
import { keyAt, curves, MAX_KEYS } from '../local/vendor/fuobe/camera-path.js'

const start = { t: 0, x: -0.32, y: 0, z: 2.5, aimX: 0, aimY: 0, aimZ: 0, lens: 35, ease: 'Smooth' }
const initial = () => [{ ...start }, { ...start, t: 1, x: 0.32, y: 0.2, z: 2.1, lens: 38 }]
const fields = [
  ['x', 'Position X', -5, 5], ['y', 'Position Y', -5, 5], ['z', 'Position Z', 0.4, 12],
  ['aimX', 'Aim X', -3, 3], ['aimY', 'Aim Y', -3, 3], ['aimZ', 'Aim Z', -3, 0.2],
  ['lens', 'Focal length (mm)', 12, 180],
]

// The preview and encoder share a renderer and the two visible shots during a dissolve.
export function sceneCamera(signal) {
  const stage = new Scene()
  stage.background = new Color(0x101114)
  stage.add(new HemisphereLight(0xffffff, 0xd7def0, 3.1))
  const camera = new PerspectiveCamera(38, 1, 0.01, 50)
  const cache = new Map()
  let renderer
  function ensure() {
    if (!renderer) {
      renderer = new WebGLRenderer({ antialias: true })
      signal.addEventListener('abort', () => {
        for (const model of cache.values()) model.dispose()
        cache.clear()
        renderer.dispose()
        renderer.forceContextLoss()
      }, { once: true })
    }
    if (renderer.getContext().isContextLost()) throw Error('The 3D camera needs WebGL. Enable hardware acceleration and reopen this project.')
  }
  function draw(image, keys, t, width, height) {
    ensure()
    if (!cache.has(image)) {
      if (cache.size === 2) {
        const first = cache.keys().next().value
        cache.get(first).dispose()
        cache.delete(first)
      }
      const model = buildRelief(image)
      model.update(36, 'Textured')
      cache.set(image, model)
    }
    const { mesh } = cache.get(image)
    const pose = keyAt(keys, t)
    camera.aspect = width / height
    camera.setFocalLength(pose.lens)
    camera.position.set(pose.x, pose.y, pose.z)
    camera.lookAt(pose.aimX, pose.aimY, pose.aimZ)
    if (renderer.domElement.width !== width || renderer.domElement.height !== height)
      renderer.setSize(width, height, false)
    stage.add(mesh)
    renderer.render(stage, camera)
    stage.remove(mesh)
    return renderer.domElement
  }
  return { ensure, draw }
}

export function pathPanel({ host, current, renderer, onChange, onSeek, time }) {
  host.innerHTML = `<summary>3D camera path <span></span></summary>
    <p>Move a camera around a textured relief made from this frame. Bright areas project forward. Play or render the sequence to see the move.</p>
    <button data-path-start>Use 3D camera</button>
    <section hidden>
      <div class="seqTools" data-path-keys aria-label="Camera keyframes"></div>
      <div class="seqTools"><button data-path-add>+ Key at playhead</button><button data-path-remove>Remove key</button>
        <button data-path-reset>Reset path</button></div>
      <div class="seqCoordinates">
        ${fields.map(([key, label, min, max]) => '<label>' + label + '<input type="number" step="0.01" min="' + min + '" max="' + max + '" data-field="' + key + '"></label>').join('')}
        <label>Time (s)<input type="number" data-key-time step="0.01"></label>
        <label>Ease into key<select data-key-ease>${Object.keys(curves).map((e) => '<option>' + e + '</option>').join('')}</select></label>
      </div>
      <small>Scrub to a time within this shot to insert a key. Change shot duration to retime all keys together. The Wan draft can only use a still frame from this path.</small>
    </section><p data-key-note></p>`
  const $ = (s) => host.querySelector(s)
  const note = (text) => ($('[data-key-note]').textContent = text)
  const toggle = $('[data-path-start]')
  const timing = $('[data-key-time]')
  const ease = $('[data-key-ease]')
  const add = $('[data-path-add]')
  const remove = $('[data-path-remove]')
  const keys = () => current().path
  const selected = () => current().keyIndex || 0
  const seconds = () => current().seconds
  function set(path, index) {
    current().path = path
    current().keyIndex = index
    sync()
    onChange((path?.[index].t || 0) * seconds())
  }
  function edit(patch) {
    set(keys().with(selected(), { ...keys()[selected()], ...patch }), selected())
  }
  toggle.onclick = () => {
    if (keys()) return set(null, 0)
    try {
      renderer.ensure()
    } catch {
      return note('3D needs WebGL. Enable hardware acceleration and reopen this project.')
    }
    set(initial(), 0)
  }
  $('[data-path-reset]').onclick = () => set(initial(), 0)
  add.onclick = () => {
    const t = Math.round(time() * 100) / 100 / seconds()
    if (t <= 0 || t >= 1 || keys().some((key) => Math.abs(key.t - t) * seconds() < 0.00999))
      return note('Move the playhead between existing keys in this shot first.')
    const index = keys().findIndex((key) => key.t > t)
    set(keys().toSpliced(index, 0, keyAt(keys(), t)), index)
  }
  remove.onclick = () => set(keys().toSpliced(selected(), 1), selected() - 1)
  timing.onchange = () => {
    if (!timing.value || !timing.checkValidity()) {
      sync()
      return note('Choose a time between the adjacent keys.')
    }
    edit({ t: +timing.value / seconds() })
  }
  ease.onchange = () => edit({ ease: ease.value })
  for (const field of host.querySelectorAll('[data-field]')) {
    field.onchange = () => {
      if (!field.value || !field.checkValidity()) {
        sync()
        return note('Choose a value between ' + field.min + ' and ' + field.max + '.')
      }
      edit({ [field.dataset.field]: +field.value })
    }
  }
  function caption(element, text) {
    if (element.textContent !== text) element.textContent = text
  }
  function sync() {
    note('')
    const path = keys()
    caption(toggle, path ? 'Switch to flat camera' : 'Use 3D camera')
    caption($('summary span'), path ? '· ' + path.length + ' keys' : '')
    $('section').hidden = !path
    if (!path) return
    host.open = true
    const index = selected()
    const key = path[index]
    const row = $('[data-path-keys]')
    // Buttons are reused. Leaving a field runs this while one may be under the
    // pointer, and a replaced button loses the click.
    while (row.children.length > path.length) row.lastChild.remove()
    path.forEach((item, i) => {
      const b = row.children[i] || row.appendChild(document.createElement('button'))
      caption(b, (item.t * seconds()).toFixed(2) + ' s')
      b.setAttribute('aria-label', 'Camera key ' + (i + 1))
      b.setAttribute('aria-pressed', i === index)
      b.onclick = () => {
        current().keyIndex = i
        sync()
        onSeek(item.t * seconds())
      }
    })
    for (const field of host.querySelectorAll('[data-field]'))
      field.value = Number(key[field.dataset.field].toFixed(2))
    timing.value = Number((key.t * seconds()).toFixed(2))
    remove.disabled = timing.disabled = index === 0 || index === path.length - 1
    if (!timing.disabled) {
      timing.min = (Math.floor(path[index - 1].t * seconds() * 100 + 1e-6) + 1) / 100
      timing.max = (Math.ceil(path[index + 1].t * seconds() * 100 - 1e-6) - 1) / 100
    }
    ease.disabled = index === 0
    ease.value = key.ease
    add.disabled = path.length >= MAX_KEYS
  }
  return sync
}
