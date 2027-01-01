import { ArrowLeft, ArrowRight } from 'lucide'
import { surface } from './references.js'
import { printFrame } from './live-frame.js'
import { examples } from './gallery.js'
import { discover } from './discover.js'
import { photos, teapot } from '../photos.js'

// Peak levels of the bundled Kokoro voiceover (docs/runs/speech/output.wav).
// Display the recording without fetching audio on the homepage.
const voicePeaks = [
  4,4,4,63,67,51,50,51,41,38,33,28,50,60,4,16,64,47,30,42,72,61,54,47,41,42,21,8,4,4,4,4,
  4,4,4,4,4,94,44,53,43,37,29,4,51,16,57,50,52,48,37,44,50,47,31,39,22,35,6,18,4,4,4,4,
]
const poppies = new URL('../../docs/runs/subject/output.png', import.meta.url).href
const wave = '<span class="voicePeaks">' +
  voicePeaks.map(height => '<i style="height:' + height + '%"></i>').join('') + '</span>'
function toolPreview(id, picture) {
  const image = src => '<img loading="lazy" src="' + src + '" alt="">'
  switch (id) {
    case 'audio':
      return wave
    case 'lipsync':
      return image(picture) + wave
    case 'recast':
      return image(picture) + image(photos[12])
    case 'enhancer':
    case 'video-enhancer':
    case 'realtime':
      return image(picture) + image(picture)
    case 'nodes':
      return image(poppies) + '<i></i>' + image(poppies)
    case 'motion':
      return image(picture) + '<em>Drift</em>'
    case 'video-editor':
      return image(picture) + '<span class="clipStrip">' + image(picture).repeat(4) + '</span>'
    case 'vectorize':
      return image(poppies) + '<em>SVG</em>'
    case '3d':
      return image(poppies)
    default:
      return image(picture)
  }
}

export function home({
  screen,
  runner,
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
    ['Realtime', 'realtime', photos[12], 'Open Realtime'],
    ['Video sequence', 'video', [photos[0], photos[4], photos[6]], 'Try the sequence'],
    ['Ad layouts', 'ads', teapot, 'Make an ad'],
    ['Edit a region', 'retouch', photos[2], 'Retouch this photo'],
    ['Photo boards', 'moodboards', [photos[8], photos[9], photos[13]], 'Browse boards'],
  ]
  function galleryLinks(entries) {
    return entries
      .map(([id, picture]) =>
        link(id, '<span class="toolPreview" aria-hidden="true">' + toolPreview(id, picture) +
          '</span><b>' + badge(id) + label(id) + '</b>'),
      )
      .join('')
  }
  screen.innerHTML =
    '<div class="welcome"><img class="mobileWordmark" alt="OpenKrea" src="' +
    new URL('../../docs/brand/logo-on-dark.svg', import.meta.url).href +
    '"><div class="banner" id="hero"></div><section id="agentSpotlight"></section><div class="shortcuts">' +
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
    '<p>Make pictures, videos and voiceovers in a free studio licensed under Apache 2.0. You only pay when you choose an online model, at the price that service lists.</p>' +
    '<div class="row"><a href="https://github.com/imagine-art/OpenKrea" target="_blank" rel="noopener noreferrer">View on GitHub ↗</a><a href="#rates">Compare rates</a></div></section>' +
    '<section id="spotlight"></section><div id="discovery"></div><h2>Reference pictures</h2><form class="homeSearch"><input type="search" id="homeGallery" placeholder="Find by title" aria-label="Find by title"><button type="button" id="homeVisual">Match colors</button>' +
    '<a href="#feed">Community</a>' +
    nav('moodboards') +
    '</form><div id="homeFeed"></div><button id="galleryMore">Browse photo boards →</button><h2>Explore tools</h2><div class="gallery">' +
    galleryLinks([
      ['image', photos[10]],
      ['video', photos[4]],
      ['enhancer', photos[1]],
      ['edit', photos[2]],
      ['motion', photos[6]],
      ['ads', teapot],
      ['realtime', photos[12]],
      ['nodes'],
    ]) +
    '</div><h2>Post-production</h2><div class="gallery">' +
    galleryLinks([
      ['video-editor', photos[3]],
      ['video-enhancer', photos[7]],
      ['audio'],
      ['lipsync', photos[12]],
      ['recast', photos[10]],
      ['motion-transfer', photos[13]],
      ['ad-studio', teapot],
      ['vectorize'],
      ['3d'],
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
  const hero = $('hero')
  hero.innerHTML =
    '<div class="lookPreview"></div>' +
    '<div class="lookTitle" aria-live="polite"></div>' +
    '<button id="firstProject" type="button">Try a guided photo edit</button>' +
    '<div id="arrows"><button title="Previous" aria-label="Previous tool">' +
    ico(ArrowLeft) +
    '</button><button title="Next" aria-label="Next tool">' +
    ico(ArrowRight) +
    '</button></div>'
  $('firstProject').onclick = () => openTool('edit', { firstProject: true })
  const preview = hero.querySelector('.lookPreview')
  const caption = hero.querySelector('.lookTitle')

  // Use the Realtime canvas renderer for the comparison, without changing a saved project.
  function compare() {
    const photo = preview.querySelector('img')
    const plate = document.createElement('canvas')
    const range = document.createElement('input')
    range.type = 'range'
    range.min = '5'
    range.max = '95'
    range.value = '46'
    range.setAttribute('aria-label', 'Compare original and cyanotype')
    const setSplit = () => {
      preview.style.setProperty('--split', range.value + '%')
      range.setAttribute('aria-valuetext', range.value + '% original')
    }
    range.oninput = setSplit
    setSplit()
    photo.decode().then(() => {
      if (signal.aborted || !preview.contains(photo)) return
      const edge = Math.min(1280, photo.naturalWidth, photo.naturalHeight)
      // The banner sizes its image in CSS. Sample the source at its natural resolution.
      const frame = surface(edge, edge)
      const left = (photo.naturalWidth - edge) / 2
      const top = (photo.naturalHeight - edge) / 2
      frame.getContext('2d').drawImage(photo, left, top, edge, edge, 0, 0, edge, edge)
      printFrame(frame, plate, '1:1', edge, 'Cyanotype', 1)
      const handle = document.createElement('span')
      handle.className = 'lookDivider'
      handle.setAttribute('aria-hidden', 'true')
      preview.replaceChildren(frame, plate, handle, range)
    }).catch(() => {
      // The original photo and tool link remain usable if the preview cannot be drawn.
    })
  }
  function slide(index) {
    cycle = state.cycle = (index + slides.length) % slides.length
    const [title, id, pic, action] = slides[cycle]
    preview.dataset.preview = id
    preview.innerHTML = (Array.isArray(pic) ? pic : [pic])
      .map(src => '<img alt="" fetchpriority="high" src="' + src + '">').join('')
    if (id === 'realtime') compare()
    if (id === 'ads') preview.insertAdjacentHTML('beforeend', '<b aria-hidden="true">Tea time.</b>')
    caption.innerHTML =
      '<p class="studioIntro">Free &amp; open source</p><h1>' + title + '</h1>' +
      '<div class="lookActions">' + link(id, action) +
      '<button id="sfSetup" type="button" aria-haspopup="dialog">Set up AI</button></div>'
    $('sfSetup').onclick = () => runner.pair()
    if (id === 'video' || id === 'retouch') {
      caption.querySelector('a').onclick = e => {
        if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return
        e.preventDefault()
        e.stopPropagation()
        if (id === 'video') openTool('video', { frames: pic, name: 'Across the valley' })
        else openAsset('retouch', pic)
      }
    }
  }
  $('arrows').firstChild.onclick = () => slide(cycle - 1)
  $('arrows').lastChild.onclick = () => slide(cycle + 1)
  slide(cycle)
}
