import { get, set } from 'idb-keyval'
import { looks } from '../art.js'
import { option } from './controls.js'
import { processNode } from './pipeline.js'
import { loadImage, surface } from './references.js'
import { saveView } from './save-view.js'
import './quick-filters.css'

const step = (value) => ({ value, mix: 72 })
const defaults = () => [step('Cyanotype'), step('Mono')]

// Older projects only kept the filter names. They used a fixed strength of 72%.
function readSteps(saved) {
  if (!Array.isArray(saved)) return defaults()
  return saved.map((item) => {
    const candidate = typeof item === 'string' ? step(item) : item
    if (!candidate || !Object.hasOwn(looks, candidate.value)) return step('Original')
    const { value, mix } = candidate
    return { value, mix: Number.isInteger(mix) && mix >= 0 && mix <= 100 ? mix : 72 }
  })
}

export async function quickFilters(context) {
  const { db, $, signal, screen, flatten, toast, go, assets, openTool } = context
  let saved
  try {
    saved = await get('workflow', db)
  } catch {
    if (!signal.aborted) toast('Could not load saved filters. Check browser storage and reopen Quick filters.')
  }
  if (signal.aborted) return
  let steps = readSteps(saved?.steps || saved)
  // The flattened canvas keeps the drawing's own scale. Later pictures need a
  // plain surface, or only their enlarged top left corner is drawn.
  const drawing = flatten()
  const source = surface(drawing.width, drawing.height)
  function replace(img) {
    const painter = source.getContext('2d')
    painter.clearRect(0, 0, source.width, source.height)
    painter.drawImage(img, 0, 0, source.width, source.height)
  }
  replace(drawing)
  if (saved?.image) {
    try {
      replace(await loadImage(saved.image))
    } catch {
      if (!signal.aborted) toast('Could not reopen the saved picture. Showing the current canvas. Choose Input to replace it.')
    }
    if (signal.aborted) return
  }
  const entries = () => [
    { id: 1, type: 'input', x: 35, y: 90, parents: [] },
    ...steps.map((s, i) => ({
      ...s,
      id: i + 2,
      type: 'print',
      x: 310 + i * 275,
      y: 90,
      parents: [[i + 1]],
    })),
    {
      id: steps.length + 2,
      type: 'output',
      x: 310 + steps.length * 275,
      y: 90,
      parents: [[steps.length + 1]],
    },
  ]
  function render() {
    let output = source
    for (const [i, s] of steps.entries()) {
      output = processNode({ type: 'print', ...s }, [output])
      const preview = $('filter' + i)
      const painter = preview.getContext('2d')
      painter.clearRect(0, 0, preview.width, preview.height)
      painter.drawImage(output, 0, 0, preview.width, preview.height)
    }
    const result = $('nodeResult').querySelector('canvas')
    const painter = result.getContext('2d')
    painter.clearRect(0, 0, result.width, result.height)
    painter.drawImage(output, 0, 0)
  }
  function reorder(index, move) {
    const [item] = steps.splice(index, 1)
    steps.splice(index + move, 0, item)
    layout()
    $('step' + (index + move)).focus()
  }
  function layout() {
    screen.innerHTML = `<div class="nodeBoard">
      <div class="row"><button id="overview">← Workflow library</button><b>Quick filters</b>
      <span class="space"></span><button id="resetChain">Reset filters</button>
      <button id="addStep">+ Add filter</button><button id="storeSteps">Save workflow</button>
      <button id="editChain">Edit in Graph</button><button id="saveOutput" class="primary">Save output to Files</button></div>
      <div class="chain"><button id="changeInput">Input</button>
      ${steps
        .map(
          (s, i) => `<div>
        ${option('step' + i, 'Filter', Object.keys(looks))}
        <canvas width="180" height="180" id="filter${i}" aria-label="After filter ${i + 1}"></canvas>
        <label>Effect <input type="range" aria-label="Filter ${i + 1} strength" min="0" max="100" value="${s.mix}">
        <output>${s.mix}%</output></label>
        <div><button aria-label="Move filter ${i + 1} earlier" ${i === 0 ? 'disabled' : ''}>←</button>
        <button>Remove</button>
        <button aria-label="Move filter ${i + 1} later" ${i === steps.length - 1 ? 'disabled' : ''}>→</button></div>
      </div>`,
        )
        .join('')}
      <div id="nodeResult">Output</div></div></div>`
    $('overview').onclick = () => go('nodes')
    $('resetChain').onclick = () => {
      steps = defaults()
      layout()
    }
    $('changeInput').append(source)
    $('changeInput').onclick = () =>
      assets(async (src) => {
        try {
          const img = await loadImage(src)
          if (signal.aborted) return
          replace(img)
          render()
        } catch {
          toast('Choose a different image and try again.')
        }
      })
    const result = surface(source.width, source.height)
    $('nodeResult').append(result)
    steps.forEach((s, i) => {
      const menu = $('step' + i)
      menu.value = s.value
      menu.onchange = () => {
        s.value = menu.value
        render()
      }
      const card = $('filter' + i).parentElement
      const strength = card.querySelector('input')
      strength.oninput = () => (card.querySelector('output').value = strength.value + '%')
      strength.onchange = () => {
        s.mix = Number(strength.value)
        render()
      }
      const [earlier, remove, later] = card.querySelectorAll('button')
      earlier.onclick = () => reorder(i, -1)
      later.onclick = () => reorder(i, 1)
      remove.onclick = () => {
        steps.splice(i, 1)
        layout()
      }
    })
    $('addStep').onclick = () => {
      steps.push(step('Riso'))
      layout()
      $('step' + (steps.length - 1)).focus()
    }
    $('storeSteps').onclick = async () => {
      try {
        await set('workflow', { steps, image: source.toDataURL() }, db)
        toast('Workflow saved.')
      } catch {
        toast('Storage full. Save your output before leaving.')
      }
    }
    $('editChain').onclick = () => {
      if (steps.length > 22)
        return toast(
          'Graph supports 22 filters plus input and output. Remove a filter and try again.',
        )
      const graph = entries()
      graph[0].image = source.toDataURL()
      openTool('graph', { name: 'Quick filters', entries: graph })
    }
    saveView(context, $('saveOutput'), result, 'Workflow')
    render()
  }
  layout()
}
