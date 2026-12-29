import { assistantStore, abilities, addBot, botCard, briefFor, permission, remember, reserve,
  skills, starters, teamProject } from './agent-space.js'
import { schedulePanel } from './agent-tasks.js'
import './agent-hub.css'

export async function assistantHub(ctx) {
  const { $, screen, signal, db, save, brief, inputs, toast } = ctx
  const store = await assistantStore(db)
  if (signal.aborted) return
  const dialog = document.createElement('dialog')
  dialog.id = 'agentHub'
  dialog.setAttribute('aria-label', 'Assistant tools')
  dialog.innerHTML = `<header><b>Assistant tools</b><button type="button" data-close>Close</button></header>
    <nav aria-label="Assistant tools"></nav>
    <div class="agentPane"></div><p role="status" aria-live="polite"></p>`
  screen.append(dialog)
  const host = dialog.querySelector('.agentPane')
  const nav = dialog.querySelector('nav')
  const status = dialog.querySelector('[role=status]')
  let pane
  let tab
  const say = message => { status.textContent = message }
  const post = (message) => dialog.open ? say(message) : toast(message)
  const marker = $('activeAssistant')
  const summary = () => {
    const data = store.data
    const project = data.projects.find(p => p.id === data.project)
    const bot = data.bots.find(b => b.id === data.selected)
    const attached = teamProject()
    const count = data.notes.filter(n => n.active).length
    marker.textContent = [
      bot && '@' + bot.handle, project && project.name, attached && 'Team · ' + attached.name,
      count && count + ' attached', data.memory && 'Memory on',
    ].filter(Boolean).join(' · ')
    marker.hidden = !marker.textContent
    if (marker.textContent) marker.textContent += ' · Review'
  }
  const change = async fn => {
    await store.change(fn)
    if (!signal.aborted) summary()
  }
  function put(text) {
    brief.value = text.slice(0, brief.maxLength)
    brief.dispatchEvent(new Event('input'))
    dialog.close()
    brief.focus()
  }
  function protect(action) {
    return async event => {
      const target = event?.currentTarget
      if (target?.tagName === 'BUTTON') target.disabled = true
      try { await action(event) }
      catch (error) { if (!signal.aborted && error.name !== 'AbortError') post(error.message) }
      finally { if (target?.isConnected && target.tagName === 'BUTTON') target.disabled = false }
    }
  }
  function element(parent, tag, text = '', className = '') {
    const node = document.createElement(tag)
    node.textContent = text
    if (className) node.className = className
    parent.append(node)
    return node
  }
  const line = parent => element(parent, 'div', '', 'agentLine')
  const card = parent => element(parent, 'section')
  const button = (parent, name, action, main = false) => {
    const control = element(parent, 'button', name, main ? 'primary' : '')
    control.type = 'button'
    control.onclick = protect(action)
    return control
  }
  function input(parent, name, value = '', type = 'text', max = 100) {
    const label = element(parent, 'label', name)
    const field = element(label, type === 'area' ? 'textarea' : 'input')
    if (type !== 'area') field.type = type
    field.value = value
    field.maxLength = max
    return field
  }
  function choice(parent, name, options, current) {
    const select = element(element(parent, 'label', name), 'select')
    for (const option of options) {
      const [id, text] = Array.isArray(option) ? option : [option, option]
      select.add(new Option(text, id))
    }
    if (current !== undefined) select.value = String(current)
    return select
  }
  function attachTeam(parent) {
    const team = teamProject()
    if (!team) return
    const group = card(parent)
    element(group, 'strong', 'Team project · ' + team.name)
    element(group, 'p', team.notes)
    button(group, 'Detach from chat', () => {
      sessionStorage.removeItem('openkrea-team-project')
      summary()
      show(tab)
    })
  }
  const ui = { ...ctx, store, host, dialog, element, input, line, button, choice,
    card, say, change, put, show, attachTeam, protect }
  async function show(name) {
    if (signal.aborted) return
    pane?.abort()
    pane = new AbortController()
    const stop = AbortSignal.any([signal, pane.signal])
    tab = name
    for (const item of nav.children) item.setAttribute('aria-pressed', String(item.textContent === name))
    host.replaceChildren()
    say('')
    const current = { ...ui, signal: stop }
    if (name === 'Plan') {
      const { planPanel } = await import('./agent-plan.js')
      if (!stop.aborted) await planPanel(current)
    }
    if (name === 'Context') contextPanel(current)
    if (name === 'Bots') botPanel(current)
    if (name === 'Projects') projectPanel(current)
    if (name === 'Routines') await schedulePanel(current)
    if (!stop.aborted) dialog.scrollTop = 0
  }
  function open(tab) {
    if (!dialog.open) dialog.showModal()
    return show(tab)
  }
  for (const name of ['Plan', 'Context', 'Bots', 'Projects', 'Routines'])
    button(nav, name, () => show(name))
  dialog.querySelector('[data-close]').onclick = () => dialog.close()
  dialog.onclose = () => {
    pane?.abort()
    if (location.hash === '#bots') history.replaceState(null, '', '#agent')
  }
  $('agentHubOpen').onclick = protect(() => open('Plan'))
  marker.onclick = protect(() => open('Context'))
  $('agentBots').onclick = protect(() => open('Bots'))
  signal.addEventListener('abort', () => { pane?.abort(); dialog.remove() }, { once: true })
  summary()
  if (location.hash === '#bots' || location.hash.includes('?bots=1')) await open('Bots')
  return {
    async prepare(message) {
      let scope
      await change(data => {
        permission(data, 'chat')
        scope = briefFor(data, message, teamProject())
        reserve(data, scope, 1)
      })
      return scope
    },
    complete: (scope, text) => scope.bot ? change(data => remember(data, scope, text)) : Promise.resolve(),
  }
}

function contextPanel({ host, store, element, input, card, choice, line, button, attachTeam, change, show, save, protect, say }) {
  const data = store.data
  element(host, 'p', 'Choose the notes, skills and preferences to include in your next draft. They stay in this browser until you send them to your selected local model.')
  attachTeam(host)
  const group = card(host)
  const memory = input(group, 'Remember for future requests', data.memory, 'area', 800)
  button(group, 'Save memory', async () => {
    await change(d => { d.memory = memory.value.trim() })
    say('Preferences saved. Clear the text and save again to forget it.')
  })
  const folderGroup = card(host)
  const folderName = input(folderGroup, 'New folder', '', 'text', 45)
  folderName.placeholder = 'Example · Spring campaign'
  const folder = choice(folderGroup, 'Open folder', data.folders, data.folder || 'Personal')
  const refresh = () => show('Context')
  folder.onchange = protect(async () => {
    await change(d => { d.folder = folder.value })
    refresh()
  })
  const options = line(folderGroup)
  button(options, 'Add folder', async () => {
    const name = folderName.value.trim()
    if (!name || data.folders.includes(name)) throw Error('Choose a new folder name.')
    await change(d => { d.folders.push(name); d.folder = name })
    refresh()
  })
  if (folder.value !== 'Personal') button(options, 'Remove empty folder', async () => {
    await change(d => {
      if (d.notes.some(note => note.folder === folder.value)) throw Error('Move or remove these items first.')
      d.folders = d.folders.filter(name => name !== folder.value)
      d.folder = 'Personal'
    })
    refresh()
  })
  const create = card(host)
  const name = input(create, 'Name', '', 'text', 60)
  const kind = choice(create, 'Save as', ['Note', 'Skill'])
  const text = input(create, 'Text or instructions', '', 'area', 1800)
  const tools = line(create)
  const file = element(tools, 'input')
  file.type = 'file'
  file.accept = '.md,.txt,text/plain,text/markdown'
  file.setAttribute('aria-label', 'Import a note or skill')
  file.onchange = protect(async () => {
    const item = file.files[0]
    if (!item) return
    if (item.size > 7200 || !/\.(md|txt)$/i.test(item.name)) throw Error('Choose a short text or Markdown file.')
    const value = await item.text()
    if (value.length > 1800) throw Error('Shorten your file to 1,800 characters.')
    name.value = item.name.slice(0, 60)
    text.value = value
  })
  const add = button(tools, 'Save and attach', async () => {
    if (!name.value.trim() || !text.value.trim()) throw Error('Enter a name and some text.')
    await change(d => {
      const note = { id: editing || crypto.randomUUID(), name: name.value.trim(), text: text.value.trim(),
        kind: kind.value, folder: target.value, active: true }
      d.notes = [note, ...d.notes.filter(n => n.id !== note.id)]
      d.folder = target.value
    })
    refresh()
  }, true)
  const target = choice(create, 'Save in', data.folders, folder.value)
  let editing
  element(create, 'small', 'Start with a built-in skill')
  const builtins = line(create)
  for (const [title, value] of skills) button(builtins, title, () => {
    editing = undefined
    name.value = title
    text.value = value
    kind.value = 'Skill'
    add.textContent = 'Save and attach'
  })
  for (const note of data.notes.filter(n => n.folder === folder.value || n.active)) {
    const section = card(host)
    element(section, 'b', note.kind + ' · ' + note.name)
    element(section, 'small', note.folder + (note.active ? ' · Attached' : ''))
    element(section, 'p', note.text)
    const row = line(section)
    button(row, note.active ? 'Detach' : 'Attach', async () => {
      await change(d => { d.notes.find(n => n.id === note.id).active = !note.active })
      refresh()
    })
    button(row, 'Edit', () => {
      editing = note.id
      name.value = note.name
      kind.value = note.kind
      target.value = note.folder
      text.value = note.text
      add.textContent = 'Update and attach'
      text.focus()
    })
    button(row, 'Download', () => save(new Blob([note.text], { type: 'text/plain' }), note.name + '.md'))
    button(row, 'Remove', async () => {
      if (!confirm('Remove this saved item?')) return
      await change(d => { d.notes = d.notes.filter(n => n.id !== note.id) })
      refresh()
    })
  }
  const permissions = card(host)
  element(permissions, 'b', 'Permissions')
  element(permissions, 'p', 'Ask requires your review. Allow includes the step in the approved plan. Block prevents new use. Stop existing routines in Routines.')
  for (const [tool, title] of Object.entries(abilities)) {
    const policy = choice(permissions, title, ['Ask', 'Allow', 'Block'], data.permissions[tool] || 'Ask')
    policy.onchange = protect(async () => {
      await change(d => { d.permissions[tool] = policy.value })
      say(title + ' · ' + policy.value)
    })
  }
  if (document.querySelector('[data-tool="connections"]')) {
    const link = element(permissions, 'a', 'Manage connected accounts')
    link.href = '#connections'
  }
}

function botPanel({ host, store, element, input, card, choice, line, button, change, show, save, put, brief, protect }) {
  element(host, 'p', 'Choose or make an assistant, then use its name with @ in a request. Each local draft or tool action uses one of its actions.')
  const data = store.data
  const refresh = () => show('Bots')
  const query = input(host, 'Find a bot', '', 'search', 60)
  const kinds = choice(host, 'Category', ['All', ...new Set([...starters.map(t => t[1]), ...data.bots.map(b => b.category)])])
  const listing = element(host, 'div')
  const form = card(host)
  const name = input(form, 'Assistant name', '', 'text', 44)
  const category = input(form, 'Group', 'Writing', 'text', 32)
  const role = input(form, 'What should this assistant do?', '', 'area', 1000)
  const effort = choice(form, 'Writing length', [[64, 'Brief'], [128, 'Standard'], [256, 'Longer']], 128)
  const limit = input(form, 'Action budget', '30', 'number')
  limit.min = 1
  limit.max = 1000
  let editing
  const saveBot = button(form, 'Create assistant', async () => {
    const item = botCard({ name: name.value, category: category.value, role: role.value,
      effort: +effort.value, limit: +limit.value })
    await change(d => {
      if (editing) Object.assign(d.bots.find(b => b.id === editing), item)
      else addBot(d, item)
    })
    refresh()
  }, true)
  const file = input(form, 'Import a shared assistant', '', 'file')
  file.accept = '.json'
  file.onchange = protect(async () => {
    const source = file.files[0]
    if (!source) return
    if (source.size > 10000) throw Error('Choose a smaller assistant card.')
    const parsed = JSON.parse(await source.text())
    if (parsed.format !== 'openkrea-assistant/1') throw Error('Choose an exported assistant.')
    fill(botCard(parsed))
  })
  function fill(item) {
    editing = item.id
    name.value = item.name
    role.value = item.role
    effort.value = item.effort || 128
    category.value = item.category
    limit.value = item.limit || 30
    saveBot.textContent = editing ? 'Save changes' : 'Create assistant'
    name.focus()
  }
  function draw() {
    listing.replaceChildren()
    const candidates = [...data.bots, ...starters.map(([name, category, role]) => ({ name, category, role }))]
    for (const bot of candidates) {
      if (kinds.value !== 'All' && bot.category !== kinds.value) continue
      if (![bot.name, bot.role, bot.handle].join(' ').toLowerCase().includes(query.value.toLowerCase())) continue
      const group = card(listing)
      element(group, 'b', bot.name + (bot.id ? ' · @' + bot.handle : ''))
      element(group, 'small', bot.category + (bot.id ? ' · ' + bot.used + ' of ' + bot.limit + ' actions' : ' · Template'))
      element(group, 'p', bot.role)
      if (!bot.id) {
        button(group, 'Customize', () => fill(bot))
        continue
      }
      const row = line(group)
      button(row, bot.id === data.selected ? 'Unpin' : 'Pin for chat', async () => {
        await change(d => { d.selected = d.selected === bot.id ? '' : bot.id })
        refresh()
      })
      button(row, 'Delegate', () => put('@' + bot.handle + ' ' + brief.value.replace(/^@\S+\s*/, '')))
      button(row, 'Edit', () => fill(bot))
      button(row, 'Clone', () => fill({ ...botCard(bot), name: (bot.name + ' copy').slice(0, 44) }))
      button(row, 'Share card', () => save(new Blob([JSON.stringify({ format: 'openkrea-assistant/1',
        ...botCard(bot) }, null, 2)], { type: 'application/json' }), bot.handle + '.json'))
      const memory = element(group, 'details')
      element(memory, 'summary', bot.frozen ? 'Memory frozen' : 'Memory')
      element(memory, 'p', bot.memory || 'Recent drafts will appear here. Team project drafts are excluded.')
      const tools = line(memory)
      button(tools, bot.frozen ? 'Resume memory' : 'Freeze memory', async () => {
        await change(d => { d.bots.find(b => b.id === bot.id).frozen = !bot.frozen })
        refresh()
      })
      button(tools, 'Forget drafts', async () => {
        await change(d => { d.bots.find(b => b.id === bot.id).memory = '' })
        refresh()
      })
      button(tools, 'Remove assistant', async () => {
        if (!confirm('Remove this assistant and its memory? Existing routines are managed separately.')) return
        await change(d => {
          d.bots = d.bots.filter(b => b.id !== bot.id)
          if (d.selected === bot.id) d.selected = ''
        })
        refresh()
      })
    }
    if (!listing.childElementCount) element(listing, 'p', 'No matches. Try a different name or category.')
  }
  query.oninput = kinds.onchange = draw
  draw()
}

function projectPanel({ host, store, element, input, card, line, button, change, show, attachTeam, inputs, dialog }) {
  const refresh = () => show('Projects')
  element(host, 'p', 'Keep a brief, pictures and a shared action limit for a group of local assistants. Attach a project to include its notes in a draft.')
  attachTeam(host)
  const data = store.data
  const group = card(host)
  const name = input(group, 'Project name', '', 'text', 60)
  const notes = input(group, 'Brief', '', 'area', 1400)
  const limit = input(group, 'Action budget', '50', 'number')
  let editing
  const add = button(group, 'Create project', async () => {
    if (!name.value.trim() || !Number.isInteger(+limit.value) || +limit.value < 1 || +limit.value > 1000)
      throw Error('Enter a name and a budget of 1 to 1,000 actions.')
    await change(d => {
      const update = { name: name.value.trim(), notes: notes.value.trim(), limit: +limit.value }
      if (editing) Object.assign(d.projects.find(p => p.id === editing), update)
      else {
        d.project = crypto.randomUUID()
        d.projects.unshift({ ...update, id: d.project, assets: [], used: 0 })
      }
    })
    refresh()
  }, true)
  for (const project of data.projects) {
    const section = card(host)
    element(section, 'b', project.name)
    element(section, 'small', project.used + ' of ' + project.limit + ' actions')
    element(section, 'p', project.notes)
    const row = line(section)
    button(row, project.id === data.project ? 'Detach' : 'Attach', async () => {
      await change(d => { d.project = d.project === project.id ? '' : project.id })
      refresh()
    })
    button(row, 'Edit', () => {
      editing = project.id
      name.value = project.name
      notes.value = project.notes
      limit.value = project.limit
      add.textContent = 'Save project'
      name.focus()
    })
    button(row, 'Add current attachment', async () => {
      if (!inputs.photo()) throw Error('Close this panel and attach an image to your message first.')
      await change(d => {
        const selected = d.projects.find(p => p.id === project.id)
        if (selected.assets.length >= 12) throw Error('Remove a picture first. Up to 12 per project.')
        selected.assets.push({ ...inputs.photo(), id: crypto.randomUUID() })
      })
      refresh()
    })
    button(row, 'Remove project', async () => {
      if (!confirm('Remove this project and its pictures?')) return
      await change(d => {
        d.projects = d.projects.filter(p => p.id !== project.id)
        if (d.project === project.id) d.project = ''
      })
      refresh()
    })
    for (const picture of project.assets) {
      const actions = line(section)
      const img = element(actions, 'img')
      img.src = picture.image
      img.alt = picture.text
      button(actions, 'Use picture', () => {
        inputs.restore(picture)
        dialog.close()
      })
      button(actions, 'Remove picture', async () => {
        await change(d => {
          const selected = d.projects.find(p => p.id === project.id)
          selected.assets = selected.assets.filter(a => a.id !== picture.id)
        })
        refresh()
      })
    }
  }
}
