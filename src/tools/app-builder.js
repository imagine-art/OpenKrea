import Sortable from 'sortablejs'
import { formSchema, portableForm, formControl } from './app-schema.js'
import { modules } from './pipeline.js'
import './app-builder.css'

export function formBuilder({ screen, signal, entries, form, apply }) {
  const fields = formSchema(entries, form)
  const dialog = document.createElement('dialog')
  dialog.className = 'formBuilder'
  dialog.setAttribute('aria-label', 'Design app form')
  dialog.innerHTML = `<header><h2>App form</h2><button>Cancel</button></header>
    <p>Choose the fields people can change. Drag the grip or use the arrows to reorder. Hidden settings keep their defaults in the app file.</p>
    <h3>Inputs</h3><ol></ol><h3>Outputs</h3><ol></ol>
    <footer><span role="status"></span><button>Apply form</button></footer>`
  const [inputs, outputs] = dialog.querySelectorAll('ol')
  const byCard = new Map()
  const sorters = [inputs, outputs].map(
    (list) => new Sortable(list, { handle: '.moveField', animation: 120, forceFallback: true }),
  )
  for (const field of fields) {
    const output = field.kind === 'output'
    const list = output ? outputs : inputs
    const card = document.createElement('li')
    card.dataset.field = field.id + '-' + field.key
    const title = '#' + field.id + ' · ' + modules[field.type].label + ' · ' + field.key
    card.innerHTML = `<header><span class="moveField" title="Drag to reorder">⠿</span><b></b>
      <button aria-label="Earlier">↑</button><button aria-label="Later">↓</button></header>
      <div><label>Label<input name="label" maxlength="64" required></label>
      <label>Description<input name="description" maxlength="220"></label></div>
      <div class="fieldFlags"><label><input type="checkbox" name="visible">Show in app</label></div>`
    card.querySelector('b').textContent = title
    const find = (key) => card.querySelector('[name=' + key + ']')
    find('label').value = field.label
    find('description').value = field.description
    find('visible').checked = field.visible
    const [up, down] = card.querySelectorAll('button')
    up.onclick = () => card.previousElementSibling?.before(card)
    down.onclick = () => card.nextElementSibling?.after(card)
    if (!output) {
      const check = document.createElement('label')
      check.innerHTML = '<input type="checkbox" name="required">Required'
      card.querySelector('.fieldFlags').append(check)
      find('required').checked = field.required
      const row = document.createElement('label')
      row.className = 'fieldDefault'
      row.append('Default', formControl(field, 'Default'))
      card.append(row)
    }
    byCard.set(card, () => ({
      id: field.id,
      type: field.type,
      key: field.key,
      label: find('label').value,
      description: find('description').value,
      visible: find('visible').checked,
      ...(!output
        ? {
            required: find('required').checked,
            initial: card.querySelector('.fieldDefault :is(input,textarea,select)').value,
          }
        : {}),
    }))
    list.append(card)
  }
  dialog.querySelector('header button').onclick = () => dialog.close()
  dialog.querySelector('footer button').onclick = () => {
    try {
      const next = [...dialog.querySelectorAll('ol > li')].map((el) => byCard.get(el)())
      apply(portableForm(entries, next, { strict: true }))
      dialog.close()
    } catch (error) {
      dialog.querySelector('[role=status]').textContent = error.message
    }
  }
  const stop = () => {
    sorters.forEach((sort) => sort.destroy())
    dialog.remove()
    signal.removeEventListener('abort', stop)
  }
  signal.addEventListener('abort', stop, { once: true })
  dialog.onclose = stop
  screen.append(dialog)
  dialog.showModal()
}
