import { photos } from '../photos.js'
import { formSchema, formControl, validateField } from './app-schema.js'
import { loadImage } from './references.js'

export function appInputs({ row, inputs, assets, upload, signal, button, toast, cache, fields }) {
  const schema = formSchema(row.entries, row.form, { strict: true })
  const controls = new Map()
  const pending = new Set()
  const attachments = new Map()
  const defaults = new Map()
  for (const field of schema) {
    if (!field.visible || field.kind === 'output') continue
    const group = document.createElement('div')
    group.className = 'localPrompt formField'
    group.dataset.field = field.id + '-' + field.key
    const label = document.createElement('b')
    label.textContent = field.label + (field.required ? ' *' : '')
    group.append(label)
    if (field.description) {
      const description = document.createElement('small')
      description.textContent = field.description
      group.append(description)
    }
    if (field.kind === 'image') {
      const preview = new Image()
      preview.alt = field.label
      preview.hidden = !field.initial
      if (field.initial) preview.src = photos[+field.initial]
      const actions = document.createElement('div')
      actions.className = 'row'
      actions.innerHTML =
        '<button>Select asset</button><button>Upload</button><button hidden>Reset</button>'
      const [pick, choose, reset] = actions.children
      let revision = 0
      const select = async (src) => {
        const current = ++revision
        pending.add(field.id)
        try {
          const image = await loadImage(src)
          if (current !== revision || signal.aborted || !group.isConnected) return
          attachments.set(field.id, image)
          preview.src = src
          preview.hidden = reset.hidden = false
        } catch {
          toast('Could not open that image. Choose another one.')
        } finally {
          if (current === revision) pending.delete(field.id)
        }
      }
      pick.onclick = () => assets(select)
      choose.onclick = () => upload(select)
      reset.onclick = () => {
        revision++
        pending.delete(field.id)
        attachments.delete(field.id)
        preview.removeAttribute('src')
        reset.hidden = true
        preview.hidden = !field.initial
        if (field.initial) preview.src = photos[+field.initial]
      }
      group.append(preview, actions)
    } else {
      const component = formControl(field, field.label)
      const control = component.matches('div') ? component.querySelector('input') : component
      control.required = field.required
      controls.set(field, control)
      group.append(component)
    }
    button.before(group)
  }
  for (const entry of row.entries.filter((n) => n.type === 'hosted')) {
    const fresh = document.createElement('div')
    fresh.innerHTML = '<button data-fresh disabled>New image on next run</button>'
    fresh.firstChild.onclick = () => {
      cache.delete(entry.id)
      fresh.firstChild.disabled = true
      toast('Run the app to review a new paid image request.')
    }
    fields.set(entry.id, fresh)
    button.before(fresh)
  }
  return {
    outputs: schema.filter((f) => f.kind === 'output' && f.visible),
    async read() {
      if (pending.size) throw Error('Wait for pictures to load, then run again.')
      const entries = structuredClone(row.entries)
      for (const field of schema) {
        if (field.kind === 'output') continue
        if (field.kind === 'image') {
          let image = attachments.get(field.id)
          if (!image && field.initial) {
            if (!defaults.has(field.id))
              defaults.set(field.id, await loadImage(photos[+field.initial]))
            image = defaults.get(field.id)
          }
          if (!image) throw Error('Choose a picture for ' + field.label + '.')
          inputs.set(field.id, image)
          continue
        }
        const control = controls.get(field)
        const raw = control ? control.value.trim() : field.initial
        if (!raw && field.required) throw Error('Enter a value for ' + field.label + '.')
        const entry = entries.find((n) => n.id === field.id)
        entry[field.key] = validateField(field, raw || field.initial)
      }
      return entries
    },
  }
}
