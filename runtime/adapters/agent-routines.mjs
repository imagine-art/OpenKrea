// Only explicit, local Ollama writing tasks are scheduled. No generation keys,
// credentials or arbitrary tool calls are accepted from the model.
import { Cron } from 'croner'
import { randomUUID, createHash } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export function scheduleSpec({ repeat, time, timezone, runs, at }) {
  if (!Number.isInteger(runs) || runs < 1 || runs > 30) throw Error('Choose 1 to 30 runs.')
  if (repeat === 'once') {
    if (runs !== 1 || !Number.isSafeInteger(at) || at <= Date.now() || at > Date.now() + 366 * 86400000)
      throw Error('Choose a future date within one year.')
    return new Date(at)
  }
  if (!['daily', 'weekdays'].includes(repeat) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw Error('Choose a daily or weekday time.')
  try {
    if (!timezone || typeof timezone !== 'string') throw Error()
    new Intl.DateTimeFormat('en', { timeZone: timezone })
  } catch { throw Error('Choose a valid time zone.') }
  const [h, m] = time.split(':').map(Number)
  return m + ' ' + h + ' * * ' + (repeat === 'weekdays' ? '1-5' : '*')
}

// Jobs survive a tab closing. The local launcher need only stay open at the
// scheduled time. A single atomic update claims each due run before calling AI.
export function routines(agent, path = join(homedir(), '.openkrea', 'routines.sqlite')) {
  const active = new Map()
  const timers = new Map()
  let db
  let closed = false
  function open() {
    if (db) return
    if (path !== ':memory:') mkdirSync(dirname(path), { mode: 0o700, recursive: true })
    db = new DatabaseSync(path)
    db.exec(`PRAGMA busy_timeout=1000;
      CREATE TABLE IF NOT EXISTS routines(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL, task TEXT NOT NULL,
        remaining INTEGER NOT NULL, due INTEGER, state TEXT NOT NULL,
        last INTEGER, result TEXT, error TEXT
      )`)
    expire()
    for (const row of db.prepare('SELECT * FROM routines WHERE due IS NOT NULL').all()) arm(row)
  }
  // Do not automatically repeat an interrupted run. A draft times out after three
  // minutes, so an older one belongs to a runner that is no longer open. Check on
  // every request, because a restart can come sooner than that.
  function expire() {
    db.prepare("UPDATE routines SET state='Stopped', due=NULL WHERE state='Writing' AND last < ?")
      .run(Date.now() - 240000)
  }
  function next(task) {
    if (task.repeat === 'once') return null
    return new Cron(scheduleSpec(task), { timezone: task.timezone }).nextRun()?.getTime() ?? null
  }
  function arm(row) {
    timers.get(row.id)?.stop()
    timers.delete(row.id)
    if (!row.due || closed) return
    const job = new Cron(new Date(Math.max(row.due, Date.now() + 100)), { unref: true },
      async () => {
        timers.delete(row.id)
        if (closed) return
        const claimed = db.prepare(`UPDATE routines SET state='Writing', remaining=remaining-1,
          last=?, due=NULL, error=NULL WHERE id=? AND due=? AND remaining>0`)
          .run(Date.now(), row.id, row.due)
        if (!claimed.changes) return
        const request = new AbortController()
        active.set(row.id, request)
        const task = JSON.parse(row.task)
        let result, error
        try {
          const reply = await agent.run({
            model: task.model, maxTokens: task.maxTokens,
            messages: [{ role: 'user', content: task.prompt }],
          }, request.signal)
          if (!reply.text?.trim()) throw Error('No draft returned. Check your local chat model.')
          result = reply.text
        } catch (e) { error = e.message || 'Check Ollama and try again.' }
        finally { active.delete(row.id) }
        if (closed || request.signal.aborted) return
        const due = row.remaining > 1 ? next(task) : null
        const state = due ? 'Scheduled' : error ? 'Failed' : 'Finished'
        const updated = db.prepare(`UPDATE routines SET state=?, due=?, result=coalesce(?,result), error=?
          WHERE id=? AND state='Writing'`).run(state, due, result ?? null, error ?? null, row.id)
        if (updated.changes && due) arm({ ...row, due, remaining: row.remaining - 1 })
      })
    timers.set(row.id, job)
  }

  if (existsSync(path)) open()
  function stop(id) {
    timers.get(id)?.stop()
    timers.delete(id)
    active.get(id)?.abort()
    active.delete(id)
  }
  return {
    close() {
      if (closed) return
      closed = true
      for (const id of [...timers.keys(), ...active.keys()]) {
        stop(id)
        db.prepare("UPDATE routines SET state='Stopped' WHERE id=? AND state='Writing' AND due IS NULL").run(id)
      }
      db?.close()
    },
    async handle({ box, operation, id, task, approved }) {
      if (closed || !/^[\da-f-]{36}$/.test(box || '')) throw Error('Open the original browser profile.')
      const owner = createHash('sha256').update(box).digest('hex')
      if (!db && operation === 'list') return { jobs: [] }
      open()
      expire()
      if (operation === 'create') {
        if (!approved || approved !== true || typeof task?.prompt !== 'string' ||
            !task.prompt.trim() || task.prompt.length > 5000 ||
            typeof task.name !== 'string' || !task.name.trim() || task.name.length > 100 ||
            ![64, 128, 256].includes(task.maxTokens)) throw Error('Review the draft and approve the schedule.')
        if (db.prepare('SELECT COUNT(*) n FROM routines WHERE owner=?').get(owner).n >= 50)
          throw Error('Remove a previous task before adding another.')
        if (!(await agent.run({})).models.includes(task.model)) throw Error('Choose an installed chat model.')
        if (closed) throw Error('The runner stopped.')
        const { repeat, time, timezone, runs, at, prompt, model, name, maxTokens } = task
        const details = { repeat, time, timezone, runs, at, prompt, model, name, maxTokens }
        const spec = scheduleSpec(details)
        const due = repeat === 'once' ? spec.getTime() : next(details)
        const row = { id: randomUUID(), task: JSON.stringify(details), due, remaining: runs }
        db.prepare("INSERT INTO routines (id,owner,task,remaining,due,state) VALUES(?,?,?,?,?,'Scheduled')")
          .run(row.id, owner, row.task, runs, due)
        arm(row)
      } else if (operation === 'remove' || operation === 'stop') {
        if (!db.prepare('SELECT id FROM routines WHERE id=? AND owner=?').get(id, owner))
          throw Error('This task is unavailable.')
        stop(id)
        db.prepare(operation === 'remove' ? 'DELETE FROM routines WHERE id=?' :
          "UPDATE routines SET due=NULL,state='Stopped' WHERE id=?").run(id)
      } else if (operation !== 'list') throw Error('Unknown schedule action.')
      const jobs = db.prepare(`SELECT id,task,state,due,remaining,last,result,error FROM routines
        WHERE owner=? ORDER BY rowid DESC`).all(owner).map(row => ({ ...row, task: JSON.parse(row.task) }))
      return { jobs }
    },
  }
}
