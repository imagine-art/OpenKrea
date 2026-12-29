import { decodeBackup, encodeBackup } from './studio-backup-format.js'
import { describeBackup, readStudio, restoreStudio, untouchedCanvas } from './studio-backup.js'

const size = (bytes) =>
  bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(bytes / 1e6)) + ' MB'

export function studioBackup({ screen, signal, save }) {
  const dialog = document.createElement('dialog')
  dialog.className = 'studioBackup'
  dialog.setAttribute('aria-labelledby', 'backupTitle')
  dialog.innerHTML = `<h2 id="backupTitle">Studio backup</h2>
    <p>One file with your drawing, Files, saved projects, workflows and layered documents. Use it to
      move to another browser or computer. It contains your pictures and prompts, so keep it private.
      Provider keys and sign-ins are left out.</p>
    <p data-space></p>
    <div class="row"><button data-persist hidden>Protect from automatic cleanup</button></div>
    <div class="row"><button class="primary" data-download>Download backup</button>
      <button data-choose>Restore from a backup</button><input type="file" data-file hidden></div>
    <div data-review hidden>
      <p data-summary></p>
      <label><input type="checkbox" data-canvas> Replace the Realtime drawing in this browser</label>
      <p>Restoring adds what is missing and keeps what is already here. Only restore a backup that
        you made.</p>
      <div class="row"><button class="primary" data-restore>Restore</button></div>
    </div>
    <p role="status" data-status></p>
    <div class="row"><button data-close>Close</button></div>`
  const el = (name) => dialog.querySelector('[data-' + name + ']')
  const status = (text) => (el('status').textContent = text)
  let backup
  let restored = false

  async function busy(text, work) {
    const buttons = [...dialog.querySelectorAll('button:not([data-close])')]
    for (const button of buttons) button.disabled = true
    status(text)
    try {
      await work()
    } catch (error) {
      status(
        error?.name === 'QuotaExceededError'
          ? 'This browser is out of storage. Free some space and restore again.'
          : error?.message || 'The browser storage could not be read.',
      )
    } finally {
      for (const button of buttons) button.disabled = false
    }
  }
  async function space() {
    if (!navigator.storage?.estimate) return
    const [{ usage, quota }, persisted] = await Promise.all([
      navigator.storage.estimate(),
      navigator.storage.persisted?.(),
    ])
    el('space').textContent =
      'About ' + size(usage) + ' used of ' + size(quota) + ' available to this site. ' +
      (persisted
        ? 'The browser will not clear it to free space.'
        : 'The browser may clear it if the computer runs low on space.')
    el('persist').hidden = persisted || !navigator.storage.persist
  }

  el('persist').onclick = () =>
    busy('Asking the browser…', async () => {
      const granted = await navigator.storage.persist()
      await space()
      status(granted ? 'Protected.' : 'The browser declined. Keep a downloaded backup.')
    })
  el('download').onclick = () =>
    busy('Collecting your work…', async () => {
      const file = await encodeBackup(await readStudio())
      const day = new Date().toISOString().slice(0, 10)
      save(file, 'backup-' + day + '.okbackup')
      status('Backup ready · ' + size(file.size) + '.')
    })
  el('choose').onclick = () => el('file').click()
  el('file').onchange = (event) => {
    const [file] = event.target.files
    event.target.value = ''
    if (!file) return
    el('review').hidden = true
    busy('Checking the backup…', async () => {
      backup = await decodeBackup(file)
      const { created, files, drawing } = describeBackup(backup)
      el('summary').textContent =
        'Made ' + new Date(created).toLocaleString() + ' · ' + files + ' item(s) in Files' +
        (drawing ? ' · includes a drawing' : '')
      el('canvas').checked = drawing && (await untouchedCanvas())
      el('canvas').parentElement.hidden = !drawing
      el('review').hidden = false
      status('')
    })
  }
  el('restore').onclick = () =>
    busy('Restoring…', async () => {
      const added = await restoreStudio(backup, { replaceCanvas: el('canvas').checked })
      restored = true
      el('review').hidden = true
      el('close').textContent = 'Reload the studio'
      status('Restored · ' + added + ' item(s) added. Reload to see them. Close other OpenKrea tabs.')
    })
  el('close').onclick = () => dialog.close()
  dialog.onclose = () => {
    dialog.remove()
    // Screens that are open still hold the lists from before the restore.
    if (restored) location.reload()
  }
  signal.addEventListener('abort', () => dialog.close(), { once: true })
  screen.append(dialog)
  dialog.showModal()
  space().catch(() => {})
}
