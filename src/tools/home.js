import { ArrowLeft, ArrowRight } from 'lucide'
import { examples } from './gallery.js'
import { discover } from './discover.js'
import { photos, teapot } from '../photos.js'

export function home({
  screen,
  $,
  nav,
  link,
  badge,
  label,
  ico,
  state,
  assets,
  openTool,
  openAsset,
  filesReady,
  listFiles,
  signal,
}) {
  let cycle = state.cycle || 0
  const slides = [
    ['Realtime', 'realtime', photos[5]],
    ['Camera motion', 'video', photos[6]],
    ['Ad layouts', 'ads', teapot],
    ['Change region', 'retouch', photos[2]],
    ['Photo boards', 'moodboards', photos[6]],
  ]
  function galleryLinks(entries) {
    return entries
      .map(([id, picture]) =>
        link(id, '<img loading="lazy" src="' + picture + '" alt=""><b>' + badge(id) + label(id) + '</b>'),
      )
      .join('')
  }
  screen.innerHTML =
    '<div class="welcome"><div class="banner" id="hero"></div><section id="agentSpotlight"></section><div class="shortcuts">' +
    ['image', 'video', 'apps', 'ads', 'agent', 'realtime']
      .map((id, i) =>
        link(
          id,
          badge(id) +
            [
              'Create images',
              'Create videos',
              'Workflow apps',
              'Make ads',
              'Creative agent',
              'Realtime',
            ][i],
        ),
      )
      .join('') +
    '</div><section class="openSource"><h2>Free and open source</h2>' +
    '<p>The studio costs nothing, and its code is public under the Apache 2.0 license. You only pay when you choose an online model, at the price that service lists.</p>' +
    '<div class="row"><a href="https://github.com/imagine-art/OpenKrea" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a><a href="#rates">Compare rates</a></div></section>' +
    '<section id="spotlight"></section><div id="discovery"></div><h2>Reference pictures</h2><form class="homeSearch"><input type="search" id="homeGallery" placeholder="Find by title" aria-label="Find by title"><button type="button" id="homeVisual">Match colors</button>' +
    '<a href="#feed">Community</a>' +
    nav('moodboards') +
    '</form><div id="homeFeed"></div><button id="galleryMore">Browse photo boards →</button><h2>Explore tools</h2><div class="gallery">' +
    galleryLinks([
      ['image', photos[10]],
      ['video', photos[4]],
      ['enhancer', photos[12]],
      ['edit', photos[2]],
      ['motion', photos[6]],
      ['ads', teapot],
      ['realtime', photos[13]],
      ['nodes', photos[3]],
    ]) +
    '</div><h2>Post-production</h2><div class="gallery">' +
    galleryLinks([
      ['video-editor', photos[3]],
      ['video-enhancer', photos[7]],
      ['audio', photos[11]],
      ['lipsync', photos[5]],
      ['recast', photos[10]],
      ['motion-transfer', photos[13]],
      ['ad-studio', teapot],
      ['lookbook', photos[8]],
      ['vectorize', photos[2]],
      ['3d', photos[12]],
    ]) +
    '</div></div>'
  discover({ screen, $, ico, openTool, state, assets, signal })
  const features = [
    [
      'Build a video sequence',
      'Pick keyframes, adjust timing and render a clip locally.',
      'Try the sequence editor',
      photos[4],
      () =>
        openTool('video', { frames: [photos[0], photos[4], photos[6]], name: 'Across the valley' }),
    ],
    [
      'Turn a website into a campaign',
      'Review a palette, copy and logo from saved HTML or a public site.',
      'Import brand kit',
      teapot,
      () => openTool('ad-studio', { importBrand: true }),
    ],
    [
      'Create a reusable workflow',
      'Combine prompts, redraws and browser effects.',
      'See workflows',
      photos[9],
      () => openTool('nodes'),
    ],
    [
      'Edit one region',
      'Brush over an area and preview a local change.',
      'Try region editing',
      photos[5],
      () => openAsset('retouch', photos[5]),
    ],
    [
      'Upscale an image',
      'Try the bundled 2× model with a local example.',
      'Open Enhancer',
      photos[1],
      () => openTool('enhancer', { image: photos[1], mode: 'rdn' }),
    ],
  ]
  function feature(index) {
    state.feature = index
    const [name, caption, action, cover, open] = features[index]
    const block = $('spotlight')
    block.style.backgroundImage =
      'linear-gradient(0deg,#000e,transparent 90%),url("' + cover + '")'
    block.innerHTML =
      '<h2>' +
      name +
      '</h2><p>' +
      caption +
      '</p><div class="row"><button class="primary">' +
      action +
      '</button><span class="space"></span><button title="Previous feature">' +
      ico(ArrowLeft) +
      '</button><button title="Next feature">' +
      ico(ArrowRight) +
      '</button></div>'
    const [start, prev, next] = block.querySelectorAll('button')
    start.onclick = open
    prev.onclick = () => feature((index - 1 + features.length) % features.length)
    next.onclick = () => feature((index + 1) % features.length)
  }
  feature(state.feature || 0)
  const feed = $('homeFeed'),
    search = $('homeGallery')
  const modal = document.createElement('dialog')
  modal.className = 'galleryDetails'
  modal.innerHTML =
    '<div class="row"><h2></h2><span class="space"></span><button aria-label="Close image">×</button></div><img alt=""><div class="row"><button>Use in Image</button><button>Change region</button><button>Make video</button><button>Find similar</button></div>'
  screen.append(modal)
  const [close, ...tools] = modal.querySelectorAll('button')
  close.onclick = () => modal.close()
  const show = (item) => {
    modal.querySelector('h2').textContent =
      (examples.includes(item) ? 'Example · ' : 'Files · ') + item.title
    modal.querySelector('img').src = item.src
    tools.forEach(
      (el, i) =>
        (el.onclick = () => {
          modal.close()
          if (i === 2) openTool('video', { frames: [item.src] })
          else openAsset(['image', 'retouch', 'video', 'moodboards'][i], item.src, item.id)
        }),
    )
    modal.showModal()
  }
  function gallery() {
    if (signal.aborted) return
    feed.replaceChildren()
    const term = search.value.trim().toLowerCase()
    const matches = [...listFiles(), ...examples].filter((item) =>
      item.title.toLowerCase().includes(term),
    )
    for (const item of matches.slice(0, 24)) {
      const el = document.createElement('button')
      const image = new Image()
      image.loading = 'lazy'
      image.alt = item.title
      image.src = item.src
      el.append(image)
      const caption = document.createElement('small')
      caption.textContent = examples.includes(item) ? 'Example' : 'Files'
      el.append(caption)
      el.onclick = () => show(item)
      feed.append(el)
    }
    if (!matches.length) feed.textContent = 'No local matches. Try another term.'
  }
  filesReady.then(gallery)
  search.oninput = gallery
  $('galleryMore').onclick = () => openTool('moodboards', { query: search.value })
  $('homeGallery').form.onsubmit = (e) => {
    e.preventDefault()
    openTool('moodboards', { query: $('homeGallery').value })
  }
  $('homeVisual').onclick = () => assets((url) => openAsset('moodboards', url))
  const welcome = '<p class="studioIntro">OpenKrea is a free, open-source studio for making pictures, videos and voiceovers.</p>'
  const tutorial = '<button id="firstProject">Try a guided photo edit</button>'
  const guide = () => openTool('edit', { firstProject: true })
  function slide() {
    state.cycle = cycle
    const [title, id, pic] = slides[cycle]
    $('hero').style.backgroundImage =
      'linear-gradient(0deg,#000c,transparent 80%), url("' + pic + '")'
    $('hero').innerHTML =
      welcome +
      '<h1>' +
      title +
      '</h1>' +
      link(id, 'Open ' + label(id)) +
      tutorial +
      '<div id="arrows"><button title="Previous">' +
      ico(ArrowLeft) +
      '</button><button title="Next">' +
      ico(ArrowRight) +
      '</button></div>'
    $('firstProject').onclick = guide
    $('arrows').firstChild.onclick = () => {
      cycle = (cycle + slides.length - 1) % slides.length
      slide()
    }
    $('arrows').lastChild.onclick = () => {
      cycle = (cycle + 1) % slides.length
      slide()
    }
  }
  // The launch URL leads straight to setup. Home and saved tool links stay browsable.
  if (!location.hash) {
    const hero = $('hero')
    hero.classList.add('firstVisit')
    hero.style.backgroundImage =
      'linear-gradient(0deg,#000d,#0003), url("' + photos[5] + '")'
    hero.innerHTML =
      '<h1>Make your first picture</h1>' +
      welcome +
      '<div class="startChoices"><a href="#image?setup=auto">Use the best model for my computer</a>' +
      '<a href="#image?setup=manual">Choose a model</a></div>' +
      tutorial + '<small>No setup needed for the guided edit</small>'
    $('firstProject').onclick = guide
  } else slide()
}
