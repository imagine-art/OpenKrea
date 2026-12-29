import { get, set } from 'idb-keyval'

const scanKey = 'scan-project-v1'

// Executed only by scan.html. Closing the frame releases the PlayCanvas
// scene, GPU resources, workers and document-wide keyboard listeners.
export async function startScan() {
  const loading = document.getElementById('scanLoading')
  try {
    const [{ main }] = await Promise.all([
      import('../../vendor/supersplat/src/main.ts'),
      import('../../vendor/supersplat/src/ui/scss/style.scss'),
      import('@fontsource-variable/inter/index.css'),
    ])
    loading.remove()
    const events = await main()
    window.frameElement?.dispatchEvent(new CustomEvent('scan-ready', { detail: events }))
  } catch (error) {
    console.error(error)
    loading.textContent = 'Could not open the scan editor. Turn on hardware acceleration and reload this page.'
    document.body.replaceChildren(loading)
    window.frameElement?.dispatchEvent(new Event('scan-error'))
  }
}

export function openScan({ host, db, signal }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'scanStudio'
  dialog.setAttribute('aria-label', 'Edit a 3D scan')
  dialog.innerHTML = `
    <div>
      <button data-import disabled>Open scan</button>
      <button data-save disabled>Save in browser</button>
      <button data-open hidden>Reopen saved scan</button>
      <button data-close>Close</button>
      <span role="status">Opening the editor…</span>
    </div>
    <iframe title="3D scan editor"></iframe>`
  const frame = dialog.querySelector('iframe')
  const status = dialog.querySelector('[role=status]')
  const add = dialog.querySelector('[data-import]')
  const save = dialog.querySelector('[data-save]')
  const reopen = dialog.querySelector('[data-open]')
  let editor, busy = false
  const close = () => {
    if (busy) return
    if (editor?.invoke('scene.dirty') && !confirm('Close this scan and discard unsaved edits?')) return
    dialog.close()
  }
  dialog.querySelector('[data-close]').onclick = close
  dialog.oncancel = (event) => {
    event.preventDefault()
    close()
  }
  const release = () => {
    signal.removeEventListener('abort', release)
    dialog.remove()
    editor = null
  }
  signal.addEventListener('abort', release, { once: true })
  dialog.onclose = release
  frame.addEventListener('scan-error', () => { status.textContent = 'Editor unavailable.' })
  frame.addEventListener('scan-ready', async ({ detail }) => {
    editor = detail
    status.textContent = 'Drop a .ply, .splat or .ssproj file here. Choose File → Export to download your changes.'
    add.disabled = false
    save.disabled = false
    add.onclick = () => editor.invoke('scene.import')
    try {
      reopen.hidden = !(await get(scanKey, db))
    } catch {
      status.textContent = 'Storage unavailable. Use File → Save as to keep your scan.'
      save.disabled = true
    }
  }, { once: true })

  async function project(action) {
    if (!editor || busy) return
    busy = true
    add.disabled = save.disabled = reopen.disabled = true
    try {
      if (action === 'save') {
        if (!editor.invoke('scene.allSplats').length) {
          status.textContent = 'Open a scan before saving.'
          return
        }
        status.textContent = 'Saving scan…'
        frame.inert = true
        const file = await editor.invoke('doc.snapshot')
        if (!file) throw Error()
        await set(scanKey, file, db)
        editor?.fire('doc.saved')
        reopen.hidden = false
        status.textContent = 'Scan saved in this browser.'
      } else {
        const file = await get(scanKey, db)
        if (!file) throw Error()
        if (await editor?.invoke('doc.load', file)) {
          editor.fire('doc.saved')
          status.textContent = 'Saved scan restored.'
        }
      }
    } catch {
      status.textContent = action === 'save'
        ? 'Could not save the scan. Use File → Save as to download a copy.'
        : 'Could not reopen that project. Try File → Open with your saved copy.'
    } finally {
      busy = frame.inert = false
      add.disabled = save.disabled = reopen.disabled = false
    }
  }
  save.onclick = () => project('save')
  reopen.onclick = () => project('open')
  frame.src = new URL('./scan.html', document.baseURI).href
  host.append(dialog)
  dialog.showModal()
}
