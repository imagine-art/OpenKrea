import { studioSetup } from '../studio-setup.js'
import { modelDescription, planReview } from './model-catalog.js'
import {
  automaticModel,
  fits,
  launcherHint,
  localModels,
  localName,
  recommendationFor,
  suggestedDownload,
} from './model-choice.js'
import { hostedLabel, hostedImages } from './hosted-images.js'

export function modelGuide({
  $,
  getStatus,
  getPreferred,
  getInstall,
  desktopState,
  sync,
  apply,
  display,
  select,
}) {
  let choice,
    waitingForLauncher = false,
    review = false
  const localById = (id) => localModels.find((item) => item.id === id)
  const describeHost = () =>
    launcherHint(
      navigator.userAgentData?.mobile ||
        (navigator.maxTouchPoints > 0 && matchMedia('(max-width: 700px)').matches)
        ? 'Phone'
        : navigator.userAgentData?.platform || navigator.platform,
    )
  const close = () => $('settings').close()
  const catalog = document.createElement('div')
  catalog.className = 'imagineShortcut'
  catalog.innerHTML = `<a href="#imagineart?kind=image">ImagineArt models · Paid key</a>
    <a href="#rates?kind=image" target="_blank" rel="noopener noreferrer">Compare rates ↗</a>`
  catalog.firstElementChild.onclick = event => {
    close()
    const image = $('imagineImage')
    if (image) {
      event.preventDefault()
      image.click()
    }
  }
  $('modelList').after(catalog)
  function reset() {
    waitingForLauncher = false
    review = false
    $('consent').checked = false
    $('install').disabled = true
  }
  function choose(id) {
    reset()
    choice = id
    const local = localById(id) || automaticModel(getStatus())
    const provider = localById(id) ? 'comfyui' : id || 'comfyui'
    select(provider, local?.file)
    display()
  }
  function offerDetails() {
    const status = getStatus()
    const rec = recommendationFor(status, choice)
    const available = suggestedDownload(status, choice)
    const advanced = $('modelAdvanced').open && $('provider').value === 'comfyui'
    // Older runners can describe an additional checkpoint in manual settings.
    const custom =
      advanced &&
      !localById(rec?.id) &&
      !status?.installing &&
      rec &&
      !rec.installed &&
      /^https:\/\//.test(rec.url) &&
      status.diskGB != null
    const free = available?.license === 'Apache-2.0'
    return {
      rec,
      free,
      reviewable: !!available && !free,
      restricted: !!custom || (!!available && !free && (review || advanced)),
    }
  }
  function render() {
    const status = getStatus(),
      automatic = !choice
    const { rec, free, reviewable, restricted } = offerDetails()
    const downloadingVideo = status?.installingModel === 'wan-t2v'
    // Another tab can start a different download from the recommended model.
    const download = status?.installing && !downloadingVideo ? getInstall() : null
    const progress = status?.progress
    const measured = Number.isFinite(progress) && progress >= 0 && progress <= 100
    const local = automatic
      ? automaticModel(status) || (free || download?.id === 'z-image' ? localById('z-image') : null)
      : localById(choice)
    const paid = Object.hasOwn(hostedImages, choice)
    const pixel = choice === 'pixel'
    const browser = !local && !paid && !pixel
    const installed = local && status?.models?.includes(local.file)
    const compatible = local && fits(status, local)
    const ready =
      browser ||
      pixel ||
      !!(local
        ? status?.comfy && !status.installing && installed && compatible
        : status?.providers?.includes(choice))
    const name = pixel
      ? 'Mini Pixel Art'
      : browser
        ? 'Browser filters'
        : local?.name || hostedLabel(choice)
    $('automaticChoice').setAttribute('aria-pressed', automatic)
    $('manualChoice').setAttribute('aria-pressed', !automatic)
    $('modelList').hidden = automatic
    catalog.hidden = automatic || document.body.dataset.tool === 'imagineart'
    if (choice) $('friendlyModel').value = choice
    $('modelConnection').textContent = status ? 'Local app connected' : 'Browser ready'
    $('guidedName').textContent = name
    const summary = pixel
      ? 'Draw a single 16 × 16 icon from up to 12 English words. Runs in this browser, free under MIT. The first image may download 36 MB.'
      : browser
        ? 'Draw, edit and try live effects for free on this device. Creating an image from text needs an image model.'
        : paid
          ? (choice === getPreferred() ? 'Selected in your private launcher. ' : '') +
            'Text only. The provider may charge your account. You review each request before it is sent.'
          : ready
            ? 'Create images from text or a reference on this computer. No provider charges.'
            : 'Run this image model on your computer without provider charges.'
    $('modelSummary').textContent =
      summary + (local?.license === 'OpenRAIL' ? ' Its OpenRAIL license restricts some uses.' : '')
    $('modelSpec').textContent = modelDescription(local?.id || choice || 'browser')
    const reviewBox = $('modelCosts')
    reviewBox.querySelector('[data-paid]').hidden = !paid
    reviewBox.querySelector('[data-local]').hidden = paid
    if (paid) planReview(reviewBox, choice)
    $('quickPixel').hidden = !automatic || !!(local && ready)
    $('quickPixel').onclick = () => choose('pixel')
    $('useModel').hidden = !ready
    $('useModel').textContent = browser ? 'Use browser filters' : 'Use ' + name
    $('useModel').onclick = () => {
      if (!ready) return
      apply(browser ? 'browser' : local ? 'comfyui' : choice, local?.file)
      close()
      if (pixel && document.body.dataset.tool !== 'image') location.hash = 'image'
      else if (browser && document.body.dataset.tool !== 'realtime') location.hash = 'realtime'
      else if (location.hash.startsWith('#image?setup=')) {
        history.replaceState(null, '', '#image')
        $('description')?.focus()
      }
    }
    const service = desktopState()
    const offerService = !paid && !pixel && !status?.installing && !!service
    $('checkModel').hidden =
      service === 'opening' || !status || status.installing || !!(ready && !browser)
    const next = $('modelNext')
    const localApp = $('getLocal')
    next.hidden = !!(ready && !browser && !status?.installing)
    localApp.hidden = !!status || pixel
    $('reviewInstall').hidden = !reviewable || restricted
    $('downloadLocal').hidden = !free
    $('startService').hidden = !offerService || service !== 'start'
    $('getService').hidden = !offerService || (service !== 'install' && !!status.desktop)
    if (free) $('downloadLocal').textContent = 'Download ' + rec.gb + ' GB'
    $('useNotebook').hidden = !$('openColab') || paid || pixel || !!(local && ready)
    let title = '',
      hint = ''
    if (status?.installing) {
      title = downloadingVideo
        ? 'Downloading the local video model'
        : download ? 'Downloading ' + localName(download.name) : 'Downloading a local model'
      hint = measured
        ? Math.floor(progress) + '% complete' +
          (download?.gb ? ' of ' + download.gb + ' GB' : '') + '. Leave the local app running.'
        : 'Waiting for download progress. Leave the local app running.'
    } else if (paid) {
      if (!ready) {
        title = 'Connect ' + hostedImages[choice].name + ' privately'
        hint =
          'Close any running launcher. In the latest desktop download, open “Start with provider” and use the arrow keys to select ' +
          hostedImages[choice].name +
          ' and press Enter. Paste your API key only in that window. ' +
          'In the new tab, click Choose a model. Close the launcher to end the session. ' +
          'Earlier downloads may lack this launcher. Get the latest desktop app or use Advanced.'
      }
    } else if (!status) {
      title = 'Want to generate images?'
      hint = describeHost() + ' It checks which models fit your computer.'
    } else if (!status.comfy) {
      const messages = {
        start: [
          'Start the image service',
          'ComfyUI Desktop is installed. Open it here to check which models fit your computer.',
        ],
        install: [
          'Install the image service',
          'Get the separate ComfyUI Desktop app, finish its setup and open it. Then check again.',
        ],
        opening: [
          'Opening the image service…',
          'Leave this window open. We’ll check again automatically for up to a minute.',
        ],
        restart: [
          'Reopen the studio',
          'Close and reopen the local studio so it can find the image service.',
        ],
        timeout: [
          'The image service is taking longer',
          'Finish any setup in ComfyUI Desktop, then check again.',
        ],
        manual: [
          'Open the image service',
          'Start the separate ComfyUI program on this computer, then check again.',
        ],
      }
      ;[title, hint] = messages[service] || messages.manual
    } else if (free) {
      title = 'This model fits your computer'
      hint = 'Free under Apache 2.0. Keep the app open while it downloads and checks the files.'
    } else if (reviewable) {
      title = local.name + ' fits this computer'
      hint = 'A ' + rec.gb + ' GB download is needed. Review the terms before installing.'
    } else if (browser && !automatic) {
      next.hidden = true
    } else if (local && !compatible) {
      title = 'This model may need more memory'
      hint =
        'Pick the best available model for a safer choice. Check Advanced for device details and manual controls.'
    } else if ((automatic || choice === 'z-image') && !installed && status.diskGB == null) {
      title = 'We could not find the model folder'
      hint = 'Open ComfyUI, restart the local app and check again.'
    } else if (
      (automatic || choice === 'z-image') &&
      !installed &&
      fits(status, localById('z-image')) &&
      status.diskGB != null &&
      status.diskGB < 14
    ) {
      title = 'Free up space for Z-Image Turbo'
      hint = 'Make at least 14 GB available, then check again.'
    } else if (local && !ready) {
      title = 'This model is not installed'
      hint = 'Pick the best available model to see compatible options, or select another model.'
    } else {
      title = 'No automatic match for this computer'
      hint =
        rec && status.diskGB == null
          ? 'The app cannot find the model folder. Check Advanced for details.'
          : 'Try browser effects, or choose another model. Advanced includes your device details and custom models.'
    }
    $('nextTitle').textContent = title
    $('modelGuidance').textContent = hint
    $('offer').hidden = !restricted
    $('progress').hidden = !status?.installing
    if (measured) $('progress').value = progress
    else $('progress').removeAttribute('value')
    $('downloadReview').hidden = $('offer').hidden && $('progress').hidden
    const offer = status?.installing ? download : rec
    $('downloadName').textContent = downloadingVideo
      ? 'Wan 2.1 VACE'
      : offer
        ? localName(offer.name) + ' · ' + offer.gb + ' GB'
        : 'Model download'
    if (rec && /^https:\/\//.test(rec.url)) {
      $('terms').href = rec.url
      $('terms').textContent = rec.license + ' terms'
    }
  }
  $('automaticChoice').onclick = () => choose()
  $('manualChoice').onclick = () => {
    const pending = !choice && !getStatus()
    choose(choice || getPreferred() || automaticModel(getStatus())?.id || 'browser')
    waitingForLauncher = pending
  }
  function sessionReady() {
    // Status may arrive after the chooser opened. Preserve any intervening click.
    if (!waitingForLauncher || !$('settings').open) return
    waitingForLauncher = false
    const preferred = getPreferred()
    if (preferred) {
      choice = preferred
      select(preferred)
    }
  }
  $('friendlyModel').onchange = () => choose($('friendlyModel').value)
  $('reviewInstall').onclick = () => {
    review = true
    render()
    $('downloadReview').scrollIntoView({ block: 'nearest' })
  }
  $('modelAdvanced').ontoggle = render
  $('checkModel').onclick = sync
  $('useNotebook').onclick = () => {
    close()
    $('openColab')?.click()
  }
  const simple = studioSetup({
    name: 'OpenKrea', dialog: $('settings'), advanced: $('settings').querySelector('.modelWizard'),
    status: getStatus, readyLocal: () => automaticModel(getStatus()),
    use(id, video) {
      close()
      if (id === 'imagineart') { location.hash = 'imagineart'; return }
      if (video) { location.hash = 'video'; return }
      apply(id, id === 'comfyui' ? automaticModel(getStatus())?.file : undefined)
      if (document.body.dataset.tool !== 'realtime') location.hash = 'image'
    },
  })
  function open(provider, file, detailed = false) {
    simple(provider, undefined, detailed)
    reset()
    choice = provider === 'comfyui' ? localModels.find((m) => m.file === file)?.id : provider
    $('modelAdvanced').open = false
    display()
    $('settings').showModal()
    $('settings').scrollTop = 0
  }
  function manual(provider) {
    reset()
    choice = provider === 'comfyui' ? undefined : provider
  }
  function feedback(message = '') {
    $('modelFeedback').hidden = !message
    $('modelFeedback').textContent = message
  }
  return { open, manual, render, reset, feedback, offerDetails, sessionReady }
}
