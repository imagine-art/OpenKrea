import snapshot from '../../rates/rates.json'
import { fetchCatalog, quote, usd } from '../../rates/imagineart-rates.mjs'
import { imagineFields } from './imagineart-fields.js'
import { imagineJobs } from './imagineart-jobs.js'
import './imagineart.css'

const tasks = {
  image: ['Create an image', 'Describe the picture you want to create.', 'A sunflower in a cobalt vase on a linen tablecloth, soft morning light.'],
  edit: ['Edit an image', 'Choose a photo and describe what should change.', 'Replace the sky with a warm sunset and keep the original shadows.'],
  video: ['Create a video', 'Start from text, a frame, references or a saved draft.', 'Track a little sailboat from above as it glides between rocky islands.'],
  avatar: ['Talking avatar', 'Pair a portrait with a recording of someone speaking.', 'A gentle smile and a small nod toward the camera.'],
  upscale: ['Enhance an image', 'Choose a picture and increase its resolution, for example to twice its original size.'],
  'video-upscale': ['Upscale a video', 'Increase the resolution of a clip, such as footage from your phone.'],
}

const retired = model => model?.deprecated_at && Date.parse(model.deprecated_at) <= Date.now()

function taskFor(model) {
  const names = new Set(model.inputs.map(field => field.name))
  if (model.type === 'image') {
    if (names.has('scale')) return 'upscale'
    if (names.has('image_urls') || names.has('image_url')) return 'edit'
  }
  if (names.has('image_url') && names.has('audio_url')) return 'avatar'
  if (names.has('video_url') && !names.has('prompt')) return 'video-upscale'
  return model.type
}

function priceLabel(catalog, model, { values, seconds }) {
  const factors = catalog.costs[model.type + '/generate']?.[model.id]?.factors
  const parts = [values.resolution, values.scale && values.scale + '×']
  if (values.generate_audio != null) parts.push(values.generate_audio ? 'with sound' : 'no sound')
  const measured = model.inputs.find(field => field.required && field.measure)
  if (measured && !seconds[measured.name]) {
    const per = quote(catalog, model, values, { [measured.name]: 1 })
    return { per: [usd(per.usd) + ' per second', ...parts].filter(Boolean).join(' · ') }
  }
  const total = quote(catalog, model, values, seconds)
  if (model.type === 'video') {
    const duration = measured ? seconds[measured.name] : values.duration ?? factors?.duration?.default
    if (duration) parts.unshift(Number(Number(duration).toFixed(3)) + 's')
    if (factors?.reference_video_urls && seconds.reference_video_urls)
      parts.push('plus ' + Number(seconds.reference_video_urls.toFixed(3)) + 's of references')
  } else parts.unshift(taskFor(model) === 'edit' ? 'one edit' : 'one image')
  return { total: [usd(total.usd) + ' estimated', ...parts].filter(Boolean).join(' · '), quote: total }
}

function review(dialog, model, estimate, request, submit) {
  const { values, files, elements } = request
  const rights = dialog.querySelector('input')
  const form = dialog.querySelector('form')
  rights.parentElement.hidden = !files.length && !elements.length
  rights.required = !rights.parentElement.hidden
  rights.checked = false
  dialog.querySelector('strong').textContent = (model.name || model.id) + ' · ' + estimate
  dialog.querySelector('pre').textContent = [
    values.prompt,
    Object.entries(values).filter(([key]) => key !== 'prompt')
      .map(([key, value]) => key.replaceAll('_', ' ') + ' ' + value).join(' · '),
    ...files.map(file => file.title),
    ...elements.map(item => item.name + ' · @' + item.handle + (item.hasVoice && model.type === 'video' ? ' · includes voice' : '')),
  ].filter(Boolean).join('\n')
  dialog.querySelector('[data-uploads]').hidden = !files.length
  form.onsubmit = event => {
    event.preventDefault()
    if (dialog.open) {
      dialog.close()
      void submit(rights.checked)
    }
  }
  dialog.showModal()
}

export function imagineart(ctx) {
  const { screen, signal, runner, routeData = {}, state } = ctx
  const params = ctx.params || new URLSearchParams(location.hash.split('?')[1])
  const source = routeData.source || routeData.image || ctx.src
  const initial = routeData.model || params.get('model')
  const kind = routeData.kind || params.get('kind') || (source ? 'edit' : 'image')
  const draft = {
    settings: Object.create(null), files: Object.create(null),
    sources: { image: source, endImage: routeData.endImage, audio: routeData.audio, video: routeData.video || ctx.sourceVideo },
    prompt: routeData.prompt ?? state.prompt ?? '',
    defaults: { duration: routeData.seconds, aspect_ratio: routeData.ratio, scale: routeData.scale },
  }
  if (routeData.draftId && initial) {
    draft.settings[initial] = { draft_id: routeData.draftId }
    draft.length = routeData.seconds
  }
  screen.innerHTML = `<section class="iaDesk">
    <div class="row iaTop"><h1>ImagineArt</h1><span>Official</span><span class="space"></span>
      <a href="#rates" target="_blank" rel="noopener noreferrer">Models and rates ↗</a><a href="#files">Files</a></div>
    <p>Make images and videos with your own ImagineArt account, then save them to Files on this device.</p>
    <div class="row iaAccount">
      <span role="status"></span><button type="button" data-pair>Set up ImagineArt</button>
      <a href="https://platform.imagine.art/" target="_blank" rel="noopener noreferrer">Get your API key ↗</a>
      <button type="button" data-refresh>Refresh models</button>
    </div>
    <div class="iaColumns">
      <div>
        <form class="studioPanel" autocomplete="off">
          <label>Task<select name="task"></select></label>
          <p data-hint></p>
          <label>Model<select name="model"></select></label>
          <div class="row" data-replacement hidden><span></span><button type="button"></button></div>
          <div class="iaFields"></div>
          <small data-files>Use local files up to 11 MiB in total or enter public links. Files you upload receive public links at ImagineArt.</small>
          <div class="iaQuote"><output></output><small></small><a href="#rates" target="_blank" rel="noopener noreferrer">Compare rates ↗</a></div>
          <button class="primary" type="submit" disabled>Review paid request</button>
          <a class="iaDownload" target="_blank" rel="noopener noreferrer" hidden>Open the app to use your key</a>
        </form>
        <div class="row iaSending"><span role="status"></span><button type="button" hidden>Stop sending</button></div>
      </div>
      <div>
        <div class="row iaHistory"><h2>Recent requests</h2>
          <a href="https://platform.imagine.art/requests" target="_blank" rel="noopener noreferrer">ImagineArt history ↗</a>
        </div>
        <div class="iaJobs"></div>
      </div>
    </div>
    <dialog aria-labelledby="iaConfirm">
      <form>
        <h2 id="iaConfirm">Review paid request</h2>
        <strong></strong><pre dir="auto"></pre>
        <p>ImagineArt will receive these settings and charge your account. Final usage may vary.
          Failed generations are refunded. Stopping a download or status check cannot cancel an accepted generation.</p>
        <p data-uploads>ImagineArt will receive your selected media and create public links for uploaded files.</p>
        <label><input type="checkbox">I have permission to upload and use these files, faces and voices.</label>
        <div class="row"><button type="button" autofocus>Cancel</button>
          <button type="submit" class="primary">Send paid request</button></div>
      </form>
    </dialog>
  </section>`
  const view = screen.querySelector('.iaDesk')
  const find = selector => view.querySelector(selector)
  const remember = imagineJobs(ctx, find('.iaJobs'))
  const account = find('.iaAccount span')
  const message = find('.iaSending span')
  const stop = find('.iaSending button')
  const pair = find('[data-pair]')
  const refresh = find('[data-refresh]')
  const form = find('form')
  const submit = form.querySelector('[type=submit]')
  const download = find('.iaDownload')
  download.href = ctx.$('getLocal').href
  const replacement = find('[data-replacement]')
  const dialog = find('dialog')
  const fields = find('.iaFields')
  const task = form.elements.task
  const select = form.elements.model
  const output = find('output')
  const unit = find('.iaQuote small')
  const compare = find('.iaQuote a')
  const publicSite = !runner.launched() && !runner.connected() &&
    !['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname)
  const connected = () => !publicSite && runner.hostedReady('imagineart')
  let catalog = snapshot
  let model, price, read, settings, checking, sending
  let accountCatalog = false
  const live = () => accountCatalog && !checking && connected() && !retired(model)
  pair.hidden = submit.hidden = publicSite
  download.hidden = !publicSite
  for (const [value, [name]] of Object.entries(tasks)) task.add(new Option(name, value))
  task.value = kind === 'enhance' ? 'upscale' : Object.hasOwn(tasks, kind) ? kind : 'image'

  function estimate() {
    let result
    try {
      if (read) result = priceLabel(catalog, model, read())
      output.textContent = result?.total || result?.per || (retired(model)
        ? 'This model has retired. Choose another model.' : 'Price unavailable. Refresh models or choose another model.')
    } catch (error) {
      output.textContent = error.message
    }
    unit.textContent = catalog !== snapshot ? 'Live ImagineArt API price in USD' : 'Saved API prices in USD · ' + snapshot.date
    submit.disabled = connected() && (!result?.total || !live())
    submit.type = connected() ? 'submit' : 'button'
    submit.textContent = connected() ? 'Review paid request' : 'Set up my key'
  }

  function draw() {
    if (dialog.open) dialog.close()
    settings?.abort()
    settings = new AbortController()
    read = undefined
    fields.replaceChildren()
    model = catalog.models.find(item => item.id === select.value)
    const alternative = catalog.models.find(item => item.id === model?.replaced_by && !retired(item))
    replacement.hidden = !model?.deprecated_at && !model?.replaced_by
    if (!replacement.hidden) {
      const date = model.deprecated_at?.slice(0, 10)
      const notice = !date ? 'A replacement is available.' : retired(model)
        ? 'Retired on ' + date + '.' : 'Scheduled to retire on ' + date + '.'
      replacement.firstElementChild.textContent = notice + (!alternative && model.replaced_by
        ? ' Ask your account administrator about ' + model.replaced_by + '.' : '')
      const switchModel = replacement.lastElementChild
      switchModel.hidden = !alternative
      if (alternative) {
        switchModel.textContent = 'Use ' + (alternative.name || alternative.id)
        switchModel.onclick = () => choices(alternative.id)
      }
    }
    find('[data-hint]').textContent = tasks[task.value][1]
    find('[data-files]').hidden = !model?.inputs.some(field => field.kind.startsWith('url'))
    message.textContent = ''
    compare.href = model ? '#rates?q=' + encodeURIComponent(model.id) : '#rates'
    if (model && !retired(model)) {
      price = { usdPerCredit: catalog.usdPerCredit, cost: catalog.costs[model.type + '/generate']?.[model.id] }
      try {
        read = imagineFields({ ...ctx, signal: settings.signal, accountCatalog }, fields, model, price.cost, draft,
          tasks[task.value][2], estimate)
      } catch (error) {
        message.textContent = error.message
      }
    }
    estimate()
  }

  function choices(wanted) {
    const selected = catalog.models.find(item => item.id === wanted)
    if (selected) task.value = taskFor(selected)
    const options = catalog.models.filter(item => taskFor(item) === task.value)
      .sort((a, b) => Number(!!retired(a)) - Number(!!retired(b)))
    select.replaceChildren(...options.map(item => new Option((item.name || item.id) +
      (retired(item) ? ' (retired)' : ''), item.id)))
    if (selected) select.value = selected.id
    else if (!options.length || wanted)
      select.prepend(new Option(options.length ? 'Choose an available model' : 'No models for this task', '', true, true))
    else if (task.value === 'video' && (draft.sources.image || draft.files.image_url?.length)) {
      const field = draft.sources.endImage || draft.files.end_image_url?.length ? 'end_image_url' : 'image_url'
      const frames = options.find(item => !retired(item) && item.inputs.some(input => input.name === field))
      if (frames) select.value = frames.id
    }
    draw()
    if (wanted && !selected) message.textContent = 'This model is unavailable. Choose another model or refresh the list.'
  }

  async function refreshModels() {
    if (sending || signal.aborted) return
    checking?.abort()
    const refreshRequest = checking = new AbortController()
    const stop = AbortSignal.any([signal, refreshRequest.signal])
    if (dialog.open) dialog.close()
    const paired = connected()
    pair.textContent = paired ? 'Key settings' : 'Set up ImagineArt'
    refresh.disabled = true
    accountCatalog = false
    account.textContent = 'Checking available models and prices…'
    estimate()
    try {
      const result = paired
        ? await runner.media({ provider: 'imagineart', action: 'catalog' }, stop)
        : await fetchCatalog((url, options) => fetch(url, {
          ...options, signal: AbortSignal.any([stop, options.signal]),
        }))
      if (stop.aborted) return
      if (!result.models?.length || !result.costs || !result.usdPerCredit)
        throw Error('Update your local app and refresh the model list.')
      catalog = result
      accountCatalog = paired
      account.textContent = paired ? 'Your account is connected. Only confirmed requests send text or files.'
        : 'Explore models and prices here. Use your own key in the local app to generate.'
    } catch (error) {
      if (stop.aborted) return
      catalog = snapshot
      account.textContent = 'Showing saved prices from ' + snapshot.date + '. ' +
        (paired ? error.message : 'Check your connection and refresh for live prices.')
    } finally {
      if (!stop.aborted) {
        checking = null
        refresh.disabled = false
        choices(select.value || initial)
      }
    }
  }

  async function send(request, estimate, rights) {
    if (sending || signal.aborted || !live()) return
    const controller = sending = new AbortController()
    form.inert = pair.disabled = refresh.disabled = true
    form.setAttribute('aria-busy', 'true')
    stop.hidden = false
    stop.onclick = () => controller.abort()
    message.textContent = 'Preparing request…'
    let started = false
    try {
      const input = await request.encode(controller.signal)
      signal.throwIfAborted()
      controller.signal.throwIfAborted()
      started = true
      message.textContent = 'Sending to ImagineArt. Stopping now may still incur a charge.'
      // Keep an accepted receipt even if the user switches tools while the server responds.
      const { requestId } = await runner.media({
        provider: 'imagineart', action: 'submit', model: model.id, input, price, confirmed: true, rights,
        measures: request.seconds, quote: estimate.quote,
        ...(request.elements.length && { elements: request.elements.map(item => item.id) }),
      }, controller.signal)
      if (typeof requestId !== 'string' || !/^[\w-]{1,128}$/.test(requestId))
        throw Error('No request ID came back.')
      const finish = catalog.models.find(item => !retired(item) && item.inputs.some(field =>
        field.kind === 'draft' && field.from?.models?.includes(model.id) &&
        Object.entries(field.from.input || {}).every(([key, value]) => input[key] === value)))
      await remember({
        id: crypto.randomUUID(), requestId, estimate: estimate.total, model: model.id, title: model.name || model.id,
        type: model.type, startedAt: Date.now(), prompt: input.prompt, finishModel: finish?.id,
        duration: input.duration, status: 'Submitted',
      })
      message.textContent = 'Submitted. Follow progress in Recent requests.'
      if (!signal.aborted) find('.iaJobs').firstElementChild?.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      message.textContent = (controller.signal.aborted ? 'Sending stopped.' : error.message || 'Could not prepare these files.') +
        (started ? ' Check ImagineArt history before sending again.' : '')
      if (signal.aborted && started) ctx.toast(message.textContent)
    } finally {
      sending = null
      form.removeAttribute('aria-busy')
      stop.hidden = true
      form.inert = pair.disabled = refresh.disabled = false
      estimate()
    }
  }

  form.onsubmit = event => {
    event.preventDefault()
    if (!live() || !read || sending || dialog.open) return
    try {
      const request = read(true)
      const result = priceLabel(catalog, model, request)
      if (!result?.total) throw Error('Check the duration and price before continuing.')
      review(dialog, model, result.total, request, rights => send(request, result, rights))
    } catch (error) {
      message.textContent = error.message
    }
  }
  form.oninput = estimate
  task.onchange = () => choices()
  select.onchange = draw
  pair.onclick = () => runner.pair('imagineart')
  submit.onclick = () => { if (!connected()) pair.click() }
  refresh.onclick = refreshModels
  dialog.querySelector('[type=button]').onclick = () => dialog.close()
  signal.addEventListener('abort', () => {
    state.prompt = draft.prompt
    settings?.abort()
    dialog.close()
  }, { once: true })
  function syncAccount() {
    if (connected()) return void refreshModels()
    checking?.abort()
    checking = null
    accountCatalog = false
    catalog = snapshot
    refresh.disabled = false
    pair.textContent = 'Set up ImagineArt'
    account.textContent = 'Saved prices from ' + snapshot.date + '. Refresh models for live prices or connect your key to generate.'
    choices(select.value || initial)
  }
  ctx.$('settings').addEventListener('close', syncAccount, { signal })
  window.addEventListener('enginechange', syncAccount, { signal })
  syncAccount()
}
