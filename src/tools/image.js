import { recordTime } from './model-catalog.js'
import { localModels } from './model-choice.js'
import {
  ArrowUp,
  ChevronDown,
  ImagePlus,
  Upload,
  Dices,
  Paintbrush,
  X,
  SlidersHorizontal,
} from 'lucide'
import { drawSprite } from '../local/sprite.js'
import {
  aspects,
  modelChoice,
  privateInputs,
  retryInputs,
  readSettings,
  saveSettings,
} from './image-actions.js'
import { imageSessions } from './image-sessions.js'
import { colab } from './colab.js'
import { blendReferences, dimensions, loadImage, openImageGuides, promptWithStyle, styles } from './references.js'

const options = (items) => items.map((name) => '<option>' + name + '</option>').join('')
const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0] % 2147483648

export function imageView(context) {
  const {
    screen, $, ico, cards, listFiles, db, state, runner, go, signal,
    assets, upload, keep, toast, src, sourceId, routeData, openAsset, openTool, save,
  } = context
  if (!state.refs)
    Object.assign(state, {
      refs: [],
      referenceIds: [],
      aspect: '1:1',
      style: 'No style',
      seed: '',
      count: '1',
      quality: '512',
      mix: 50,
      redraw: 60,
    })
  if (src) {
    state.refs = [src]
    state.referenceIds = [sourceId]
  }
  screen.innerHTML = `
    <div class="imageWorkspace">
      <dialog id="colabDialog"></dialog>
      <button id="openColab">Colab</button>
      <div class="modelbar"><button id="pickModel"><span>Model</span> <b id="currentModel"></b>${ico(ChevronDown)}</button></div>
      <div class="library imageFeed"><div id="imageSessions" aria-label="Saved sessions"></div><div id="imageHistory"></div></div>
      <div class="composer imageComposer">
        <div class="row"><span id="job" role="status"></span><button id="stopImages" hidden>Stop generation</button></div>
        <div id="referencePanel">
          <div id="references"></div>
          <button id="dropMix" title="Download reference PNG"></button>
          <div class="refSliders">
            <label id="blendControl">Blend<input id="referenceMix" type="range"><output></output></label>
            <label>Redraw<input id="referenceStrength" type="range" min="5"><output></output></label>
          </div>
          <button id="editMix">Edit mix</button>
        </div>
        <textarea id="description" placeholder="Describe an image..." aria-label="Image prompt" rows="2" maxlength="2000"></textarea>
        <div class="imageControls">
          <button id="imageModel">Choose model</button>
          <button id="pickRef" title="Current canvas, Files or examples">${ico(ImagePlus)} Image prompt</button>
          <button id="uploadRef" title="Upload reference">${ico(Upload)}</button>
          <button id="imageGuides" title="Style, portrait, movement and region controls with your paid fal account">Style &amp; regions · paid fal</button>
          <select id="imageAspect" aria-label="Aspect ratio">${options(aspects)}</select>
          <select id="imageStyle" aria-label="Prompt style">${options(Object.keys(styles))}</select>
          <button id="drawRef" title="Sketch to image">${ico(Paintbrush)}</button>
          <button id="moreSettings" title="Seed and variations" aria-expanded="false">${ico(SlidersHorizontal)}</button>
          <button id="submit" title="Generate image">${ico(ArrowUp)}</button>
        </div>
        <div id="imageOptions" hidden>
          <label id="qualityControl" hidden>Detail<select id="imageQuality" aria-label="Image detail">
            <option value="512">Draft · 512 px</option>
            <option value="768">Full · 768 px</option>
            <option value="1024">Full · 1024 px</option>
          </select></label>
          <label id="finishControl" hidden>Rendering<select id="imageFinish">
            <option value="22">Standard</option><option value="12">Quick draft</option><option value="32">More detail</option>
          </select></label>
          <label>Variations<select id="imageCount">${options([1, 2, 3, 4])}</select></label>
          <label>Seed<input id="imageSeed" type="number" min="0" max="2147483647" placeholder="Random"></label>
          <button id="randomSeed" title="Shuffle seed">${ico(Dices)}</button>
          <button id="assistPrompt">Draft with Agent</button><small id="outputSize"></small>
        </div>
        <small id="styleText"></small>
        <small id="imageHint"></small>
      </div>
    </div>`
  let images = [],
    revision = 0,
    ready = false,
    busy = false,
    batch
  const description = $('description')
  const pixel = () => runner.pixel()
  const local = () => runner.mode() === 'comfyui'
  const cloud = () => !local() && runner.mode() !== 'browser'
  const turbo = () => local() && runner.checkpoint() === 'Z-Image Turbo'
  state.finish ??= '22'
  const classic = () => local() && localModels.some(m =>
    ['sdxl', 'sd15'].includes(m.id) && m.file === runner.checkpoint())
  const fullSize = () => turbo() && ['768', '1024'].includes(state.quality)
  const size = () =>
    pixel()
      ? { width: 16, height: 16 }
      : local()
        ? fullSize()
          ? dimensions(state.aspect, +state.quality, 16)
          : runner.localDimensions(state.aspect)
        : dimensions(state.aspect, 1024)
  const mixed = () =>
    blendReferences(images, pixel() ? dimensions(state.aspect, 1024) : size(), state.mix)
  function readSeed() {
    if (!$('imageSeed').checkValidity()) throw Error('Choose an integer from 0 to 2147483647.')
    return state.seed === '' ? randomSeed() : +state.seed
  }
  colab({
    $,
    signal,
    state,
    save,
    upload,
    go,
    readSeed,
    reference: () => {
      if (!state.refs.length) return null
      if (!ready) throw Error('Wait for the reference to load.')
      return blendReferences(images, dimensions(state.aspect, 1024), state.mix)
    },
  })
  function loadPrompt(draft, recipe) {
    state.draft = description.value = draft
    state.style = $('imageStyle').value = recipe?.style || 'No style'
    if (recipe) {
      state.seed = $('imageSeed').value = recipe.seed == null ? '' : String(recipe.seed)
      state.aspect = $('imageAspect').value = recipe.aspect || '1:1'
      state.quality = $('imageQuality').value = recipe.quality || '512'
      state.count = $('imageCount').value = '1'
      state.finish = $('imageFinish').value = String(recipe.steps ?? 22)
      if (recipe.referenceCount) {
        state.mix = $('referenceMix').value = String(recipe.mix)
        state.redraw = $('referenceStrength').value = String(recipe.redraw)
      }
    }
    refresh()
    description.focus()
  }
  async function retry(item) {
    if (busy || signal.aborted) return
    const { recipe } = item
    try {
      const refs = retryInputs(item, runner, listFiles())
      state.refs = refs
      state.referenceIds = item.generationContext?.refs.map((ref) => ref.id) || []
      loadPrompt(recipe.draft, recipe)
      const loaded = await references()
      if (signal.aborted || !loaded || busy) return
      // The model, linked files or controls might have changed during decode.
      retryInputs(item, runner, listFiles())
      if (
        state.draft !== recipe.draft ||
        state.style !== recipe.style ||
        state.seed !== (recipe.seed == null ? '' : String(recipe.seed)) ||
        state.aspect !== (recipe.aspect || '1:1') ||
        state.quality !== (recipe.quality || '512') ||
        state.count !== '1' ||
        (classic() && +state.finish !== (recipe.steps ?? 22)) ||
        (refs.length && (+state.mix !== recipe.mix || +state.redraw !== recipe.redraw))
      )
        return toast('Settings changed. Review the draft before generating.')
      if (!$('submit').disabled) await submit(item)
    } catch (error) {
      toast(error.message)
    }
  }
  const sessions = imageSessions(
    { $, db, listFiles, signal, toast, cards, save },
    (article, item) => {
      const { title, recipe, prompt } = item
      const reuse = document.createElement('button')
      reuse.textContent = 'Reuse prompt'
      reuse.onclick = () => loadPrompt(prompt || recipe?.draft || title, recipe)
      article.querySelector('.cardActions').prepend(reuse)
      if (recipe) {
        if (recipe.model) {
          const again = document.createElement('button')
          again.textContent = 'Retry'
          again.title = 'Use ' + recipe.model + ' and the same settings'
          again.onclick = () => retry(item)
          const share = document.createElement('button')
          share.textContent = 'Share settings'
          share.title = 'Save prompt and settings to a JSON file without reference images'
          share.onclick = () => saveSettings(save, recipe)
          reuse.after(again, share)
        }
        const info = document.createElement('small')
        info.textContent = [
          recipe.pixel ? '16 × 16' : recipe.aspect,
          recipe.pixel ? 'Mini Pixel Art' : recipe.style,
          recipe.seed == null ? recipe.provider : 'Seed ' + recipe.seed,
        ]
          .filter(Boolean)
          .join(' · ')
        article.querySelector('strong').after(info)
      }
    },
  )
  $('loadImageSettings').onclick = () => $('imageSettingsFile').click()
  $('imageSettingsFile').onchange = async (event) => {
    const input = event.target
    const file = input.files[0]
    input.value = ''
    if (!file || busy) return
    try {
      const draft = await readSettings(file)
      if (signal.aborted || busy) return
      state.refs = []
      state.referenceIds = []
      loadPrompt(draft.draft, draft)
      await references()
      if (!signal.aborted)
        toast(
          'Loaded settings for ' +
            draft.model +
            '. ' +
            (draft.referenceCount
              ? 'Add ' + draft.referenceCount + ' reference image(s) and review.'
              : 'Review the draft before generating.'),
        )
    } catch (error) {
      if (!signal.aborted) toast(error.message)
    }
  }
  function refresh() {
    const hasRefs = !!state.refs.length
    const provider = runner.mode()
    $('currentModel').textContent = pixel()
      ? 'Mini Pixel Art'
      : provider === 'browser'
        ? 'Choose model'
        : $('engine').querySelector('span').textContent
    $('pickModel').querySelector('span').hidden = provider === 'browser' && !pixel()
    $('imageModel').textContent = $('currentModel').textContent
    $('pickRef').disabled = $('uploadRef').disabled =
      state.refs.length === 2 || cloud() || pixel() || busy
    $('referencePanel').hidden = !hasRefs
    $('blendControl').hidden = state.refs.length < 2
    $('imageAspect').disabled = cloud() || pixel()
    $('qualityControl').hidden = !turbo()
    $('finishControl').hidden = !classic()
    $('imageFinish').disabled = busy || !classic()
    $('imageQuality').disabled = busy
    $('moreSettings').disabled = cloud()
    $('imageStyle').disabled = pixel()
    $('imageAspect').value = pixel() ? '1:1' : state.aspect
    $('imageStyle').value = pixel() ? 'No style' : state.style
    $('styleText').hidden = pixel()
    $('description').placeholder = pixel()
      ? 'A red apple with a green leaf'
      : 'Describe an image...'
    $('imageOptions').hidden = !state.options || cloud()
    $('moreSettings').setAttribute('aria-expanded', String(!$('imageOptions').hidden))
    $('styleText').textContent = styles[state.style] ? 'Adds “' + styles[state.style] + '”' : ''
    $('imageHint').textContent = pixel()
      ? hasRefs
        ? 'Remove image prompts or switch models. Mini Pixel Art uses text only.'
        : '16 × 16 · First 12 English words · Free in your browser · Up to 36 MB'
      : hasRefs && !local()
        ? 'Choose a local model or Colab for image prompts. For a paid request, open Style & regions and review the pictures first.'
        : cloud()
          ? 'Text only · One paid request per confirmation'
          : local()
            ? 'Local GPU · ' +
              state.count +
              (state.count === '1' ? ' image' : ' images') +
              ' · Saved to Files'
            : 'Choose a model to generate images or open Colab to use a notebook.'
    const dims = size()
    $('outputSize').textContent =
      local() || pixel() ? dims.width + ' × ' + dims.height : 'Local model settings'
    $('submit').disabled = busy || (hasRefs && (!ready || pixel()))
    $('editMix').disabled = $('dropMix').disabled = !ready
    $('referenceMix').nextElementSibling.value = state.mix + '%'
    $('referenceStrength').nextElementSibling.value = state.redraw + '%'
    if (hasRefs && ready) $('dropMix').replaceChildren(mixed())
  }
  async function references() {
    const current = ++revision
    ready = false
    $('references').replaceChildren()
    $('dropMix').replaceChildren()
    state.refs.forEach((url, i) => {
      const button = document.createElement('button')
      button.title = 'Remove reference ' + (i + 1)
      button.innerHTML = '<img alt="">' + ico(X)
      button.firstChild.src = url
      button.onclick = () => {
        state.refs.splice(i, 1)
        state.referenceIds.splice(i, 1)
        references()
      }
      $('references').append(button)
    })
    refresh()
    try {
      const loaded = await Promise.all(state.refs.map(loadImage))
      if (signal.aborted || revision !== current) return
      images = loaded
      ready = true
      refresh()
      return true
    } catch {
      if (!signal.aborted && revision === current)
        toast('Remove the unreadable reference and try another image.')
    }
  }
  const add = (url, id) => {
    if (signal.aborted || state.refs.length >= 2) return
    state.refs.push(url)
    state.referenceIds.push(id)
    references()
  }
  $('pickRef').onclick = () => assets(add, true)
  $('uploadRef').onclick = () => upload(add, undefined, true)
  $('imageGuides').onclick = () => openImageGuides(context, {
    prompt: description.value,
    refs: [...state.refs],
    ids: [...state.referenceIds],
    aspect: state.aspect,
    seed: state.seed,
  })
  $('dropMix').onclick = () => mixed().toBlob((blob) => save(blob, 'reference.png'))
  $('editMix').onclick = () => openAsset('edit', mixed().toDataURL())
  description.value = state.draft || ''
  description.oninput = () => (state.draft = description.value)
  $('assistPrompt').onclick = () =>
    openTool('agent', {
      brief: description.value.trim()
        ? ('Write one concise image prompt for ' + description.value.trim()).slice(0, 2000)
        : '',
    })
  for (const [id, key] of Object.entries({
    imageStyle: 'style',
    imageAspect: 'aspect',
    imageSeed: 'seed',
    imageCount: 'count',
    imageQuality: 'quality',
    imageFinish: 'finish',
    referenceMix: 'mix',
    referenceStrength: 'redraw',
  })) {
    const el = $(id)
    el.value = state[key]
    el.oninput = () => {
      state[key] = el.value
      refresh()
    }
  }
  $('randomSeed').onclick = () => (state.seed = $('imageSeed').value = String(randomSeed()))
  $('moreSettings').onclick = () => {
    state.options = !state.options
    refresh()
  }
  $('pickModel').onclick = $('imageModel').onclick = () => $('connect').click()
  $('drawRef').onclick = () => {
    $('prompt').value = state.draft || ''
    go('realtime')
  }
  window.addEventListener('enginechange', refresh, { signal })
  window.addEventListener('image-history-change', sessions.draw, { signal })
  $('submit').onclick = () => submit()
  const stop = $('stopImages')
  stop.onclick = () => {
    stop.disabled = true
    batch?.abort()
  }
  async function submit(previous) {
    if (busy || signal.aborted) return
    const withImage = !!state.refs.length
    if (!local() && withImage) return runner.pair('comfyui')
    const sprite = pixel()
    if (!sprite && runner.mode() === 'browser') return $('pickModel').click()
    const draft = description.value.trim(),
      { style, aspect, redraw, count } = sprite
        ? { ...state, style: 'No style', aspect: '1:1' }
        : state
    try {
      const prompt = promptWithStyle(draft, style)
      busy = true
      refresh()
      const group = await sessions.begin()
      if (signal.aborted) return
      if (previous) retryInputs(previous, runner, listFiles())
      const model = modelChoice(runner)
      if (cloud())
        return runner.text(prompt, {
          ...group,
          draft,
          style,
          provider: runner.mode(),
          model,
          referenceCount: 0,
        })
      // Keep the original IDs even when multiple files have identical pixels.
      batch = new AbortController()
      stop.hidden = stop.disabled = false
      const generationContext = previous?.generationContext
        ? { ...previous.generationContext }
        : privateInputs(runner, state.refs, listFiles(), state.referenceIds)
      const referenceCount = state.refs.length
      const mix = withImage ? +state.mix : undefined
      const initial = readSeed()
      const quality = turbo() ? state.quality : undefined
      const data = { prompt, ...size() }
      if (classic() && state.finish !== '22') data.steps = +state.finish
      if (fullSize()) data.quality = 'full'
      if (withImage) {
        // Decoding and resampling the same references can round colors differently
        // after reload. Retry uses the original submitted bytes after link checks.
        const cached = previous?.generationContext?.referenceMix
        data.image =
          cached?.width === data.width &&
          cached.height === data.height &&
          cached.png?.startsWith('data:image/png;base64,')
            ? cached.png
            : mixed().toDataURL()
        data.strength = redraw / 100
        generationContext.referenceMix = { width: data.width, height: data.height, png: data.image }
      }
      for (let i = 0; i < +count; i++) {
        batch.signal.throwIfAborted()
        if (modelChoice(runner) !== model || runner.checkpoint() !== generationContext.checkpoint)
          throw Error('The model changed. Select the original model to continue.')
        const seed = (initial + i) % 2147483648
        $('job').textContent = 'Generating ' + (i + 1) + ' of ' + count + ' · Seed ' + seed
        const began = performance.now()
        const image = sprite
          ? await drawSprite({
              prompt,
              seed,
              signal: AbortSignal.any([signal, batch.signal]),
              onProgress(percent, label) {
                $('job').textContent =
                  label + ' · ' + percent + '% · Image ' + (i + 1) + ' of ' + count
              },
            })
          : await runner.local({ ...data, seed, signal: batch.signal })
        batch.signal.throwIfAborted()
        recordTime(sprite ? 'pixel' : localModels.find(m => m.file === generationContext.checkpoint)?.id,
          performance.now() - began)
        const recipe = {
          ...group,
          draft,
          seed,
          style,
          aspect,
          pixel: sprite,
          quality,
          ...(data.steps && { steps: data.steps }),
          model,
          referenceCount,
          mix,
          redraw: withImage ? +redraw : undefined,
        }
        if (signal.aborted) {
          window.dispatchEvent(
            new CustomEvent('new-image', {
              detail: { src: image.src, title: draft, recipe, generationContext },
            }),
          )
          return
        }
        keep(image.src, draft, 'generation', recipe, generationContext)
        sessions.draw()
        $('desk').scrollTop = 0
      }
    } catch (err) {
      if (!signal.aborted)
        toast(batch?.signal.aborted ? 'Stopped waiting. Earlier variations are in Files. Check the local queue if still running.' : err.message)
    } finally {
      batch = null
      stop.hidden = true
      if (busy && !signal.aborted) {
        $('job').textContent = ''
        busy = false
        refresh()
      }
    }
  }
  description.onkeydown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault()
      $('submit').click()
    }
  }
  sessions.draw()
  references()
  if (routeData?.engine) runner.pair(routeData.engine, routeData.checkpoint)
  if (routeData?.guideFile) openImageGuides(context, { guideFile: routeData.guideFile })
}
