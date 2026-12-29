import { canAttach } from './motion-rig.js'

export function rigPanel({ host, project, selected, remember, refresh, task, note }) {
  host.innerHTML = `<summary>Link layers &amp; physics</summary>
    <label>Follow<select aria-label="Follow layer"></select></label>
    <small>Follow another layer’s movement from its first pose. Move the pivot to turn around a joint.</small>
    <label>Pivot X (%)<input type="number" min="-50" max="50" step="any" aria-label="Pivot X"></label>
    <label>Pivot Y (%)<input type="number" min="-50" max="50" step="any" aria-label="Pivot Y"></label>
    <button data-center>Center pivot</button>
    <section hidden>
      <strong>Fall and bounce</strong>
      <small>Replace this shape’s keys with a fall from its first pose. Undo restores the previous movement.</small>
      <label>Side push<input type="range" min="-100" max="100" value="20"></label>
      <label>Lift<input type="range" min="0" max="100" value="0"></label>
      <label>Gravity<input type="range" min="10" max="200" value="100"></label>
      <label>Bounce<input type="range" min="0" max="100" value="75"></label>
      <button data-fall>Make bounce keys</button>
    </section>
    <small data-shape-tip>Choose a free circle or bar with a centered pivot to add a fall.</small>`
  const $ = (s) => host.querySelector(s)
  const parent = $('select')
  const pivot = [...host.querySelectorAll('[type=number]')]
  const item = () => project().layers[selected()]
  parent.onchange = () => {
    const index = parent.value === '' ? undefined : Number(parent.value)
    if (!canAttach(project().layers, selected(), index)) return
    remember()
    if (index === undefined) delete item().parent
    else item().parent = index
    refresh()
  }
  pivot.forEach((input, i) => {
    input.onchange = () => {
      const value = input.valueAsNumber
      const key = i ? 'pivotY' : 'pivotX'
      if (!Number.isFinite(value) || !input.checkValidity()) {
        input.value = item()[key] || 0
        return note('Use a pivot between −50 and 50 percent of the canvas.')
      }
      remember()
      item()[key] = value
      refresh()
    }
  })
  $('[data-center]').onclick = () => {
    remember()
    delete item().pivotX
    delete item().pivotY
    refresh()
  }
  $('[data-fall]').onclick = () => task(async () => {
    const [push, lift, gravity, bounce] = [...host.querySelectorAll('[type=range]')].map((el) => +el.value)
    const { bounceKeys } = await import('./motion-bounce.js')
    if (!host.isConnected) return
    const keys = bounceKeys(item(), project().ratio, project().seconds, { push, lift, bounce, gravity })
    remember()
    item().keys = keys
    refresh()
    note('Added ' + keys.length + ' editable keys. Press Play to see the bounce.')
  })
  let previous = ''
  return () => {
    const layers = project().layers
    const signature = JSON.stringify([selected(), ...layers.map((l) => [l.type, l.text, l.parent])])
    if (signature !== previous) {
      previous = signature
      parent.replaceChildren(new Option('No parent', ''))
      layers.forEach((l, i) => {
        if (canAttach(layers, selected(), i))
          parent.add(new Option(i + 1 + ' · ' + (l.text || l.type), i))
      })
      parent.value = item().parent ?? ''
    }
    pivot[0].value = item().pivotX || 0
    pivot[1].value = item().pivotY || 0
    $('[data-center]').disabled = !item().pivotX && !item().pivotY
    const free = ['Circle', 'Bar'].includes(item().type) && item().parent === undefined &&
      !item().pivotX && !item().pivotY
    $('section').hidden = !free
    $('[data-shape-tip]').hidden = free
  }
}
