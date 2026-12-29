// The Realtime canvas is one record that every tab shares. A revision, checked and
// replaced in the same transaction as the drawing, keeps a tab that is behind
// from silently writing over newer work.
export function canvasStore(store) {
  // The revision this tab opened, followed by the ones it wrote.
  const known = new Set()
  const run = (mode, work) =>
    store(
      mode,
      (records) =>
        new Promise((resolve, reject) => {
          const { transaction } = records
          let result
          transaction.oncomplete = () => resolve(result)
          transaction.onabort = () => reject(transaction.error || Error('Storage is unavailable.'))
          work(records, (value) => (result = value))
        }),
    )
  return {
    load: () =>
      run('readonly', (records, done) => {
        const current = records.get('current')
        const workspace = records.get('workspace')
        const revision = records.get('revision')
        revision.onsuccess = () => {
          known.add(revision.result)
          done([current.result, workspace.result])
        }
      }),
    // Resolves to false, writing nothing, when another tab saved a newer drawing.
    // `edited` marks a change to the drawing that other tabs must not replace.
    save: (entries, edited) =>
      run('readwrite', (records, done) => {
        const stored = records.get('revision')
        stored.onsuccess = () => {
          if (stored.result !== undefined && !known.has(stored.result)) return done(false)
          for (const [key, value] of entries) records.put(value, key)
          if (edited) {
            const next = crypto.randomUUID()
            known.add(next)
            records.put(next, 'revision')
          }
          done(true)
        }
      }),
    // The person chose this tab's drawing over the stored one.
    takeOver: () =>
      run('readonly', (records, done) => {
        const stored = records.get('revision')
        stored.onsuccess = () => done(known.add(stored.result))
      }),
  }
}
