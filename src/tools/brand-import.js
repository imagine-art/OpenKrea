import { htmlLimit, siteURL, readHtml, readResource, logoPng } from './brand-source.js'

function analyze(html, base, signal) {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./brand-worker.js', import.meta.url), { type: 'module' })
    const fail = () => finish(null, Error('Unable to read this file. Try a smaller HTML file.'))
    const timer = setTimeout(fail, 6000)
    function finish(result, error) {
      worker.terminate()
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      if (error) reject(error)
      else resolve(result)
    }
    signal.addEventListener('abort', fail, { once: true })
    worker.onerror = fail
    worker.onmessage = (event) => finish(event.data)
    worker.postMessage({ html, base })
  })
}

export function brandImporter({ screen, signal, apply }) {
  const modal = document.createElement('dialog')
  modal.className = 'brandImport'
  modal.setAttribute('aria-label', 'Import brand identity')
  modal.innerHTML = `
   <div class="row"><h2>Import brand identity</h2><span class="space"></span><button aria-label="Close import" data-close>×</button></div>
   <p>Use a site you have permission to read. We request the page without cookies. If the site blocks access, import a saved page instead.</p>
   <fieldset>
   <label>Website address<input type="url" placeholder="https://yourbrand.com/" autocomplete="off"></label>
   <div class="row"><button data-read class="primary">Read website</button><button data-browse>Import HTML file</button></div>
   <input type="file" hidden accept=".html,.htm,text/html">
   <small>For sites that block access, save the page as HTML and choose the file here. Up to 2 MB. We read the file offline. Fetching a linked logo contacts its website.</small>
   <div data-review hidden>
     <h3>Review brand details</h3>
     <label>Brand name<input maxlength="44" data-field="brand"></label>
     <label>Campaign headline<input maxlength="56" data-field="title"></label>
     <label>Call to action<input maxlength="28" data-field="cta"></label>
     <p data-description></p>
     <div class="kitPalette" data-colors></div>
     <section data-choices>
      <label>Logo candidates<select></select></label>
      <p data-address dir="ltr"></p>
      <div class="row"><button data-logo-read></button><img alt="Selected logo" hidden></div>
     </section>
     <small>Only nonempty fields, your accent and a loaded logo update the draft. Save the kit separately to keep it.</small>
     <button class="primary" data-apply>Apply to campaign</button>
   </div>
   </fieldset>
   <p aria-live="polite" data-message></p>`
  screen.append(modal)
  const $ = (s) => modal.querySelector(s)
  const fieldset = $('fieldset'),
    review = $('[data-review]'),
    file = $('[type=file]'),
    url = $('[type=url]')
  const message = (text) => ($('[data-message]').textContent = text)
  const picker = $('select'),
    preview = $('img'),
    readLogo = $('[data-logo-read]')
  let session, draft, logo, accent
  const fields = [...modal.querySelectorAll('[data-field]')]
  function open() {
    session = new AbortController()
    modal.showModal()
  }
  $('[data-close]').onclick = () => modal.close()
  modal.onclose = () => {
    session.abort()
    // Drop page-derived candidates when dismissed so a later import starts clean.
    review.hidden = true
    picker.replaceChildren()
    preview.removeAttribute('src')
    draft = logo = undefined
    url.value = ''
    message('')
  }
  signal.addEventListener('abort', () => session?.abort(), { once: true })
  function action(start, fn, fallback) {
    return async () => {
      message(start)
      const current = session.signal
      fieldset.disabled = true
      try {
        await fn(current)
      } catch (error) {
        if (!current.aborted)
          message(
            (error instanceof TypeError
              ? 'The browser could not read this address.'
              : error.message) +
              ' ' +
              fallback,
          )
      } finally {
        fieldset.disabled = false
      }
    }
  }
  const selected = () => draft.logos[picker.selectedIndex]
  picker.onchange = () => {
    logo = undefined
    preview.hidden = true
    preview.removeAttribute('src')
    const option = selected()
    $('[data-choices]').hidden = !option
    if (!option) return
    $('[data-address]').textContent = option.embedded ? 'Embedded image · offline' : option.value
    readLogo.textContent = option.embedded ? 'Use embedded logo' : 'Fetch this logo'
    message(
      option.embedded
        ? ''
        : 'Fetching contacts the displayed URL. Choose a PNG, JPEG or WebP up to 4 MB.',
    )
  }
  readLogo.onclick = action(
    'Checking logo…',
    async (current) => {
      const candidate = selected()
      let blob
      if (candidate.embedded) {
        const data = atob(candidate.value.split(',')[1])
        blob = new Blob([Uint8Array.from(data, (c) => c.charCodeAt(0))])
      } else blob = await readResource(candidate.value, true, current)
      const png = await logoPng(blob)
      current.throwIfAborted()
      preview.src = logo = png
      preview.hidden = false
      message('Logo ready to apply.')
    },
    'You can upload a logo manually in Brand identity.',
  )
  function display(result) {
    draft = result
    for (const field of fields) field.value = result[field.dataset.field]
    $('[data-description]').textContent = result.description
    const colors = $('[data-colors]')
    colors.replaceChildren()
    accent = result.colors[0]
    for (const color of result.colors) {
      const button = document.createElement('button')
      button.style.backgroundColor = color
      button.title = color
      button.setAttribute('aria-label', 'Select accent ' + color)
      button.setAttribute('aria-pressed', String(color === accent))
      button.onclick = () => {
        accent = color
        for (const option of colors.children)
          option.setAttribute('aria-pressed', String(option === button))
      }
      colors.append(button)
    }
    picker.replaceChildren(
      ...result.logos.map((item, i) => new Option(item.label + ' ' + (i + 1), String(i))),
    )
    picker.onchange()
    review.hidden = false
    if (!result.logos.length) message('No supported logo found. You can upload one manually.')
    fields[0].focus()
  }
  $('[data-read]').onclick = action(
    'Reading website…',
    async (current) => {
      review.hidden = true
      const base = siteURL(url.value.trim())
      const response = await readResource(base, false, current)
      display({
        ...(await analyze(await readHtml(response), base, current)),
        website: new URL(base).origin,
      })
    },
    'Try importing a saved HTML file instead.',
  )
  $('[data-browse]').onclick = () => file.click()
  file.onchange = action(
    'Reading saved HTML…',
    async (current) => {
      const input = file.files[0]
      file.value = ''
      if (!input) return message('')
      review.hidden = true
      if (input.size > htmlLimit || !/\.html?$/i.test(input.name))
        throw Error('Choose an HTML file up to 2 MB.')
      display(await analyze(await readHtml(input), undefined, current))
    },
    '',
  )
  $('[data-apply]').onclick = action(
    'Applying…',
    async (current) => {
      const values = Object.fromEntries(
        fields.map((field) => [field.dataset.field, field.value.trim()]),
      )
      if (!Object.values(values).some(Boolean) && !accent && !logo && !draft.website && !draft.description)
        return message('No brand details to apply. Enter a name or headline, or load a logo.')
      await apply({
        ...values,
        colors: draft.colors,
        accent,
        logo,
        website: draft.website,
        description: draft.description,
      }, current)
      if (!current.aborted) modal.close()
    },
    'Try a different logo.',
  )
  return open
}
