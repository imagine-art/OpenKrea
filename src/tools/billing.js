import './billing.css'

const usd = value => value.toLocaleString('en-US', {
  currency: 'USD', style: 'currency', minimumFractionDigits: 2, maximumFractionDigits: 6,
})
const fileURL = file => new Promise((resolve, reject) => {
  const reader = new FileReader()
  reader.onerror = () => reject(Error('Choose a readable invoice.'))
  reader.onload = () => resolve(reader.result)
  reader.readAsDataURL(file)
})

export async function billing({ root, api, signal, me }) {
  let period = ''
  let revision = 0
  async function draw(message = '') {
    const request = ++revision
    const data = await api('/billing' + (period ? '?period=' + period : ''))
    if (signal.aborted || request !== revision) return
    period = data.period
    const owner = me.role === 'owner'
    const names = new Map(data.models.map(m => [m.id, m.name]))
    root.innerHTML = `<section class="workspaceCosts">
      <h2>Workspace spending</h2>
      <p>Check the cost of shared runs and keep paid API requests within a monthly budget.</p>
      <div class="costTiles"></div>
      <p>Limits reset on the first day of each month at midnight UTC. Estimates include completed requests awaiting the final charge. Holds cover requests still pending or awaiting review. Private runner activity is separate.</p>
      <p role="status"></p>
      <div class="costGrid">
        <form data-estimate>
          <h3>Estimate a request</h3>
          <label>Tool<select name="model"></select></label>
          <label>Requests<input type="number" name="units" min="1" max="100" step="1" value="1" required></label>
          <small></small>
          <button class="primary">Check cost</button>
          <output></output>
        </form>
        <form data-limit>
          <h3>Monthly spending limit</h3>
          <p>Zero blocks paid runs. This sets the amount the workspace can reserve in USD. Your provider bills your account directly.</p>
          <label>Limit in USD<input type="number" name="limit" min="0" max="1000000" step="0.000001" required></label>
          <button>Update limit</button>
        </form>
      </div>
      <form data-credits>
        <h3>fal account balance</h3>
        <p>These credits cover the provider account across all of its apps. The monthly workspace limit is separate.</p>
        <button>Check provider balance</button><output></output>
      </form>
      <details><summary>Advanced · Enable models</summary><p>Ask the server host to set <code>FAL_KEY</code> and <code class="grant"></code> in the workspace server environment. To check available credits, also set <code>OPENKREA_FAL_BILLING_KEY</code> to a separate read-only billing key for that account. For local generation and chat, set <code class="grantLocal"></code>. Restart the workspace. The key stays on that server. Check the monthly limit before running a paid request.</p></details>
      <label>Usage month in UTC<input type="month" name="month"></label>
      <div class="costTable"></div>
      <details><summary>Request history · latest 250</summary><div class="costHistory"></div></details>
      <section data-invoices>
        <h3>Provider invoices</h3>
        <p>Keep the original provider invoices here. They are visible to owners and administrators.</p>
        <div class="costDocs"></div>
        <form data-add>
          <label>Invoice number<input name="ref" required pattern="[a-zA-Z0-9_.\\-]{1,80}" maxlength="80"></label>
          <label>Invoice total in USD<input type="number" name="total" min="0" max="1000000" step="0.000001" required></label>
          <label>Original PDF up to 3 MB<input name="pdf" type="file" required accept="application/pdf"></label>
          <button>Save invoice for selected month</button>
        </form>
      </section>
    </section>`
    const el = selector => root.querySelector(selector)
    const status = el('[role=status]')
    status.textContent = message
    el('.grantLocal').textContent = 'OPENKREA_LOCAL_WORKSPACE=' + me.workspace
    el('.grant').textContent = 'OPENKREA_FAL_WORKSPACE=' + me.workspace
    const current = data.period === data.current
    el('[name=month]').value = period
    el('[name=month]').onchange = async event => {
      if (!/^\d{4}-\d{2}$/.test(event.target.value)) return
      period = event.target.value
      try { await draw() } catch (error) {
        period = data.period
        event.target.value = period
        status.textContent = error.message
      }
    }
    for (const [title, value] of [
      ['Requests', data.requests], ['Spent and estimated', usd(data.spentUSD)],
      ['On hold', usd(data.heldUSD)], ...(current ? [['Budget remaining', usd(data.remainingUSD)]] : []),
    ]) {
      const tile = document.createElement('div')
      const amount = document.createElement('strong')
      amount.textContent = value
      tile.append(title, amount)
      el('.costTiles').append(tile)
    }
    function submit(form, action) {
      form.onsubmit = async event => {
        event.preventDefault()
        const button = form.querySelector('button')
        button.disabled = true
        status.textContent = ''
        try { await action(form.elements) } catch (error) {
          status.textContent = error.message
          status.scrollIntoView({ block: 'nearest' })
        } finally {
          if (button.isConnected) button.disabled = false
        }
      }
    }
    el('[data-credits]').hidden = !data.canReadCredits
    submit(el('[data-credits]'), async () => {
      const output = el('[data-credits] output')
      output.textContent = ''
      const { username, currency, available } = await api('/billing/credits', {})
      output.textContent = username + ' · ' + available.toLocaleString('en-US', {
        style: 'currency', currency, maximumFractionDigits: 6,
      }) + ' available'
    })
    el('[data-limit]').hidden = !owner || !current
    el('[name=limit]').value = data.limitUSD
    submit(el('[data-limit]'), async fields => {
      await api('/billing/limit', { limitUSD: fields.limit.valueAsNumber })
      await draw('Monthly limit updated.')
    })
    const estimator = el('[data-estimate]')
    const select = estimator.elements.model
    for (const model of data.models)
      select.add(new Option(model.name + (model.blocked ? ' · Disabled' : ''), model.id))
    select.value = 'local:grayscale'
    const hint = () => {
      const model = data.models.find(row => row.id === select.value)
      const unavailable = (model.paid && !data.hasFal) || (model.inference && !data.hasLocal)
      estimator.querySelector('small').textContent = model.blocked
        ? 'An administrator disabled this tool in Organization.'
        : unavailable ? 'Ask the host to enable this model in Advanced.'
          : model.paid ? 'Each request makes one 1024 × 1024 image. Checking the price sends only the size and an example prompt to fal.'
            : 'This tool runs locally without a provider fee.'
      estimator.querySelector('button').disabled = unavailable || model.blocked
      estimator.querySelector('output').textContent = ''
    }
    estimator.oninput = hint
    hint()
    submit(estimator, async fields => {
      const model = select.value
      const units = fields.units.valueAsNumber
      const quote = await api('/billing/estimate', { model, units })
      if (select.value !== model || fields.units.valueAsNumber !== units) return
      estimator.querySelector('output').textContent = usd(quote.totalUSD) + ' estimated total' +
        (quote.totalUSD > 0 && quote.totalUSD > quote.remainingUSD ? ' · Over the current budget' : '')
    })
    function row(parent, values) {
      const item = document.createElement('div')
      item.className = 'costRow'
      for (const value of values) {
        const cell = document.createElement('span')
        cell.textContent = value
        item.append(cell)
      }
      parent.append(item)
      return item
    }
    if (!data.totals.length) el('.costTable').textContent = 'No workspace runs in this month.'
    for (const entry of data.totals)
      row(el('.costTable'), [names.get(entry.model), entry.requests + ' requests', usd(entry.totalUSD)])
    for (const receipt of data.receipts) {
      const item = row(el('.costHistory'), [
        names.get(receipt.model), new Date(receipt.started).toLocaleString(), receipt.outcome,
        ['failed', 'cancelled'].includes(receipt.outcome) ? 'No charge'
          : receipt.actualUSD != null ? usd(receipt.actualUSD) + ' confirmed'
            : receipt.estimateUSD ? usd(receipt.estimateUSD) + ' estimated' : 'Local',
      ])
      if (owner && receipt.actualUSD == null && receipt.estimateUSD > 0 &&
          ['completed', 'uncertain'].includes(receipt.outcome)) {
        const form = document.createElement('form')
        form.innerHTML = '<label>Confirmed USD<input type="number" name="amount" step="0.000001" min="0" max="1000000" required></label><button>Record final charge</button>'
        item.append(form)
        submit(form, async fields => {
          await api('/billing/reconcile', { id: receipt.id, actualUSD: fields.amount.valueAsNumber })
          await draw('Final charge recorded.')
        })
      }
    }
    el('[data-invoices]').hidden = me.role === 'member'
    el('[data-add]').hidden = !owner
    for (const invoice of data.invoices) {
      const link = document.createElement('a')
      link.href = '/api/billing/invoices/' + encodeURIComponent(invoice.reference)
      link.textContent = 'Download invoice ' + invoice.reference + ' · ' + usd(invoice.amountUSD)
      el('.costDocs').append(link)
    }
    if (!data.invoices.length) el('.costDocs').textContent = 'No invoices saved this month.'
    submit(el('[data-add]'), async fields => {
      const file = fields.pdf.files[0]
      if (file.size > 3000000 || file.type !== 'application/pdf') throw Error('Choose a PDF under 3 MB.')
      const pdf = await fileURL(file)
      await api('/billing/invoices', {
        reference: fields.ref.value.trim(), period: data.period,
        amountUSD: fields.total.valueAsNumber, pdf,
      })
      await draw('Invoice saved.')
    })
  }
  await draw()
}
