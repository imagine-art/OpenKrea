import { del, get, update } from 'idb-keyval'

const historyKey = (id) => 'workflow-history-' + id
export const deleteHistory = (id, db) => del(historyKey(id), db)

export function appHistory({ id, version, db, container, signal, toast }) {
  const details = document.createElement('details')
  details.className = 'appHistory'
  details.innerHTML =
    '<summary></summary><div class="row"><button data-sort-runs>Sort runs · Latest first</button><button data-clear-runs>Clear history</button></div><ol></ol>'
  container.replaceChildren(details)
  const select = details.querySelector('[data-sort-runs]')
  let sortIndex = 0
  let records = []
  const key = historyKey(id)
  const shown = () => details.isConnected && !signal.aborted
  function draw() {
    if (!shown()) return
    details.querySelector('summary').textContent =
      'Run history · v' + version + ' · ' + records.length
    const list = details.querySelector('ol')
    list.replaceChildren()
    const compare = [(a, b) => b.at - a.at, (a, b) => a.at - b.at, (a, b) => b.ms - a.ms][sortIndex]
    for (const record of records.slice().sort(compare)) {
      const line = document.createElement('li')
      line.dataset.outcome = record.status
      line.textContent =
        new Date(record.at).toLocaleString() +
        ' · ' +
        record.status +
        ' · ' +
        record.outputs +
        (record.outputs === 1 ? ' output' : ' outputs') +
        ' · ' +
        (record.ms / 1000).toFixed(2) +
        ' s'
      list.append(line)
    }
    if (!records.length) list.textContent = 'No runs saved for this version.'
  }
  select.onclick = () => {
    sortIndex = (sortIndex + 1) % 3
    select.textContent =
      'Sort runs · ' + ['Latest first', 'Earliest first', 'Longest first'][sortIndex]
    draw()
  }
  details.querySelector('[data-clear-runs]').onclick = async () => {
    if (!confirm('Clear this version’s run history? Saved pictures stay in Files.')) return
    try {
      await deleteHistory(id, db)
      records = []
      draw()
    } catch {
      toast('Could not clear history in this browser.')
    }
  }
  draw()
  get(key, db)
    .then((saved) => {
      records = saved || []
      draw()
    })
    .catch(() => toast('Could not load run history.'))
  return async ({ status, outputs, started }) => {
    // Keep only outcome, output count and timing. Never store input or output
    // media, private prompts, the provider response, or runner configuration.
    const record = { status, outputs, at: Date.now(), ms: Math.round(performance.now() - started) }
    try {
      await update(key, (old = []) => (records = [record, ...old].slice(0, 30)), db)
      draw()
    } catch {
      if (shown()) toast('Could not save history. Download your results before leaving.')
    }
  }
}
