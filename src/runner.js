import { imageCharge, recordTime } from './tools/model-catalog.js'
import { automaticModel, launcherSession, localEdge, localName } from './tools/model-choice.js'
import { modelGuide } from './tools/model-guide.js'
import { hostedImages, reviewHosted, rateLabel } from './tools/hosted-images.js'
import { dimensions } from './tools/references.js'
import { liveQueue, liveSize } from './tools/live-redraw.js'
import { liveFrame } from './tools/live-frame.js'
const names = {
  browser: 'Browser filters',
  comfyui: 'ComfyUI',
  stream: 'StreamDiffusion · Local',
  fal: 'fal',
  replicate: 'Replicate',
  imagineart: 'ImagineArt',
}
const keys = { fal: 'FAL_KEY', replicate: 'REPLICATE_API_TOKEN', imagineart: 'IMAGINEART_API_KEY' }

export function setupEngine({ $, flatten, toast, decode, showResult, changeEngine }) {
  const boot = launcherSession(location, window.__OPEN_STUDIO__)
  Reflect.deleteProperty(window, '__OPEN_STUDIO__')
  const defaultOrigin = 'http://127.0.0.1:8789'
  let origin = boot?.origin || defaultOrigin
  let token = boot?.token || '',
    status = null,
    timer,
    active = 'browser',
    model = '',
    pending = false,
    startingInstall = false,
    installation,
    installedId,
    requestedCheckpoint
  let applied = false,
    pixel = false
  // Only a launcher's own authenticated session may request a desktop start.
  // Merely opening a studio or switching models never sends the start command.
  let startingService = false,
    openingUntil = 0
  function desktopState() {
    if (!status || status.comfy) return null
    if (!boot || boot.token !== token) return 'manual'
    if (startingService || openingUntil > Date.now()) return 'opening'
    if (status.desktop === 'opening') return 'timeout'
    return status.desktop || 'manual'
  }
  const guide = modelGuide({
    $,
    sync,
    apply,
    display,
    getStatus: () => status,
    // Only the active packaged session can suggest its private provider.
    getPreferred: () => {
      const name = status?.preferredProvider
      if (
        boot &&
        boot.token === token &&
        Object.hasOwn(hostedImages, name) &&
        status?.providers?.includes(name)
      )
        return name
    },
    desktopState,
    getInstall: () => installation,
    select: (provider, checkpoint) => {
      requestedCheckpoint = checkpoint
      $('provider').value = provider === 'pixel' ? 'browser' : provider
    },
  })
  let sourceVersion = 0
  let liveRequest, streamSession
  const localRedraw = () => active === 'comfyui' || active === 'stream'
  function stopRedraw() {
    if (!liveRequest) return
    $('auto').checked = false
    liveRequest.abort()
    redraw()
  }
  $('stopRedraw').onclick = stopRedraw
  const queue = liveQueue(
    $,
    () => localRedraw() && !$('live').hidden && $('auto').checked && !!$('prompt').value.trim(),
    () => generate(),
  )
  function redraw() {
    $('livePower').textContent = $('strength').value + '%'
    $('liveWait').textContent = $('liveDelay').value + ' ms'
    $('liveDelayWrap').hidden = !localRedraw() || !$('auto').checked
    queue.requestFrame()
  }
  for (const id of ['prompt', 'seed', 'strength', 'auto', 'liveAspect', 'liveSize', 'liveDelay'])
    $(id).addEventListener('input', redraw)
  const chosen = () => $('provider').value
  const setMessage = (text) => ($('connection').textContent = text)
  async function request(path, data, signal, keepalive = false) {
    const installingStream = path === 'stream' && data?.action === 'install'
    const timeout = AbortSignal.timeout(installingStream ? 4 * 3600000 : data ? 600000 : 10000)
    const res = await fetch(origin + '/' + path, {
      method: data ? 'POST' : 'GET',
      headers: {
        Authorization: 'Bearer ' + token,
        ...(data ? { 'Content-Type': 'application/json' } : {}),
      },
      body: data ? JSON.stringify(data) : undefined,
      credentials: 'omit',
      keepalive,
      redirect: 'error',
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    })
    if (res.ok && path === 'media' && data?.provider === 'imagineart' && data.binary === true &&
      data.action === 'result' && !res.headers.get('content-type')?.includes('application/json'))
      return res.blob()
    const json = await res.json()
    if (res.ok && path === 'media' && data?.provider === 'imagineart' &&
      data.action === 'status' && json.status === 'FAILED') return json
    if (!res.ok || (json.error && path !== 'status'))
      throw Error(json.error || 'Runner request failed')
    return json
  }
  function display() {
    details()
    guide.render()
  }
  function details() {
    const provider = chosen(),
      local = provider === 'comfyui',
      browser = provider === 'browser'
    $('engineInfo').textContent = browser
      ? 'Color and print effects update as you draw. No GPU or account required.'
      : local
        ? 'Use a local checkpoint to redraw your canvas. Run ComfyUI and set COMFYUI_DIR for downloads.'
        : 'Set ' +
          keys[provider] +
          ' before starting the local app. Review the text, files and settings you send to ' +
          names[provider] +
          '. Usage costs may apply.'
    $('runner').hidden = browser
    $('localOptions').hidden = !local
    $('hardware').hidden = !status
    $('setupHelp').hidden = !!status
    $('checkpointChoice').hidden = !status?.models?.length
    $('disconnect').hidden = !token
    $('token').hidden = !!status
    $('pair').textContent = status ? 'Refresh' : 'Connect'
    $('apply').disabled = !browser
    if (!status) return
    $('gpu').textContent =
      status.gpu +
      (status.unified
        ? ' · ' + status.memoryGB + ' GB unified memory'
        : ' · ' + status.vramGB + ' GB VRAM · ' + status.memoryGB + ' GB RAM') +
      (status.diskGB != null ? ' · ' + status.diskGB + ' GB disk free' : '')
    if (!local) {
      const ready = status.providers.includes(provider)
      $('apply').disabled = !browser && !ready
      setMessage(
        ready
          ? 'Provider key configured.'
          : 'Restart the runner with ' + keys[provider] + ' set, then reconnect.',
      )
      return
    }
    const rec = status.recommendation
    $('recommended').textContent = rec
      ? 'Recommended · ' + rec.name + ' (' + rec.gb + ' GB)'
      : 'Model recommendation'
    $('reason').textContent = status.reason
    const previous = $('checkpoint').value
    $('checkpoint').replaceChildren(...status.models.map((m) => new Option(m, m)))
    if (status.models.includes(previous)) $('checkpoint').value = previous
    if (
      rec?.installed &&
      status.models.includes(rec.name) &&
      (!previous || installedId === rec.id)
    ) {
      $('checkpoint').value = rec.name
      installedId = null
    }
    if (requestedCheckpoint && status.models.includes(requestedCheckpoint))
      $('checkpoint').value = requestedCheckpoint
    $('apply').disabled = !status.comfy || !$('checkpoint').value || status.installing
    setMessage(
      status.error ||
        (status.installing
          ? 'Installing model' + (Number.isFinite(status.progress) ? ' · ' + Math.round(status.progress) + '%' : '…')
          : !status.comfy
            ? 'ComfyUI is unavailable. Start it and refresh.'
            : !status.models.length
              ? 'No local checkpoints found. Install a compatible model and refresh.'
              : 'ComfyUI connected.'),
    )
  }
  async function sync() {
    clearTimeout(timer)
    const session = token
    try {
      const next = await request('status')
      if (session !== token) return
      const priorOffer = guide.offerDetails().rec
      const changed = !status || JSON.stringify(status.providers) !== JSON.stringify(next.providers)
      status = next
      if (changed) window.dispatchEvent(new Event('enginechange'))
      guide.sessionReady()
      if (status.comfy || ['install', 'manual', 'restart'].includes(status.desktop)) {
        openingUntil = 0
      } else if (status.desktop === 'opening' && !openingUntil && boot?.token === session) {
        openingUntil = Date.now() + 60_000
      }
      if (!status.installing) installation = undefined
      if (JSON.stringify(priorOffer) !== JSON.stringify(guide.offerDetails().rec)) {
        $('consent').checked = false
        $('install').disabled = true
      }
      guide.feedback(
        status.error
          ? 'The download could not finish. Check your connection and free space, then try again.'
          : '',
      )
      display()
      if (status.installing) timer = setTimeout(sync, 1400)
      else if (!startingService && desktopState() === 'opening') timer = setTimeout(sync, 2000)
    } catch (err) {
      if (session !== token) return
      forgetConnections()
      if (active !== 'browser') apply('browser')
      token = ''
      status = null
      window.dispatchEvent(new Event('enginechange'))
      display()
      guide.feedback(
        'Could not connect. Reopen the local app or check your connection in Advanced.',
      )
      setMessage(
        'Check the token and allow local network access, or open the app locally. ' + err.message,
      )
    }
  }
  $('startService').onclick = async () => {
    if (desktopState() !== 'start' || status.installing || startingService) return
    const session = token
    startingService = true
    clearTimeout(timer)
    guide.feedback()
    display()
    try {
      const result = await request('start-comfy', {})
      if (session !== token) return
      if (result.desktop !== 'opening') throw Error('Service did not start.')
      openingUntil = Date.now() + 60_000
      timer = setTimeout(sync, 2000)
    } catch {
      if (session === token) {
        openingUntil = 0
        guide.feedback(
          'Could not open the image service. Open ComfyUI Desktop yourself and check again.',
        )
      }
    } finally {
      startingService = false
      if (session === token) display()
    }
  }
  $('provider').onchange = () => {
    requestedCheckpoint = undefined
    guide.manual(chosen())
    setMessage('')
    display()
  }
  $('pair').onclick = () => {
    if (!token) token = $('token').value.trim()
    $('token').value = ''
    if (!token) return setMessage('Enter the token printed by the runner.')
    setMessage('Connecting…')
    sync()
  }
  $('consent').onchange = () => ($('install').disabled = !$('consent').checked)
  $('install').onclick = () => install(false)
  $('downloadLocal').onclick = () => install(true)
  async function install(permissive) {
    const { rec, free, restricted } = guide.offerDetails()
    if (!rec || status.installing || startingInstall) return
    if (permissive ? !free : !restricted || !$('consent').checked) return
    startingInstall = true
    const session = token
    $('install').disabled = $('downloadLocal').disabled = true
    $('consent').checked = false
    installedId = rec.id
    installation = rec
    guide.feedback('Starting download…')
    try {
      const data = permissive
        ? { id: rec.id }
        : {
            id: rec.id,
            acceptLicense: true,
            ...(status.manualOptions?.includes(rec) ? { manual: true } : {}),
          }
      await request('install', data)
      if (session === token) await sync()
    } catch (err) {
      if (session !== token) return
      installation = undefined
      installedId = undefined
      guide.feedback('The download could not start. Check again and retry when the app is ready.')
      setMessage(err.message)
    } finally {
      startingInstall = false
      $('downloadLocal').disabled = false
    }
  }
  function apply(provider, file) {
    if (active === 'stream' && provider !== 'stream') {
      stopRedraw()
      void request('stream', { action: 'close', client: streamSession.client }, undefined, true).catch(() => {})
      streamSession = null
    }
    applied = true
    pixel = provider === 'pixel'
    // Realtime still uses browser effects. The small text model only runs inside Image.
    if (pixel) provider = 'browser'
    $('auto').checked = false
    active = provider
    model = provider === 'comfyui' ? file || $('checkpoint').value : ''
    const hd = liveSize(model, '1:1', '1024').width === 1024
    $('liveSize').hidden = provider !== 'comfyui'
    $('liveSize').options[1].disabled = !hd
    const remembered = $('liveSize').dataset.preferred
    $('liveSize').value = hd && remembered ? remembered : String(localEdge(model))
    $('filters').hidden = provider !== 'browser'
    $('generation').hidden = provider === 'browser'
    $('advice').hidden = provider !== 'browser'
    $('autoWrap').hidden = $('strengthWrap').hidden = $('seedWrap').hidden = !localRedraw()
    $('sourceNote').textContent =
      localRedraw() ? 'Canvas + prompt · Local' : 'Text only · Paid request'
    $('engine').querySelector('span').textContent = model ? localName(model) : names[provider]
    changeEngine(active)
    window.dispatchEvent(new Event('enginechange'))
  }
  // The launcher and this tab must both match the original private session.
  let connectionTab
  function forgetConnections() {
    if (!boot || token !== boot.token) return
    queueMicrotask(() => window.dispatchEvent(new Event('connections-forgotten')))
    if (!connectionTab) return
    const tab = connectionTab
    connectionTab = undefined
    void request('connections', { tab, action: 'forget' }, undefined, true).catch(() => {})
  }
  window.addEventListener('pagehide', forgetConnections)
  $('disconnect').onclick = () => {
    forgetConnections()
    apply('browser')
    origin = defaultOrigin
    clearTimeout(timer)
    openingUntil = 0
    token = ''
    status = null
    window.dispatchEvent(new Event('enginechange'))
    installation = undefined
    installedId = undefined
    display()
    guide.feedback()
    setMessage('Disconnected.')
  }
  $('apply').onclick = () => {
    apply(chosen())
    $('settings').close()
  }
  function openSettings(provider, file, detailed = false) {
    $('auto').checked = false
    redraw()
    requestedCheckpoint = file
    $('provider').value = provider === 'pixel' ? 'browser' : provider || (['browser', 'stream'].includes(active) ? 'comfyui' : active)
    guide.open(provider, file, detailed)
  }
  $('engine').onclick = $('connect').onclick = () => openSettings()
  async function imaginePrice(prompt, signal) {
    const { quote, usd } = await import('../rates/imagineart-rates.mjs')
    const catalog = await request('media', { provider: 'imagineart', action: 'catalog' }, signal)
    const model = catalog.models.find(model => model.id === 'imagineart-1.5')
    if (!model || (model.deprecated_at && Date.parse(model.deprecated_at) <= Date.now()))
      throw Error('This model is unavailable. Choose a current model in ImagineArt.')
    const total = quote(catalog, model, { prompt })
    return { total, label: model.name + ' · ' + usd(total.usd) + ' for one image (' + total.credits + ' credits).' }
  }
  let reviewed
  function clearReview() {
    reviewed = undefined
    $('reviewedText').textContent = ''
  }
  $('bill').oncancel = $('bill').onclose = clearReview
  $('cancel').onclick = () => {
    clearReview()
    $('bill').close()
  }
  $('generate').onclick = () => reviewPrompt()
  function reviewPrompt(recipe) {
    if (pending) return
    const prompt = $('prompt').value.trim()
    if (!prompt) return toast('Write a prompt first.')
    if (localRedraw()) return generate()
    reviewed = { provider: active, prompt, session: token, recipe }
    $('reviewedText').textContent = prompt
    $('charge').textContent =
      'Your prompt will be sent to ' +
      names[active] +
      ' using your provider account. The canvas stays local. ' + imageCharge(active)
    $('confirm').disabled = active === 'imagineart'
    $('bill').showModal()
    if (active === 'imagineart') {
      const snapshot = reviewed
      $('charge').textContent = 'Checking the current price with your runner…'
      imaginePrice(prompt).then(({ total, label }) => {
        if (reviewed !== snapshot) return
        snapshot.quote = total
        $('charge').textContent = label + ' Only your prompt will be sent to ImagineArt.'
        $('confirm').disabled = false
      }).catch(error => {
        if (reviewed === snapshot) $('charge').textContent = error.message + ' Close and review again.'
      })
    }
    if (active === 'fal' && status?.graphPricing) {
      const snapshot = reviewed
      request('media', { workflow: true, action: 'rate', kind: 'schnell', endpoint: 'fal-ai/flux/schnell' })
        .then(rate => {
          if (reviewed === snapshot)
            $('charge').textContent = 'Only your prompt goes to fal. ' + rateLabel(rate)
        }).catch(() => { /* Keep the plan estimate visible if rates are unavailable. */ })
    }
  }
  $('confirm').onclick = () => {
    const approved = reviewed
    clearReview()
    $('bill').close()
    if (
      !approved ||
      approved.provider !== active ||
      approved.session !== token ||
      approved.prompt !== $('prompt').value.trim()
    )
      return toast('The request changed. Review your prompt and provider again.')
    generate(approved.recipe, approved.quote)
  }
  async function generate(recipe, quote) {
    if (pending) return
    const version = sourceVersion
    const capture = !$('capture').hidden
    const automatic = $('auto').checked
    const data = { provider: active, prompt: $('prompt').value.trim(), quote }
    const local = localRedraw()
    const stream = active === 'stream'
    if (local) {
      if (!$('seed').checkValidity()) return toast('Choose a seed between 0 and 2147483647.')
      const edge = +$('liveSize').value
      const size = liveSize(model, $('liveAspect').value, $('liveSize').value)
      Object.assign(data, { ...size, model, seed: +$('seed').value })
      if ($('live').dataset.source !== 'text') {
        const source = capture ? $('cameraFeed') : flatten(edge)
        data.image = liveFrame(source, size).toDataURL()
        data.strength = +$('strength').value / 100
      }
    }
    const ticket = queue.begin(automatic)
    pending = true
    $('engine').disabled = $('connect').disabled = $('generate').disabled = true
    window.dispatchEvent(new CustomEvent('job', { detail: 'Generating…' }))
    $('mode').textContent = 'Generating…'
    const requestController = local ? new AbortController() : null
    liveRequest = requestController
    $('stopRedraw').hidden = !requestController
    try {
      const began = performance.now()
      const result = stream
        ? await streamSession.frame(data, requestController.signal)
        : await request('generate', data, requestController?.signal)
      if (!local) recordTime(data.provider, performance.now() - began)
      const image = await decode(result.image)
      requestController?.signal.throwIfAborted()
      if (
        local &&
        (active !== data.provider || version !== sourceVersion || !ticket.current())
      ) {
        if (active === data.provider) $('mode').textContent = 'Previous preview'
        return
      }
      if (local) {
        $('previewTime').textContent = ticket.elapsed()
        $('previewTime').hidden = false
      }
      showResult(image, recipe?.draft || data.prompt, !capture, recipe)
    } catch (err) {
      if (requestController?.signal.aborted || (local && !ticket.current())) {
        if (active === data.provider)
          $('mode').textContent = requestController?.signal.aborted ? 'Stopped' : 'Previous preview'
        return
      }
      $('auto').checked = false
      $('liveDelayWrap').hidden = true
      $('mode').textContent = 'Failed'
      toast(stream ? err.message : err.message + ' Check the runner before retrying.')
    } finally {
      pending = false
      liveRequest = null
      $('stopRedraw').hidden = true
      window.dispatchEvent(new CustomEvent('job', { detail: '' }))
      queue.finish(capture && automatic && $('auto').checked)
      $('engine').disabled = $('connect').disabled = $('generate').disabled = false
    }
  }
  redraw.sourceChanged = () => {
    stopRedraw()
    sourceVersion++
    $('auto').checked = false
    redraw()
  }
  // A Realtime session must not change the model used by the rest of the studio.
  redraw.stream = (data, signal) => {
    if (!token) throw Error('Connect the local app before starting local redraw.')
    return request('stream', data, signal)
  }
  redraw.startStream = (client, frame) => {
    if (pending || streamSession) throw Error('Wait for the current job to finish.')
    if (!token) throw Error('Reconnect the local app before starting local redraw.')
    streamSession = { client, frame, previous: pixel ? 'pixel' : active, model }
    apply('stream')
    $('auto').checked = true
    redraw()
  }
  redraw.stopStream = () => {
    if (streamSession) apply(streamSession.previous, streamSession.model)
  }
  redraw.mode = () => active
  redraw.pixel = () => pixel
  redraw.checkpoint = () => model
  redraw.writers = () => status?.writers || []
  redraw.connected = () => !!status
  redraw.launched = () => !!boot
  redraw.hostedReady = (provider) =>
    typeof provider === 'string' &&
    Object.hasOwn(hostedImages, provider) &&
    !!status?.providers?.includes(provider)
  redraw.hosted = async ({ provider, prompt, id, index, count, signal }) => {
    if (!redraw.hostedReady(provider))
      throw Error('Connect a runner with this provider configured.')
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1200)
      throw Error('Review the hosted prompt.')
    if (pending) throw Error('Wait for the current job to finish.')
    const session = token
    const imagine = provider === 'imagineart' ? await imaginePrice(prompt, signal) : null
    const price = provider === 'fal' && status.graphPricing
      ? rateLabel(await request('media', { workflow: true, action: 'rate', kind: 'schnell', endpoint: 'fal-ai/flux/schnell' }, signal))
      : imagine?.label
    await reviewHosted({ provider, prompt, id, index, count, signal, price })
    signal.throwIfAborted()
    if (session !== token || !redraw.hostedReady(provider) || pending)
      throw Error('The runner changed. Review your settings and run again.')
    pending = true
    $('engine').disabled = $('connect').disabled = $('generate').disabled = true
    try {
      const result = await request('generate', { provider, prompt, quote: imagine?.total })
      const image = await decode(result.image)
      // Keep the paid original available even if the user navigated away mid-request.
      window.dispatchEvent(
        new CustomEvent('new-image', { detail: { src: image.src, title: prompt } }),
      )
      return image
    } catch (error) {
      throw Error(error.message + ' Check your provider history before retrying.')
    } finally {
      pending = false
      queue.finish(false)
      $('engine').disabled = $('connect').disabled = $('generate').disabled = false
    }
  }
  // A local video action never goes through the hosted media endpoint.
  redraw.videoRequest = (input, signal) => {
    if (!token) throw Error('Open the local app to make a clip on this computer.')
    return input
      ? request('local-video', { ...input, model: 'wan-t2v' }, signal)
      : request('status', undefined, signal)
  }
  redraw.canQuote = () => !!status?.graphPricing
  redraw.graphSession = () => {
    const session = token
    return async (data) => {
      if (!session || session !== token || !redraw.hostedReady('fal'))
        throw Error('The runner changed. Reconnect fal and review the job.')
      return request('media', data)
    }
  }
  redraw.training = (input, signal) => {
    if (!token) throw Error('Connect your local runner to train on this computer.')
    return request('local-training', input, signal)
  }
  redraw.canConnect = () => !!boot && origin === boot.origin && token === boot.token
  redraw.connection = (input, signal) => {
    if (!redraw.canConnect()) throw Error('Reopen the local desktop app.')
    connectionTab ??= crypto.randomUUID()
    return request('connections', { ...input, tab: connectionTab }, signal)
  }
  redraw.liveVideo = (approve, signal) => {
    if (!token) return Promise.resolve({ configured: false })
    return request('live-video', approve
      ? { action: 'connect', approved: true }
      : { action: 'inspect' }, signal)
  }
  redraw.media = (input, signal) => request('media', input, signal)
  redraw.mediaSession = () => ({ send: redraw.graphSession(), pricing: status?.mediaPricing === true })
  redraw.agent = (input, signal) => request('agent', input, signal)
  $('settings').addEventListener('close', () => {
    if ($('settings').open) return
    requestedCheckpoint = undefined
    $('token').value = ''
    guide.reset()
  })
  redraw.pair = openSettings
  // Local tools never fall through to a paid provider, even after a settings change.
  redraw.localSize = () => localEdge(model)
  redraw.localDimensions = (aspect) =>
    dimensions(aspect, localEdge(model), model === 'Z-Image Turbo' ? 16 : 8)
  redraw.local = async ({
    prompt,
    image,
    mask,
    strength,
    seed,
    width,
    height,
    quality,
    steps,
    signal,
  }) => {
    signal?.throwIfAborted()
    if (active !== 'comfyui' || !status || !model)
      throw Error('Choose a local ComfyUI checkpoint first.')
    if (pending) throw Error('Wait for the current job to finish.')
    pending = true
    $('engine').disabled = $('connect').disabled = $('generate').disabled = true
    try {
      const result = await request(
        'generate',
        {
          provider: 'comfyui',
          model,
          prompt,
          image,
          mask,
          strength,
          seed,
          width,
          steps,
          quality: model === 'Z-Image Turbo' && quality === 'full' ? 'full' : undefined,
          height,
        },
        signal,
      )
      return await decode(result.image)
    } finally {
      pending = false
      queue.finish(false)
      $('engine').disabled = $('connect').disabled = $('generate').disabled = false
    }
  }
  redraw.text = (prompt, recipe) => {
    $('prompt').value = prompt
    reviewPrompt(recipe)
  }
  if (boot)
    sync().then(() => {
      const best = automaticModel(status)
      const preferred = status?.preferredProvider
      if (!applied && boot.token === token && redraw.hostedReady(preferred)) apply(preferred)
      else if (best && !applied) apply('comfyui', best.file)
    })
  return redraw
}
