import { keepOffline, offlineList, removeOffline, savedList } from './offline.js'

const megabytes = (bytes) => Math.round(bytes / 1e6) + ' MB'

export function offlinePanel() {
  const dialog = document.createElement('dialog')
  dialog.className = 'offlinePanel'
  dialog.setAttribute('aria-labelledby', 'offlineTitle')
  dialog.innerHTML = `<h2 id="offlineTitle">Offline copy</h2>
    <p>Save the studio in this browser so it opens without a connection. Online, you still get the
      newest version. Model downloads and provider jobs are not part of the copy.</p>
    <p role="status" data-status>Checking…</p>
    <div class="row"><button class="primary" data-save disabled>Save for offline use</button>
      <button data-remove hidden>Remove the copy</button><button data-close>Close</button></div>`
  const el = (name) => dialog.querySelector('[data-' + name + ']')
  const status = (text) => (el('status').textContent = text)
  const controller = new AbortController()

  async function show() {
    const [saved, list] = await Promise.all([savedList(), offlineList().catch(() => null)])
    const size = (value) => megabytes(value.files.reduce((sum, file) => sum + file.size, 0))
    el('remove').hidden = !saved
    el('save').disabled = !list || saved?.version === list.version
    el('save').textContent = saved ? 'Update the copy' : 'Save for offline use'
    if (saved) status('Ready to open offline · ' + size(saved))
    else if (list) status('Downloads ' + size(list))
    else status('An offline copy needs a connection and a built copy of the studio.')
  }
  el('save').onclick = async () => {
    el('save').disabled = el('remove').disabled = true
    try {
      await keepOffline({
        signal: controller.signal,
        progress: (done, total) => status('Saving ' + megabytes(done) + ' of ' + megabytes(total)),
      })
      navigator.storage?.persist?.().catch(() => {})
      await show()
    } catch (error) {
      // Closing the panel cancels. Do not finish a half copy behind the person's back.
      if (controller.signal.aborted) {
        if (!(await savedList())) await removeOffline()
        return
      }
      el('save').disabled = false
      status(
        error.name === 'QuotaExceededError'
          ? 'This browser is out of storage. Free some space and try again.'
          : 'The download stopped. Try again to finish it.',
      )
    } finally {
      el('remove').disabled = false
    }
  }
  el('remove').onclick = async () => {
    await removeOffline()
    await show()
  }
  el('close').onclick = () => dialog.close()
  dialog.onclose = () => {
    controller.abort()
    dialog.remove()
  }
  document.body.append(dialog)
  dialog.showModal()
  show().catch(() => status('This browser does not allow an offline copy here.'))
}
