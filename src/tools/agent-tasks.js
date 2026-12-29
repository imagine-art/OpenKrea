import { briefFor, permission, reserve, teamProject } from './agent-space.js'

// The runner stores a reviewed text snapshot. Later changes to notes, tools,
// permission settings or attachments never expand the scope of an existing job.
export async function schedulePanel({ runner, store, change, host, element, input, choice, card,
  line, button, dialog, signal, say, brief, put, save, protect }) {
  element(host, 'p', 'Have a local chat model draft text while this tab is closed. Keep the paired app and Ollama open. No provider charges. Each scheduled draft reserves one action.')
  if (!runner.connected()) {
    button(host, 'Connect the local app', () => { dialog.close(); runner.pair('comfyui') }, true)
    return
  }
  const request = (operation, props) => runner.agent({ schedule: true, box: store.data.box, operation, ...props }, signal)
  const form = card(host)
  const list = element(host, 'div')
  async function refresh() {
    const { jobs } = await request('list')
    if (signal.aborted) return
    list.replaceChildren()
    if (!jobs.length) element(list, 'small', 'No scheduled drafts in this browser.')
    for (const { id, task, due, last, remaining, result, state, error } of jobs) {
      const group = card(list)
      element(group, 'b', task.name + ' · ' + state)
      element(group, 'small', task.model + ' · ' + remaining + ' of ' + task.runs + ' actions left')
      if (due) element(group, 'p', 'Next run · ' + new Date(due).toLocaleString())
      if (last) element(group, 'p', 'Last attempt · ' + new Date(last).toLocaleString())
      if (error) element(group, 'p', error)
      const details = element(group, 'details')
      element(details, 'summary', 'Approved instructions')
      element(details, 'p', task.prompt)
      if (result) element(group, 'p', result)
      const tools = line(group)
      if (result) {
        button(tools, 'Use draft', () => put(result))
        button(tools, 'Download TXT', () => save(new Blob([result], { type: 'text/plain' }), 'draft.txt'))
      }
      if (due || state === 'Writing') button(tools, 'Stop task', async () => {
        await request('stop', { id })
        await refresh()
      })
      if (state === 'Failed' || state === 'Stopped') button(tools, 'Edit and retry', () => {
        const edit = form.querySelector('textarea')
        if (!edit) throw Error('Connect Ollama and reopen Routines.')
        edit.value = task.prompt.slice(0, edit.maxLength)
        edit.focus()
      })
      button(tools, 'Delete task', async () => {
        if (!confirm('Stop and remove this task and its stored draft?')) return
        await request('remove', { id })
        await refresh()
      })
    }
  }
  button(host, 'Refresh tasks', refresh)
  await refresh()
  if (signal.aborted) return
  let models
  try { models = (await runner.agent({}, signal)).models }
  catch (e) { if (!signal.aborted) say(e.message); return }
  if (signal.aborted) return
  if (!models.length) {
    element(form, 'p', 'Install a local chat model in Ollama. Reopen Routines to select it.')
    return
  }
  const name = input(form, 'Task name', 'Idea draft')
  const model = choice(form, 'Local chat model', models)
  const text = input(form, 'Request', brief.value, 'area', 2000)
  text.placeholder = 'Suggest three lighting setups for a tabletop photograph.'
  const repeat = choice(form, 'When', [['once', 'Once'], ['weekdays', 'Weekdays'], ['daily', 'Every day']])
  const at = input(form, 'Date and time', '', 'datetime-local')
  const time = input(form, 'Local time', '09:00', 'time')
  const runs = input(form, 'Number of drafts', '5', 'number')
  runs.min = 1
  runs.max = 30
  const schedule = () => {
    at.parentElement.hidden = repeat.value !== 'once'
    runs.parentElement.hidden = time.parentElement.hidden = repeat.value === 'once'
  }
  repeat.onchange = schedule
  schedule()
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  element(form, 'small', 'Time zone · ' + timezone + '. Only the most recent successful draft is kept. Your selected context will be shown before it is saved on this computer.')
  button(form, 'Review schedule', async () => {
    if (!name.value.trim() || !text.value.trim()) throw Error('Enter a name and request.')
    const scope = briefFor(store.data, text.value, teamProject())
    if (scope.team) throw Error('Detach the team project before scheduling a private draft.')
    const once = repeat.value === 'once'
    const when = new Date(at.value)
    if (once && !(when.getTime() > Date.now() && when.getTime() < Date.now() + 366 * 86400000))
      throw Error('Choose a future date within one year.')
    if (!once && (!time.value || !runs.value || !runs.checkValidity()))
      throw Error('Choose a time and between 1 and 30 drafts.')
    const task = { name: name.value.trim(), model: model.value, prompt: scope.content, repeat: repeat.value,
      time: time.value, timezone, at: once ? when.getTime() : undefined, runs: once ? 1 : +runs.value,
      maxTokens: scope.effort || 128 }
    if (task.prompt.length > 5000) throw Error('Shorten your request or detach some context.')
    permission(store.data, 'chat')
    permission(store.data, 'schedule')
    if (!confirm('Reserve ' + task.runs + ' actions with ' + task.model + ' on this computer?\n' +
        (once ? when.toLocaleString() : repeat.selectedOptions[0].text + ' at ' + time.value) +
        '\n\n' + task.prompt + '\n\nYou can stop the task in Routines.')) return
    await change(data => {
      permission(data, 'chat')
      permission(data, 'schedule')
      reserve(data, scope, task.runs)
    })
    await request('create', { task, approved: true })
    await refresh()
    say('Scheduled. Keep the local app open.')
  }, true)
  let updating = false
  const timer = setInterval(protect(async () => {
    if (updating || document.hidden || !list.textContent.includes('Writing')) return
    updating = true
    try { await refresh() } finally { updating = false }
  }), 4000)
  signal.addEventListener('abort', () => clearInterval(timer), { once: true })
}
