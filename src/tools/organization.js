import './organization.css'

export async function organization({ root, api, signal, me, refresh }) {
  const owner = me.role === 'owner'
  const manage = owner || me.role === 'admin'
  let revision = 0
  async function render(message = '') {
    const tick = ++revision
    const data = await api('/organization')
    if (tick !== revision || signal.aborted) return
    root.innerHTML = `<section class="orgPanel">
      <h2>Organization</h2>
      <p>Manage company sign-in and choose which tools the team can run in this workspace.</p>
      <p role="status"></p>
      <section data-usage><h3>Activity this month</h3><p></p><a href="#workspace?tab=billing">Review spending</a></section>
      <section data-tools><h3>Model access</h3>
        <p>Changes apply to new workspace requests. The private runner on each computer is separate.</p><div></div>
      </section>
      <section data-identity>
        <h3>Company sign-in</h3>
        <p data-status></p>
        <form data-claim><label>Company domain<input type="text" autocomplete="off" name="domain" placeholder="studio.example" required></label><button class="primary">Get verification record</button></form>
        <div data-verify>
          <p>Add this TXT record at your domain provider. Leave it in place while you use company sign-in.</p>
          <label>Record name<input readonly name="record"></label>
          <label>Value<input readonly name="value"></label>
          <button class="primary" data-check>Verify domain</button>
        </div>
        <p data-https>Ask the host to connect the workspace to an HTTPS address before setting up company sign-in.</p>
        <div data-config>
          <p>Configure your provider to send each person’s work email. Only provisioned accounts on this domain can sign in.</p>
          <details data-saml><summary>Advanced · Set up SAML sign-in</summary>
            <p>Set the NameID format to email, use POST for responses and sign both the response and assertion.</p>
            <label>Application entity ID<input readonly name="issuer"></label>
            <label>Assertion consumer URL<input readonly name="callback"></label>
            <a data-metadata target="_blank" rel="noopener">View service metadata</a>
            <form data-provider>
              <label>Identity provider entity ID<input name="idpIssuer" required maxlength="1024"></label>
              <label>HTTPS sign-in URL<input name="entryPoint" type="url" required></label>
              <label>Public signing certificate (PEM)<textarea name="idpCert" required rows="5" maxlength="20000" spellcheck="false"></textarea></label>
              <p>Saving a provider signs out existing company sessions. Password accounts are unaffected.</p>
              <button class="primary">Save sign-in settings</button>
            </form>
            <button data-disable>Disable company sign-in</button>
          </details>
          <details data-provision><summary>Advanced · Provision accounts with SCIM</summary>
            <p>Use the Users endpoint and bearer authentication in your directory. Map work email to userName and active status to active. Deactivation immediately removes access.</p>
            <label>Base URL<input readonly name="scim"></label>
            <button data-token></button>
            <button data-revoke>Revoke provisioning token</button>
            <div data-secret hidden>
              <label>Copy this token now. It appears only once.<input readonly name="secret" autocomplete="off"></label>
              <button data-dismiss>Hide and clear token</button>
            </div>
          </details>
        </div>
        <button data-disconnect>Disconnect domain</button>
      </section>
      <section data-archive><h3></h3><p></p><button></button></section>
    </section>`
    const el = selector => root.querySelector(selector)
    const status = el('[role=status]')
    status.textContent = message
    const run = (button, action) => async event => {
      event.preventDefault()
      if (button.disabled) return
      button.disabled = true
      status.textContent = ''
      try { await action() } catch (error) {
        status.textContent = error.message
        status.scrollIntoView({ block: 'nearest' })
      } finally {
        if (button.isConnected) button.disabled = false
      }
    }
    const click = (selector, action) => { el(selector).onclick = run(el(selector), action) }
    const form = (selector, action) => {
      const f = el(selector)
      f.onsubmit = run(f.querySelector('button'), () => action(Object.fromEntries(new FormData(f))))
    }
    el('[data-archive] h3').textContent = data.archived ? 'Archived workspace' : 'Archive workspace'
    el('[data-archive] p').textContent = data.archived
      ? 'Runs and edits are paused. The owner can restore access here.'
      : 'Keep projects, members and usage history. New work and company sign-in will pause until you restore this workspace.'
    el('[data-archive] button').textContent = data.archived ? 'Restore workspace' : 'Archive workspace'
    el('[data-archive]').hidden = !data.archived && !owner
    el('[data-archive] button').hidden = !owner
    click('[data-archive] button', async () => {
      if (!data.archived && !confirm('Archive this workspace and pause team access?')) return
      await api('/organization/archive', { archived: !data.archived })
      await refresh()
    })
    for (const selector of ['[data-usage]', '[data-tools]', '[data-identity]']) el(selector).hidden = data.archived
    if (data.archived) return
    const amount = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 6 })
    el('[data-usage] p').textContent = data.usage.requests + ' requests · ' +
      amount.format(data.usage.spentUSD) + ' spent and estimated · ' + amount.format(data.usage.heldUSD) + ' on hold'
    for (const model of data.models) {
      const label = document.createElement('label')
      const toggle = document.createElement('input')
      toggle.type = 'checkbox'
      toggle.disabled = !manage
      toggle.checked = model.enabled
      label.append(toggle, model.name)
      el('[data-tools] div').append(label)
      toggle.onchange = async () => {
        toggle.disabled = true
        try {
          await api('/organization/model', { model: model.id, enabled: toggle.checked })
          status.textContent = model.name + (toggle.checked ? ' enabled.' : ' disabled.')
        } catch (error) {
          toggle.checked = !toggle.checked
          status.textContent = error.message
        } finally { toggle.disabled = false }
      }
    }
    el('[data-status]').textContent = data.verified
      ? [data.domain + ' verified', data.signIn ? 'Sign-in enabled' : 'Sign-in off',
        data.provisioning ? 'Provisioning enabled' : 'Provisioning off'].join(' · ')
      : 'The owner can verify a company domain to set up sign-in and automatic account updates.'
    el('[data-claim]').hidden = !owner || data.verified
    el('[data-verify]').hidden = !owner || data.verified || !data.challenge
    el('[data-config]').hidden = !owner || !data.verified || !data.secure
    el('[data-https]').hidden = !owner || data.secure
    el('[data-disconnect]').hidden = !owner || !data.domain
    if (!owner) return
    el('[name=domain]').value = data.domain || ''
    if (data.challenge) {
      el('[name=record]').value = '_openkrea.' + data.domain
      el('[name=value]').value = data.challenge
      el('[data-claim] button').textContent = 'Replace verification record'
    }
    form('[data-claim]', async fields => {
      await api('/organization/domain', fields)
      await render('Add the TXT record to verify ownership.')
    })
    click('[data-check]', async () => {
      await api('/organization/verify', {})
      await render('Domain verified.')
    })
    click('[data-disconnect]', async () => {
      if (!confirm('Disconnect ' + data.domain + '? Directory users will lose access and sign-in settings will be erased.')) return
      await api('/organization/disconnect', { domain: data.domain })
      await render('Domain disconnected.')
    })
    el('[name=issuer]').value = data.issuer
    el('[name=callback]').value = data.callbackUrl
    el('[name=scim]').value = data.scim
    el('[data-metadata]').href = data.issuer
    el('[data-metadata]').hidden = !data.signIn
    for (const name of ['idpIssuer','idpCert','entryPoint'])
      el('[data-provider]').elements[name].value = data.provider?.[name] || ''
    el('[data-disable]').hidden = !data.signIn
    form('[data-provider]', async fields => {
      await api('/organization/provider', fields)
      await render('Company sign-in enabled. Provision directory accounts before signing in.')
    })
    click('[data-disable]', async () => {
      if (!confirm('Disable company sign-in and end company sessions?')) return
      await api('/organization/provider', { enabled: false })
      await render('Company sign-in disabled.')
    })
    el('[data-token]').textContent = data.provisioning ? 'Replace provisioning token' : 'Create provisioning token'
    el('[data-revoke]').hidden = !data.provisioning
    click('[data-token]', async () => {
      if (data.provisioning && !confirm('Invalidate the previous token and issue a replacement?')) return
      const { token } = await api('/organization/token', { enabled: true })
      if (signal.aborted || !root.isConnected) return
      data.provisioning = true
      el('[data-status]').textContent = el('[data-status]').textContent.replace('Provisioning off', 'Provisioning enabled')
      el('[data-token]').textContent = 'Replace provisioning token'
      el('[data-revoke]').hidden = false
      el('[data-secret]').hidden = false
      el('[name=secret]').value = token
      el('[name=secret]').select()
    })
    click('[data-dismiss]', async () => {
      el('[name=secret]').value = ''
      el('[data-secret]').hidden = true
      await render('Token hidden. Use your directory to provision accounts.')
    })
    click('[data-revoke]', async () => {
      if (!confirm('Stop new directory updates? Existing member access stays unchanged.')) return
      await api('/organization/token', { enabled: false })
      await render('Provisioning disabled.')
    })
  }
  await render()
}
