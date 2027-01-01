import {
  Bot,
  Grid2X2,
  Megaphone,
  Smartphone,
  Palette,
  Film,
  Presentation,
  Plus,
  Mic,
  Cable,
  ArrowUp,
} from 'lucide'
import { chatInputs } from './agent-inputs.js'
import { draftText, writerId, writerLabel, writerApproval } from '../local/writer/draft.js'
import { del, get } from 'idb-keyval'
import { concepts, categories } from './discover.js'
import { photos, teapot } from '../photos.js'
import { providerHistory } from './provider-history.js'
import { receiptId } from './provider-result.js'
import { rateLabel } from './hosted-images.js'
import { transferFields, bindTransfer } from './video-transfer.js'
import { mountPaidDirection } from './video-direction.js'
import { imagineChoice } from './video-provider.js'
import { mergeRecords, reuseRecords, sharedRecords } from './shared-records.js'
import { pictureFile } from './references.js'

const modes = {
  'motion-transfer': ['Motion transfer', 'Kling 2.6 Pro · Motion control', 5],
  film: ['Text to video', 'Wan 2.2 · 14B', 4],
  animate: ['Animate a photo', 'Wan 2.2 · 5B', 6],
  speech: ['Text to speech', 'Kokoro · US English', 1],
  train: ['Style training', 'Pictures and clips', 14],
  mesh: ['Image to 3D', 'TRELLIS', 12],
  remove: ['Cut out a subject', 'BiRefNet v2', 5],
}
const mediaGuide = {
  mesh: ['Turn a picture into a textured 3D model you can download.', 'trellis'],
  remove: ['Remove the background and save a transparent PNG.', 'birefnet/v2'],
  speech: ['Read your script aloud in a US English voice.', 'kokoro/american-english'],
}
function priceForReview(price, characters) {
  if (price.metered) return 'fal charges for processing time. The total is unknown.'
  const per = /^(?:1,?000 )?characters?$/i
  if (!characters || !per.test(price.unit)) return rateLabel(price)
  const amount = characters * price.rate / (price.unit.startsWith('1') ? 1000 : 1)
  return 'Estimated ' + price.currency + ' ' + Number(amount.toPrecision(5)) + ' at ' +
    price.currency + ' ' + price.rate + ' per ' + price.unit + '. Final usage may vary.'
}
export const dataURL = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = reject
    reader.readAsDataURL(file)
  })
export function media(ctx) {
  if (['lipsync', 'recast', 'style'].includes(ctx.id)) {
    return import('./directed-media.js').then(({ directedMedia }) => {
      if (!ctx.signal.aborted) return directedMedia({ ...ctx, dataURL })
    })
  }
  const {
    screen,
    $,
    id,
    runner,
    db,
    assets,
    upload,
    state,
    signal,
    src,
    routeData,
    badge,
    toast,
  } = ctx
  const [heading, model, picture] = modes[id]
  const guide = mediaGuide[id]
  const image = ['animate', 'mesh', 'remove'].includes(id)
  const face = id === 'motion-transfer'
  const clip = face || ['animate', 'film'].includes(id)
  const prompt = ['speech', 'animate', 'film'].includes(id)
  const train = id === 'train'
  const example = {
    film: 'An overhead view of a blue canoe crossing a clear lake.',
    animate: 'The wind lifts the curtains and the light moves across the room.',
    speech: 'Welcome to our walking tour. Our first stop is the old observatory.',
  }[id]
  screen.innerHTML = `<div class="nodeLanding mediaStudio">
    <div class="banner"><h1></h1><p></p><button class="primary" id="composeMedia">${train ? 'Prepare examples' : 'Create new'}</button></div>
    <form class="studioPanel" hidden>
    <div class="row"><b>${model}</b><span class="space"></span><button type="button" id="pairMedia">Set up fal</button></div>
    ${image ? '<div class="row"><button type="button" id="mediaAsset">Select asset</button><button type="button" id="mediaUpload">Upload</button><img id="mediaThumb" hidden alt="Input"></div>' : ''}
    ${guide && image ? '<button type="button" id="mediaSample">Use teapot example</button>' : ''}
    ${prompt ? '<textarea aria-label="Prompt" required maxlength="2000" rows="4"></textarea><button type="button" id="mediaExample">Use example</button>' : ''}
    ${face ? transferFields(id) : ''}
    ${id === 'mesh' ? '<label>Texture size<select name="texture"><option>512</option><option selected>1024</option><option>2048</option></select></label>' : ''}
    ${id === 'remove' ? '<label>Subject<select name="cutout"><option value="General Use (Light)">Any subject</option><option value="Portrait">Portrait</option><option value="Matting">Fine edges</option></select></label>' : ''}
    ${clip && !face ? '<label>Aspect ratio<select name="ratio"><option>16:9</option><option>9:16</option><option>1:1</option></select></label>' : ''}
    ${clip && !face ? `<label>Length<select name="frames"><option value="49">3 s</option><option value="81" selected>5 s</option><option value="129">8 s</option><option value="161">10 s</option></select></label><label>Resolution<select name="resolution">${image ? '' : '<option>480p</option>'}<option>580p</option><option>720p</option></select></label>` : ''}
    ${id === 'speech' ? '<label>Voice<select name="voice"><option value="af_heart">Heart</option><option value="af_bella">Bella</option><option value="am_michael">Michael</option><option value="am_echo">Echo</option></select></label><label>Reading speed<select name="speed"><option value="0.75">Slower</option><option selected value="1">Natural</option><option value="1.25">Faster</option></select></label>' : ''}
    <small>You need a fal key for paid jobs. Set it up above. Only confirmed requests send your selected files and settings. Provider rates apply.</small>
    ${guide ? `<small><a href="https://fal.ai/models/fal-ai/${guide[1]}/api" target="_blank" rel="noreferrer">Check pricing on fal ↗</a></small>` : ''}
    <button class="primary" type="submit">Review request →</button>
    </form>
    <div class="jobList"><h2>Recent jobs</h2><div id="mediaJobs"></div></div>
  </div>`
  const form = screen.querySelector('form')
  const banner = screen.querySelector('.banner')
  banner.style.backgroundImage =
    'linear-gradient(15deg,#09090bec,transparent 95%),url("' + photos[picture] + '")'
  banner.querySelector('h1').textContent = heading
  banner.querySelector('p').textContent = (guide ? guide[0] + ' ' : '') + model + ' · Paid requests need a fal key.'
  const open = () => {
    form.hidden = false
    banner.hidden = true
  }
  $('composeMedia').onclick = open
  if (routeData?.compose || routeData?.prompt || routeData?.weights) open()
  if (typeof routeData?.prompt === 'string') state.prompt = routeData.prompt
  if (train) {
    banner.querySelector('h1').insertAdjacentHTML('afterbegin', badge('train'))
    banner.querySelector('p').textContent =
      'Teach a style from your pictures or clips, then use it to create new work on a compatible computer or with a paid fal account.'
    const how = document.createElement('button')
    how.className = 'learnTraining'
    how.textContent = 'Learn more'
    const guide = document.createElement('dialog')
    guide.innerHTML = `<h2>Prepare a style</h2>
      <p>Choose 3–30 examples you have permission to use. Pick different subjects in the same style. Use up to 10 MB of pictures or 125 MB of MP4 or MOV clips.</p>
      <p>Give the style a unique word and describe each example, such as a blue teapot in morning light. You can save a version here or export your examples and captions together.</p>
      <p>To train locally, open the local app and choose a picture or video model. Check the memory and disk requirements before installing it. Keep the local app open until the job finishes.</p>
      <p>For hosted training, connect your fal account and review the upload. Charges apply after confirmation. Find the finished style in Recent jobs to make a picture or clip.</p>
      <button>Close</button>`
    guide.querySelector('button').onclick = () => guide.close()
    banner.append(guide)
    how.onclick = () => guide.showModal()
    const actions = document.createElement('div')
    actions.className = 'trainActions'
    actions.append($('composeMedia'), how)
    banner.append(actions)
    form.replaceChildren()
    return import('./training.js').then(({ training }) => {
      if (!signal.aborted) return training({
        ...ctx, form, open, dataURL,
      })
    })
  }
  $('pairMedia').onclick = () => runner.pair('fal')
  const field = (name) => form.elements.namedItem(name)
  if (clip && !face) {
    const choice = imagineChoice(ctx, 'video', 'Open in ImagineArt', () => ({
      prompt: form.querySelector('textarea').value, source: image ? state.source : undefined,
      ratio: field('ratio').value, seconds: (+field('frames').value - 1) / 16,
    }))
    form.prepend(choice)
    const fal = form.querySelector('b')
    fal.textContent = 'fal · ' + model
    form.querySelector('small').textContent =
      'Open ImagineArt with this draft or review a Wan request below. Each service needs its own paid key. Only confirmed requests send files and settings. Provider rates apply.'
  }
  if (face) open()
  const transfer = face && bindTransfer({ id, form, signal, dataURL, toast, assets })
  if (prompt) {
    const box = form.querySelector('textarea')
    box.placeholder = example
    box.value = state.prompt || ''
    $('mediaExample').onclick = () => {
      box.value = example
      box.dispatchEvent(new Event('input', { bubbles: true }))
      box.focus()
    }
    box.oninput = () => (state.prompt = box.value)
  }
  const direction = clip && !face && mountPaidDirection({
    prompt: form.querySelector('textarea'), db, signal, getFrame: () => image && state.source, image,
  })
  if (image) {
    const choose = (source) => {
      state.source = source
      $('mediaThumb').src = source
      $('mediaThumb').hidden = false
    }
    $('mediaAsset').onclick = () => assets(choose)
    $('mediaUpload').onclick = () => upload(choose)
    if (guide) $('mediaSample').onclick = () => choose(teapot)
    if (clip && routeData?.frame) {
      state.source = routeData.frame
      field('ratio').value = routeData.ratio
      const nearest = [3, 5, 8, 10].reduce((a, b) =>
        Math.abs(b - routeData.seconds) < Math.abs(a - routeData.seconds) ? b : a,
      )
      field('frames').value = String(nearest * 16 + 1)
    }
    if (src || state.source) {
      open()
      choose(src || state.source)
    }
  }
  const remember = providerHistory(ctx, { clip, transfer, heading, dataURL })
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (!runner.hostedReady('fal')) return runner.pair('fal')
    const button = form.querySelector('[type=submit]')
    if (button.disabled) return
    button.disabled = form.inert = true
    form.setAttribute('aria-busy', 'true')
    let sending = false
    try {
      const session = guide && runner.mediaSession()
      const request = {
        kind: id,
        action: 'submit',
        prompt: prompt ? state.prompt?.trim() : undefined,
        ratio: field('ratio')?.value,
        voice: field('voice')?.value,
        path: field('path')?.value,
      }
      if (direction) request.prompt = direction.resolve(request.prompt)
      if (id === 'speech') {
        if (!/[a-z0-9]/i.test(request.prompt || '')) throw Error('Enter English words or numbers.')
        request.speed = +field('speed').value
      }
      if (id === 'remove') request.cutout = field('cutout').value
      if (id === 'mesh' && field('texture').value !== '1024') request.texture = +field('texture').value
      if (clip && !face)
        Object.assign(request, {
          frames: +field('frames').value,
          resolution: field('resolution').value,
        })
      if (face) Object.assign(request, await transfer.read())
      if (image) {
        if (!state.source) throw Error('Choose a reference image.')
        const file = await pictureFile(state.source, { signal })
        if (file.size > 11000000) throw Error('Use an image under 11 MB.')
        if (guide) {
          if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw Error('Use a PNG, JPEG or WebP picture.')
          const bitmap = await createImageBitmap(file).catch(() => { throw Error('Choose a readable picture.') })
          bitmap.close()
        }
        request.source = await dataURL(file)
      }
      let review
      if (guide) {
        const characters = id === 'speech' ? Array.from(request.prompt).length : null
        const settings = id === 'speech'
          ? field('voice').selectedOptions[0].text + ' · ' + request.speed + '× speed · ' + characters + ' characters'
          : id === 'mesh' ? field('texture').value + ' px texture'
          : field('cutout').selectedOptions[0].text + ' · Transparent PNG'
        let rate = 'The exact fee is unknown. Check pricing on fal.'
        if (session.pricing) {
          button.textContent = 'Checking price…'
          signal.throwIfAborted()
          request.price = await session.send({ action: 'rate', kind: id })
          rate = priceForReview(request.price, characters)
        }
        review = settings + '\n' + rate
      }
      if (
        signal.aborted ||
        !confirm(
          'Send ' +
            (face
              ? 'your video and selected files'
              : image
                ? 'this image and settings'
                : 'your text and settings') +
            ' to fal for ' +
            heading +
            ' using ' +
            model +
            '? This is a paid request. ' + (review
              ? '\n' + review + '\nConfirm you have permission to send this ' + (image ? 'picture.' : 'text.')
              : 'The exact fee is unknown.'),
        )
      )
        return
      sending = true
      const job = await (session ? session.send : runner.media)({ ...request, confirmed: true })
      sending = false
      const requestId = receiptId(job)
      toast('Submitted · ' + requestId)
      await remember({
        requestId, status: 'Submitted', startedAt: Date.now(),
        ...(review && { model, review }),
        ...(face && { keepSound: request.keepSound }),
        ...(direction && { direction: direction.snapshot() }),
      })
    } catch (e) {
      toast(e.message + (sending ? ' Check your fal history before trying again.' : ''))
    } finally {
      if (guide) button.textContent = 'Review request →'
      button.disabled = form.inert = false
      form.removeAttribute('aria-busy')
    }
  }
}

export async function agent({
  screen,
  ico,
  $,
  runner,
  db,
  signal,
  toast,
  sendPrompt,
  assets,
  upload,
  state,
  routeData,
  openTool,
  keep,
  save,
  openAsset,
  openVideo,
  storeFiles,
  allFiles,
}) {
  screen.innerHTML = `<div class="agentView">
  <div id="conversation"></div>
  <div class="composer">
  <button id="activeAssistant" hidden></button>
  <div id="agentPhoto" hidden><img alt="Attached picture"><small></small><button id="agentDetach" aria-label="Remove picture">×</button></div>
  <textarea id="brief" rows="2" maxlength="2000" aria-label="Agent brief" placeholder="Describe a subject, mood or shot…"></textarea>
  <div class="row agentTools">
    <button id="agentAdd" title="Attach a picture or change response length" aria-controls="agentOptions" aria-expanded="false">${ico(Plus)}</button>
    <button id="agentHubOpen" title="Assistant tools and context" aria-haspopup="dialog">${ico(Bot)}</button>
    <span class="space"></span><button id="agentConnect" title="Connect Ollama">${ico(Cable)}</button>
    <select aria-label="Chat model" id="agentModel"><option value="${writerId}">${writerLabel}</option></select>
    <button id="agentDictate" title="Dictate request" aria-pressed="false">${ico(Mic)}</button>
    <button id="askAgent" class="primary" title="Send">${ico(ArrowUp)}</button>
    <button id="stopAgent" hidden>Stop</button>
  </div>
  <section id="agentOptions" hidden>
    <div class="row"><button id="agentAssets">Select asset</button><button id="agentFile">Add a picture</button>
    <select id="agentLength" aria-label="Draft length"><option value="64">Brief</option><option selected value="128">Standard</option><option value="256">Longer</option></select></div>
    <div class="row" id="localInputActions">
      <button id="agentBots">Bots</button>
      <button id="agentListen">Dictate locally</button><button id="agentAudio">Audio file</button>
      <input type="file" accept="audio/*" id="agentRecording" hidden>
      <button id="agentRecognize" hidden>Identify picture</button>
    </div>
    <small>Local English dictation (43 MB, up to 30 seconds) and picture recognition (7 MB) download on first use. Both run here.</small>
    <div class="row" id="agentReading" hidden><small role="status"></small><button id="agentInputStop">Cancel</button></div>
    <small>Local drafts use picture proportions, colors and any labels you choose to add. Ollama receives the picture with your request and needs a vision model. Attach only images you have permission to share.</small>
  </section>
  <div id="agentStatus" role="status" hidden></div>
  <dialog id="writerStart"><form method="dialog"><h2>Write on this device</h2>
  <p>SmolLM2 writes short English drafts. First use downloads 367 MB from Hugging Face if the files are missing. Your request stays in this browser.</p>
  <p>Check the result for mistakes before using it.</p>
  <div class="row"><button value="cancel">Cancel</button><button value="start" class="primary">Use local writer</button></div>
  </form></dialog>
  <div class="row" id="chatActions" hidden><button id="resetDialog">Clear chat</button><button id="agentImage">Use in Image</button><button id="agentFilm">Use in Video</button></div></div>
  <section class="agentTemplates"><div class="agentFilters"></div><div class="templateGrid"></div></section></div>`
  const brief = $('brief')
  const inputs = chatInputs({ $, brief, assets, upload, signal, toast, state })
  brief.value = state.draft = routeData?.brief ?? state.draft ?? ''
  brief.oninput = () => (state.draft = brief.value)
  let threads = []
  let current
  let history = []
  let follow = () => {}
  // The last chat used comes first. Chats saved before they had a time keep their order.
  const recent = (rows) => rows.toSorted((a, b) => (b.updated || 0) - (a.updated || 0))
  const chats = sharedRecords('agent-chats-v2', db, (rows, _remote, before) => {
    threads = recent(reuseRecords(threads, mergeRecords(rows, before, threads)))
    const shown = current
    if (shown) {
      // Another tab may have continued the open chat, or cleared it.
      current = threads.find((t) => t.id === shown.id)
      state.id = current?.id ?? null
      history = current?.messages || []
    }
    follow(current !== shown)
  })
  signal.addEventListener('abort', chats.stop, { once: true })
  const [legacy] = await Promise.all([get('conversation', db), chats.load()])
  if (signal.aborted) return
  // Two tabs that open the old conversation give it the same id, so it is kept once.
  if (!threads.length && legacy?.length) threads = [{ id: 'conversation', messages: legacy }]
  async function saveChats() {
    await chats.save(threads, [], recent)
    if (legacy) await del('conversation', db)
  }
  current =
    routeData?.brief || state.id === null
      ? undefined
      : threads.find((t) => t.id === state.id) || threads[0]
  state.id = current?.id ?? null
  history = current?.messages || []
  function showTemplates(category = 'All') {
    const grid = screen.querySelector('.templateGrid')
    grid.replaceChildren()
    const columns = Array.from({ length: 4 }, () => document.createElement('div'))
    let index = 0
    for (const b of screen.querySelectorAll('.agentFilters button'))
      b.setAttribute('aria-pressed', b.textContent === category)
    concepts.forEach(([label, index, text], i) => {
      if (category !== 'All' && categories[i] !== category) return
      const card = document.createElement('button')
      card.innerHTML =
        '<img alt="" loading="lazy" src="' +
        photos[index] +
        '"><b>' +
        label +
        '</b><small>' +
        categories[i] +
        ' ↗</small>'
      card.onclick = () => {
        const cover = $('conversation').querySelector('img')
        if (cover) cover.src = photos[index]
        brief.value = state.draft = text
        brief.focus()
        brief.scrollIntoView({ block: 'center' })
      }
      const column = index++ % columns.length
      card.title = label
      card.className = (column + columns[column].childElementCount) % 4 === 1 ? 'wide' : 'tall'
      columns[column].append(card)
    })
    grid.append(...columns.filter((column) => column.childElementCount))
  }
  const groupIcons = {
    All: Grid2X2,
    Campaigns: Megaphone,
    'Field notes': Smartphone,
    'Color studies': Palette,
    'Shot lists': Film,
    Lessons: Presentation,
  }
  for (const [label, icon] of Object.entries(groupIcons)) {
    const b = document.createElement('button')
    b.innerHTML = ico(icon) + label
    b.onclick = () => showTemplates(label)
    screen.querySelector('.agentFilters').append(b)
  }
  showTemplates()
  function switchChat(item) {
    inputs.clear()
    $('agentStatus').hidden = true
    current = item
    state.id = item?.id ?? null
    history = item?.messages || []
    brief.value = state.draft = ''
    draw()
    if (matchMedia('(max-width:800px)').matches && !document.body.classList.contains('collapsed'))
      $('collapse').click()
    brief.focus()
  }
  function navigation() {
    const menu = $('agentThreads')
    menu.replaceChildren()
    const add = document.createElement('button')
    add.textContent = '+ New chat'
    add.onclick = () => switchChat()
    menu.append(add)
    const caption = document.createElement('p')
    caption.textContent = 'Saved in this browser'
    menu.append(caption)
    for (const item of threads) {
      const button = document.createElement('button')
      button.textContent =
        item.messages.find((m) => m.role === 'user')?.content.slice(0, 70) || 'Chat'
      button.setAttribute('aria-pressed', String(item === current))
      button.onclick = () => switchChat(item)
      menu.append(button)
    }
  }
  function draw() {
    const list = $('conversation')
    list.replaceChildren()
    for (const m of history) {
      const row = document.createElement('div')
      row.className = 'studioPanel ' + m.role
      row.textContent = m.content
      if (m.photo?.image?.startsWith('data:image/jpeg;base64,')) {
        const picture = new Image()
        picture.src = m.photo.image
        picture.alt = 'Reference picture'
        row.prepend(picture)
      }
      list.append(row)
    }
    if (!history.length) {
      const cover = new Image()
      cover.alt = ''
      cover.src = photos[1]
      const title = document.createElement('h2')
      title.textContent = 'Plan the first shot of your story.'
      list.append(cover, title)
    }
    screen.querySelector('.agentView').classList.toggle('empty', !history.length)
    screen.querySelector('.agentTemplates').hidden = !!history.length
    $('chatActions').hidden = !history.length
    navigation()
    $('agentFilm').disabled = $('agentImage').disabled = history.at(-1)?.role !== 'assistant'
  }
  const { assistantHub } = await import('./agent-hub.js')
  if (signal.aborted) return
  const hub = await assistantHub({ $, screen, signal, db, runner, save, keep, openAsset, openVideo, openTool, storeFiles, allFiles,
    toast, brief, inputs, currentDraft: () => history.at(-1)?.content || '' })
  if (signal.aborted) return
  draw()
  const addWriters = () => {
    for (const id of runner.writers?.() ?? []) {
      if (!$('agentModel').querySelector('option[value="api-' + id + '"]'))
        $('agentModel').add(new Option((id === 'openai' ? 'OpenAI' : 'OpenRouter') + ' · paid', 'api-' + id))
    }
  }
  addWriters()
  $('agentModel').onfocus = addWriters
  $('agentConnect').onclick = async () => {
    if (!runner.connected()) return runner.pair('comfyui')
    try {
      const { models } = await runner.agent({})
      if (signal.aborted) return
      $('agentModel').replaceChildren(
        ...models.map((model) => new Option(model, model)),
        new Option(writerLabel, writerId),
      )
      addWriters()
      $('agentModel').onchange()
      if (!models.length) toast('Install a local chat model in Ollama.')
    } catch (e) {
      toast(e.message)
    }
  }
  $('agentFilm').onclick = () => openTool('film', { prompt: history.at(-1).content.slice(0, 2000) })
  $('agentImage').onclick = () =>
    sendPrompt(history.at(-1).content.slice(0, 2000), history.at(-2)?.photo?.image)
  $('resetDialog').onclick = async () => {
    threads = threads.filter((item) => item !== current)
    switchChat()
    await saveChats().catch(() => toast('Could not remove the stored chat.'))
  }
  let active
  const live = $('agentStatus')
  const say = (message) => {
    if (signal.aborted) return
    live.hidden = !message
    live.textContent = message
  }
  follow = (changed) => {
    if (signal.aborted) return
    if (!changed) return navigation()
    draw()
    // The buttons of a finished chat stay off while this tab waits for a reply.
    if (active) $('agentFilm').disabled = $('agentImage').disabled = true
  }
  $('agentModel').onchange = () => {
    say('')
  }
  $('stopAgent').onclick = () => active?.abort()
  $('askAgent').onclick = async () => {
    if (active) return
    const model = $('agentModel').value,
      local = model === writerId,
      hosted = model.startsWith('api-') && runner.writers?.().includes(model.slice(4)),
      content = brief.value.trim()
    if (!content) return toast('Describe your idea first.')
    if (!model) return $('agentConnect').click()
    inputs.stop()
    const photo = inputs.photo()
    if (hosted && photo) return toast('Choose a local model for photos or remove the attachment.')
    if (hosted && !confirm('Send recent conversation text and brief context to ' + model.slice(4) + ' for a paid draft?')) return
    const rows = Array.from(
      screen.querySelectorAll(
        '.agentTools, #agentOptions, #agentPhoto, #chatActions, .agentTemplates',
      ),
    )
    const threadsMenu = $('agentThreads')
    const request = new AbortController()
    active = request
    const abort = AbortSignal.any([signal, request.signal])
    function busy(value) {
      $('activeAssistant').disabled = threadsMenu.inert = brief.disabled = value
      $('askAgent').hidden = value
      $('stopAgent').hidden = !value
      for (const row of rows)
        for (const item of row.querySelectorAll('button, select')) {
          if (item.id !== 'stopAgent') item.disabled = value
        }
    }
    busy(true)
    try {
      if (local && !state.writerReady && !(await writerApproval($('writerStart'), abort))) return
      abort.throwIfAborted()
      const scope = await hub.prepare(content)
      abort.throwIfAborted()
      const maxTokens = scope.effort || +$('agentLength').value
      const user = { role: 'user', content, ...(photo && { photo }) }
      const messages = [...history, user].slice(-15).map((entry) => ({
        role: entry.role,
        content: (entry === user ? scope.content : entry.content) + (entry.photo ? '\nReference: ' + entry.photo.text : ''),
      }))
      let text
      if (local) {
        say('Preparing writer…')
        text = await draftText({
          messages,
          signal: abort,
          maxTokens,
          localFiles: runner.launched(),
          onProgress: (percent, label) =>
            say(percent < 100 ? label + ' · ' + percent + '%' : label),
        })
        state.writerReady = true
      } else if (hosted) {
        say('Writing your draft…')
        text = (await runner.agent({ writer: model.slice(4), approved: true, messages, maxTokens }, abort)).text
      } else {
        say('Waiting for Ollama…')
        if (photo) messages.at(-1).images = [photo.image.split(',')[1]]
        text = (await runner.agent({ model, messages, maxTokens }, abort)).text
      }
      abort.throwIfAborted()
      if (!text?.trim()) throw Error('No draft came back. Try sending your request again.')
      history = [...history, user, { role: 'assistant', content: text }]
      state.draft = brief.value = ''
      inputs.clear()
      const rest = threads.filter((item) => item !== current)
      current = { id: current?.id || crypto.randomUUID(), messages: history, updated: Date.now() }
      state.id = current.id
      threads = [current, ...rest]
      draw()
      say('')
      brief.scrollIntoView({ block: 'nearest' })
      await Promise.all([saveChats(), hub.complete(scope, text)]).catch(() => say('Storage is full. Copy your draft before leaving.'))
    } catch (e) {
      if (signal.aborted) return
      say(request.signal.aborted ? 'Stopped. Edit the request or send it again.' : e.message)
    } finally {
      active = undefined
      if (!signal.aborted) busy(false)
    }
  }
}
