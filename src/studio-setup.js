
// Rates are examples for one matching workload, never a quote for a different model.
const providers = [
  ['imagineart', 'ImagineArt', 'https://platform.imagine.art/', 0.09, 0.042],
  ['fal', 'fal', 'https://fal.ai/dashboard/keys', 0.15, 0.07],
  ['replicate', 'Replicate', 'https://replicate.com/account/api-tokens', 0.15, null],
]
const choice = (id, glyph, name, caption) =>
  `<button type="button" class="ss-choice" data-route="${id}"><i aria-hidden="true">${glyph}</i><span><b>${name}</b><small>${caption}</small></span><strong aria-hidden="true">↗</strong></button>`

export function studioSetup({ dialog, advanced, status, use, readyLocal, name }) {
  const compact = document.createElement('div')
  compact.className = 'ss-setup'
  const title = dialog.querySelector('h2')
  advanced.before(compact)
  const back = document.createElement('button')
  back.type = 'button'
  back.className = 'ss-return'
  back.textContent = '← Back to setup'
  back.onclick = () => show()
  advanced.before(back)
  let video = false, requested
  const focus = () => {
    dialog.scrollTop = 0
    if (dialog.open) compact.querySelector('button')?.focus({ preventScroll: true })
  }
  function show(page = 'start') {
    advanced.hidden = page !== 'advanced'
    back.hidden = advanced.hidden
    compact.hidden = !advanced.hidden
    dialog.classList.toggle('ss-simple', advanced.hidden)
    title.textContent = ({ start: 'How do you want to create?', api: 'Choose an API', gpu: 'Run on your own GPU', advanced: 'Models and connections', writer: 'Writing and chat' })[page]
    if (!advanced.hidden) {
      dialog.scrollTop = 0
      back.focus()
      return
    }
    const tabs = '<div class="ss-tabs" role="group" aria-label="What to generate">' +
      ['Image', 'Video'].map((kind, i) => '<button type="button" data-kind="'+i+'" aria-pressed="'+(video===!!i)+'">'+kind+'</button>').join('') + '</div>'
    let html = page === 'start' ? '' : '<button type="button" class="ss-back" data-route="start">← Back</button>'
    if (page === 'start') {
      const active = providers.filter(([id]) => status()?.providers?.includes(id)).map(row => row[1])
      html += choice('api', '☁', 'Use API', active.length ? active.join(', ') + ' connected' : 'Bring a key. Pay your provider per run.')
        + choice('gpu', '▣', 'Run on your own GPU', readyLocal() ? 'Local image model ready' : 'One command installs a compatible model.')
        + '<div class="ss-links"><button data-route="writer">Writing and chat</button><button data-route="advanced">Advanced</button></div>'
    } else if (page === 'api') {
      const column = video ? 4 : 3
      const rows = providers.filter(row=>row[column]!=null).sort((a,b) => a[column]-b[column])
      html += tabs + '<p>' + (video ? 'Kling 2.6 Pro · silent video · per second' : 'Nano Banana Pro · 1K · per image') + '</p>'
      const reference = rows.find(row=>row[0]==='fal')[column]
      for (const [i, row] of rows.entries()) {
        const [id, label] = row
        const connected = status()?.providers?.includes(id)
        html += `<button class="ss-rate" data-provider="${id}"><span>${i+1}</span><b>${label}</b>
          ${row[column] < reference ? '<em>'+Math.round(100*(1-row[column]/reference))+'% less than fal</em>' : ''}<strong>$${row[column]}</strong><small>${connected ? 'Use now' : 'Set up'} →</small></button>`
      }
      html += '<small>Example rates from Dec 2026. Actual costs depend on model and settings. <a href="#rates">Compare rates ↗</a></small><div data-instructions></div>'
      if (rows.some(([id])=>id===requested)) html += '<small>This tool uses '+providers.find(([id])=>id===requested)[1]+'. Other services open their own tools.</small>'
    } else if (page === 'gpu') {
      html += tabs + '<p><b>' + (video ? 'Wan 2.1 Compact · 4.4 GB' : 'Z-Image Turbo · 12.2 GB') + '</b></p>'
      if (!video && readyLocal()) html += '<button class="ss-run" data-use-local>Use installed model →</button>'
      html += '<p>Checks your GPU and disk space, installs ComfyUI and the model, then opens the studio. Keep the terminal open.</p><div data-instructions></div>'
    } else if (page === 'writer') {
      html += '<p>Use a local model in Ollama, or select a hosted writer for the Agent. Paid prompts require your approval.</p>'
      html += '<a class="ss-run" href="#agent">Open Agent →</a>'
      for (const [id, label] of [['openai','OpenAI'],['openrouter','OpenRouter']]) {
        html += '<button class="ss-rate" data-writer="'+id+'"><b>'+label+'</b><strong>'+(status()?.writers?.includes(id)?'Connected':'Set up')+' →</strong></button>'
      }
      html += '<div data-instructions></div>'
    }
    compact.innerHTML = html
    const instructions = (mode, url, label) => {
      const suffix = page === 'api' && video ? ' --video' : ''
      const box = compact.querySelector('[data-instructions]')
      box.innerHTML = `<div class="ss-command"><p>${url ? `<a target="_blank" rel="noreferrer" href="${url}">Get a ${label} key ↗</a> · Enter it once at the private terminal prompt. Supported tools share it until you close the launcher.` : 'Requires Git and Python or uv. No provider fee.'}</p>
        <small>In the <a target="_blank" rel="noreferrer" href="https://github.com/imagine-art/${name}">${name} source folder</a> with Node.js 22.23+</small>
        ${/^api (imagineart|fal|replicate)$/.test(mode) ? '<label>Optional writing provider <select data-add-writer><option value="">Local only</option><option value="openai">OpenAI</option><option value="openrouter">OpenRouter</option></select></label>' : ''}
        <code>node runtime/setup.mjs ${mode}${suffix}</code><button class="ss-run">Copy command</button><span role="status"></span></div>`
      const add = box.querySelector('[data-add-writer]')
      if (add) add.onchange = () => {
        box.querySelector('code').textContent = 'node runtime/setup.mjs ' + mode + (add.value ? ' ' + add.value : '') + suffix
        box.querySelector('button').textContent = 'Copy command'
      }
      box.querySelector('button').onclick = async e => {
        const button = e.currentTarget
        const code = box.querySelector('code')
        try { await navigator.clipboard.writeText(code.textContent); button.textContent = 'Copied ✓' }
        catch {
          const range = document.createRange()
          range.selectNodeContents(code)
          getSelection().removeAllRanges()
          getSelection().addRange(range)
          box.querySelector('[role=status]').textContent = 'Command selected. Copy it with Ctrl+C or ⌘C.'
        }
      }
    }
    compact.querySelectorAll('[data-route]').forEach(b => b.onclick = () => show(b.dataset.route))
    compact.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => {
      video = b.dataset.kind === '1'
      show(page)
      compact.querySelector('[aria-pressed=true]').focus()
    })
    compact.querySelectorAll('[data-provider]').forEach(b => b.onclick = () => {
      const id = b.dataset.provider
      const [, label, url] = providers.find(row=>row[0]===id)
      if (status()?.providers?.includes(id)) return use(id, video)
      compact.querySelectorAll('[data-provider]').forEach(row => row.setAttribute('aria-pressed', String(row === b)))
      instructions('api '+id, url, label)
      compact.querySelector('[data-instructions]').scrollIntoView({ block: 'nearest' })
    })
    compact.querySelectorAll('[data-writer]').forEach(b => b.onclick = () => {
      const id = b.dataset.writer
      if (status()?.writers?.includes(id)) { dialog.close(); location.hash = 'agent'; return }
      instructions('api '+id, id === 'openai' ? 'https://platform.openai.com/api-keys' : 'https://openrouter.ai/settings/keys', b.querySelector('b').textContent)
    })
    if (page === 'gpu') {
      instructions(video ? 'video' : 'image')
      const local = compact.querySelector('[data-use-local]')
      if (local) local.onclick = () => use('comfyui', false)
    }
    focus()
  }
  compact.addEventListener('click', e => { if (e.target.closest('a[href^="#"]')) dialog.close() })
  return (provider, kind, detailed = false) => {
    video = kind === 'video' || /video|motion|film/.test(location.hash)
    requested = provider
    show(detailed || status()?.installing ? 'advanced' : 'start')
  }
}
