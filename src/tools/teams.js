import './teams.css'

const roles = { owner: 'Owner', admin: 'Admin', member: 'Member' }
const control = (tag, value = '', cls) => {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  node.textContent = value
  return node
}
function button(label, onClick, primary = false) {
  const node = control('button', label, primary ? 'primary' : '')
  node.type = onClick ? 'button' : 'submit'
  node.onclick = onClick
  return node
}
function field(parent, label, name, props = {}) {
  const wrapper = control('label', label)
  const input = control('input')
  Object.assign(input, { name, required: true, maxLength: 80 }, props)
  wrapper.append(input)
  parent.append(wrapper)
  return input
}
function select(parent, label, items, value) {
  const wrapper = control('label', label)
  const node = control('select')
  for (const [id, name] of items) node.add(new Option(name, id))
  node.value = value
  wrapper.append(node)
  parent.append(wrapper)
  return node
}
function card(parent, title, body) {
  const node = control('section')
  node.append(control('h3', title))
  if (body) node.append(control('p', body))
  parent.append(node)
  return node
}

export async function teams({ root, api, me, refresh, signal, go }) {
  const panel = control('div', '', 'teamManager')
  const notice = control('p')
  notice.setAttribute('role', 'status')
  root.append(panel)
  panel.append(control('p', 'Invite collaborators and choose who can manage each workspace.'), notice)
  const params = new URLSearchParams(location.hash.split('?')[1])
  const invite = params.get('invite')
  function changed(clearInvite = false) {
    sessionStorage.removeItem('openkrea-team-project')
    if (clearInvite && invite) history.replaceState(null, '', '#workspace?tab=teams')
    refresh()
  }
  let busy = false
  const action = fn => async event => {
    event?.preventDefault()
    if (busy || signal.aborted) return
    busy = true
    panel.inert = true
    notice.textContent = 'Saving…'
    try {
      await fn()
      if (notice.textContent === 'Saving…') notice.textContent = ''
    } catch (error) {
      notice.textContent = error.message
      notice.scrollIntoView({ block: 'nearest' })
    } finally {
      busy = false
      panel.inert = false
    }
  }
  const post = (name, payload = {}) => api('/teams/' + name, payload)
  const form = (parent, fn) => {
    const node = control('form')
    node.onsubmit = action(() => fn(Object.fromEntries(new FormData(node))))
    parent.append(node)
    return node
  }
  const logout = () => button('Sign out', action(async () => {
    await post('logout')
    changed()
  }))
  let invitation
  if (invite) {
    try {
      invitation = await post('invitation', { invite })
    } catch (error) {
      notice.textContent = error.message
    }
    const message = invitation && 'Invited as ' + roles[invitation.role] + ' · ' + invitation.email
    const preview = card(panel, invitation ? 'Join ' + invitation.name : 'Invitation unavailable', message)
    if (invitation && me) {
      if (me.email !== invitation.email || me.sso) {
        preview.append(control('p', 'Sign out first, then use the email on the invitation.'), logout())
      } else {
        preview.append(button('Join workspace', action(async () => {
          await post('accept', { invite })
          changed(true)
        }), true))
      }
    }
    preview.append(button('Dismiss invitation', () => changed(true)))
    if (me || !invitation) return
  }

  if (!me) {
    const register = invitation ? !invitation.existing : (await api('/teams/setup')).first
    if (signal.aborted) return
    const entry = card(panel, register ? 'Create your account' : 'Sign in',
      register && !invite ? 'Create the first workspace and invite your team.' : undefined)
    const auth = form(entry, async data => {
      await post(register ? 'register' : 'login', { ...data, invite })
      changed(true)
    })
    if (register) field(auth, 'Your name', 'name', { autocomplete: 'name' })
    if (register && !invite) field(auth, 'Workspace name', 'workspace', { placeholder: 'Studio team' })
    field(auth, 'Email', 'email', {
      type: 'email', autocomplete: 'username', maxLength: 254,
      value: invitation?.email || '', readOnly: !!invitation,
    })
    field(auth, 'Password', 'password', {
      type: 'password', minLength: 12, maxLength: 256, placeholder: 'At least 12 characters',
      autocomplete: register ? 'new-password' : 'current-password',
    })
    auth.append(button(invite ? register ? 'Create account and join' : 'Sign in and join'
      : register ? 'Create workspace' : 'Sign in', null, true))
    if (!register && !invite) {
      const company = card(panel, 'Sign in with your organization',
        'Use the domain your administrator connected to your organization.')
      const sso = form(company, async ({ domain }) => {
        const query = new URLSearchParams({ domain: domain.trim(), format: 'json' })
        const { redirect } = await api('/organization/sso?' + query)
        if (signal.aborted) return
        const url = new URL(redirect)
        if (url.protocol !== 'https:' || url.username || url.password)
          throw Error('Ask your administrator to check your company sign-in address.')
        location.assign(url.href)
      })
      field(sso, 'Company domain', 'domain', { placeholder: 'example.org', maxLength: 253 })
      sso.append(button('Continue with company sign-in'))
    }
    return
  }

  const { workspaces } = await api('/teams/list')
  if (signal.aborted) return
  const active = card(panel, me.name, me.email + ' · ' + roles[me.role])
  const row = control('div', '', 'teamRow')
  active.append(row)
  const choices = workspaces.map(w => [w.id, w.name + (w.archived ? ' (archived)' : '')])
  const picker = select(row, 'Workspace', choices, me.workspace)
  picker.onchange = action(async () => {
    try {
      await post('switch', { workspace: picker.value })
      changed()
    } catch (error) {
      picker.value = me.workspace
      throw error
    }
  })
  row.append(logout())
  if (!me.sso) {
    const details = control('details')
    details.append(control('summary', 'New workspace'))
    const create = form(details, async data => {
      await post('create', data)
      changed()
    })
    field(create, 'Workspace name', 'name', { placeholder: 'Client projects' })
    create.append(button('Create workspace'))
    active.append(details)
  }
  if (me.archived) {
    active.append(control('p', 'Archived workspace. Switch to an active workspace to continue.'))
    if (me.role === 'owner') active.append(button('Manage archive', () => go('workspace?tab=organization')))
    return
  }

  const { members, invitations } = await api('/teams/members')
  if (signal.aborted) return
  const owner = me.role === 'owner'
  const admin = me.role === 'admin' || owner
  const allRoles = Object.entries(roles)
  if (admin) {
    const inviteCard = card(panel, 'Invite someone',
      'Share the private link directly with the invited person. It expires in seven days.')
    const output = control('div', '', 'teamInvite')
    async function generate(data) {
      const link = await post('invite', data)
      if (signal.aborted) return
      const url = new URL(location.href)
      url.hash = 'workspace?tab=teams&invite=' + encodeURIComponent(link.invite)
      output.replaceChildren()
      const box = field(output, 'Private invitation for ' + data.email, 'url', {
        value: url.href, readOnly: true, required: false,
      })
      output.append(button('Copy invite link', async () => {
        try {
          await navigator.clipboard.writeText(box.value)
          notice.textContent = 'Invitation copied.'
        } catch {
          box.focus()
          box.select()
          notice.textContent = 'Copy the selected link and share it privately.'
        }
      }))
      output.scrollIntoView({ block: 'nearest' })
      const updated = await api('/teams/members')
      showPending(updated.invitations)
    }
    const send = form(inviteCard, data => generate({ ...data, role: role.value }))
    field(send, 'Email to invite', 'email', { type: 'email', maxLength: 254, placeholder: 'name@example.org' })
    const role = select(send, 'Role', allRoles.filter(([id]) => id === 'member' || owner && id === 'admin'), 'member')
    send.append(button('Create invite link', null, true))
    inviteCard.append(output)
    const pending = control('div')
    inviteCard.append(pending)
    function showPending(rows) {
      pending.replaceChildren()
      if (rows.length) pending.append(control('h4', 'Pending invitations'))
      for (const item of rows) {
        const line = control('div', '', 'teamRow')
        const expires = new Date(item.expires).toLocaleDateString()
        line.append(control('span', item.email + ' · ' + roles[item.role] + ' · Expires ' + expires))
        if (owner || item.role === 'member') {
          line.append(button('Replace link', action(() => {
            if (confirm('The old link will stop working. Replace it?'))
              return generate({ email: item.email, role: item.role })
          })), button('Cancel invite', action(async () => {
            await post('cancel', { id: item.id })
            refresh()
          })))
        }
        pending.append(line)
      }
    }
    showPending(invitations)
  }
  const directory = card(panel, 'Members · ' + members.length,
    'Admins can invite and remove members. Only the owner can change roles or transfer ownership.')
  if (admin) directory.append(control('p', 'Before removing someone, open shared projects and transfer their work to another member.'))
  directory.append(button('Open shared projects', () => go('workspace?tab=projects')))
  for (const person of members) {
    const line = control('div', '', 'teamRow')
    const name = control('span')
    name.append(control('strong', person.name + (me.userId === person.userId ? ' (you)' : '')),
      control('small', person.email + (person.sso ? ' · Company sign-in' : '')))
    line.append(name)
    const update = async (role, confirm = false) => {
      await post('member', { userId: person.userId, role, confirm })
      refresh()
    }
    if (owner && person.role !== 'owner') {
      const input = select(line, 'Role for ' + person.name, allRoles.slice(1), person.role)
      input.onchange = action(async () => {
        try { await update(input.value) }
        catch (error) { input.value = person.role; throw error }
      })
      if (!person.sso)
        line.append(button('Make owner', action(() => {
          if (confirm('Transfer ownership to ' + person.email + '? You will become an admin.'))
            return update('owner', true)
        })))
    } else line.append(control('b', roles[person.role]))
    if (owner && person.role !== 'owner' || admin && person.role === 'member')
      line.append(button('Remove', action(() => {
        if (confirm('Immediately revoke workspace access for ' + person.email + '?')) return update('remove')
      })))
    directory.append(line)
  }
}
