import { ChevronDown, Image as Picture, Plus, Globe } from 'lucide'
import { photos } from '../photos.js'
import { catalog } from './discover.js'
import { localVideo } from './local-video.js'
import { imagineChoice } from './video-provider.js'
import { option } from './controls.js'
import { drawLines, fitLines } from './text-lines.js'
import { chooseProject, listProjects } from './saved-projects.js'
const info = {
  enhancer: ['Upscale images and adjust contrast, saturation and detail in your browser.', 12],
  video: ['Animate an image into a video with camera moves and timing controls.', 4],
  ads: ['Create a campaign image with your product, headline and brand colors.', 14],
}
function slider(id, label, value, min, max) {
  return (
    '<label>' +
    label +
    '<input type="range" id="' +
    id +
    '" min="' +
    min +
    '" max="' +
    max +
    '" value="' +
    value +
    '"></label>'
  )
}
export function assetEditor(context) {
  const {
    screen,
    $,
    src,
    id,
    ico,
    badge,
    label,
    openAsset,
    openTool,
    routeData,
    assets,
    upload,
    toast,
    save,
    place,
    go,
    keep,
    signal,
    state,
    db,
  } = context
  if (id === 'motion' && !src)
    return import('./motion-templates.js').then(({ motionStart }) =>
      signal.aborted ? undefined : motionStart(context),
    )
  if (id === 'edit')
    return import('./photo-editor.js').then(({ photoEditor }) =>
      signal.aborted ? undefined : photoEditor(context),
    )
  if (id === 'video' && (routeData?.frames || routeData?.restore || routeData?.resume))
    return import('./sequence.js').then((module) =>
      signal.aborted ? undefined : module.sequence(context),
    )
  const kit = id === 'ads' ? routeData?.kit : null
  if (id === 'enhancer') {
    const source = src || routeData?.image
    return import('./enhancer.js').then(({ enhancer, startEnhancer }) => {
      if (signal.aborted) return
      if (source) return enhancer(context, source)
      landing(id)
      return startEnhancer(context, photos[info.enhancer[1]])
    })
  }
  if (src || kit?.image) return editor(id, src || kit.image)
  landing(id)
  function landing(id) {
    const [caption, pic] = info[id]
    const choose = (src) => openAsset(id, src)
    if (id === 'ads') {
      screen.innerHTML = `<section class="campaignStart">
        <h1>${badge('ads')}${label('ads')}</h1>
        <p>Build a campaign from your website or a product photo.</p>
        <div class="campaignChoices">
          <button id="brandWebsite">${ico(Globe)}Import from website</button>
          <button id="savedAsset">${ico(Picture)}Select asset</button>
        </div>
        <button id="openKit">Set up a brand kit manually</button>
        <div class="row"><button id="uploadPhoto">Upload product</button><button id="adCutout">Cut out a subject</button></div>
      </section>`
      $('brandWebsite').onclick = () => openTool('ad-studio', { importBrand: true })
      $('savedAsset').onclick = () => assets(choose)
      $('uploadPhoto').onclick = () => upload(choose)
      $('openKit').onclick = () => go('ad-studio')
      $('adCutout').onclick = () => go('remove')
      return
    }
    screen.innerHTML =
      '<div class="modelbar"><button id="samplePick"><span>Source</span> Browser ' +
      ico(ChevronDown) +
      '</button></div><div class="landing"><div class="intro ' +
      (id === 'enhancer' ? 'enhance-photo' : '') +
      '"><img src="' +
      photos[pic] +
      '"><h1>' +
      badge(id) +
      label(id) +
      '</h1><p>' +
      caption +
      '</p><div class="row"><button id="uploadPhoto">' +
      ico(Plus) +
      'Upload</button><button id="savedAsset">' +
      ico(Picture) +
      'Select asset</button></div><small>PNG, JPEG or WebP · 25 MB</small></div></div>'
    const routes = {
      video: ['film', 'animate', 'video-editor', 'lipsync'],
      enhancer: ['video-enhancer', 'vectorize'],
    }
    const nav = document.createElement('div')
    nav.className = 'relatedTools'
    for (const tool of routes[id]) {
      const btn = document.createElement('button')
      btn.textContent = label(tool) + ' ↗'
      btn.onclick = () => go(tool)
      nav.append(btn)
    }
    screen.querySelector('.intro').append(nav)
    $('samplePick').onclick = $('savedAsset').onclick = () => assets(choose)
    $('uploadPhoto').onclick = () => upload(choose)
    if (id === 'enhancer') {
      $('samplePick').innerHTML = '<span>Model</span> Browser · RDN ' + ico(ChevronDown)
      const models = document.createElement('dialog')
      models.className = 'videoModels'
      models.innerHTML =
        '<div class="row"><h2>Enhance</h2><span class="space"></span><button aria-label="Close model selector">×</button></div><button>Resize and sharpen · Browser</button><button>AI upscale 2× · RDN</button><button>Creative details · ComfyUI</button><button>Video Enhancer</button>'
      const [close, resize, rdn, details, video] = models.querySelectorAll('button')
      close.onclick = () => models.close()
      resize.onclick = () => {
        models.close()
        assets(choose)
      }
      for (const [b, mode] of [
        [rdn, 'rdn'],
        [details, 'details'],
      ])
        b.onclick = () => {
          models.close()
          assets((image) => openTool('enhancer', { image, mode }))
        }
      video.onclick = () => go('video-enhancer')
      screen.append(models)
      $('samplePick').onclick = () => models.showModal()
    }
    if (id === 'video') {
      const trigger = $('samplePick')
      const textVideo = context.textVideo
      trigger.innerHTML =
        '<span>Model</span> ' +
        (textVideo ? 'Wan 2.1 VACE' : 'Camera motion') +
        ' ' +
        ico(ChevronDown)
      const menu = document.createElement('dialog')
      menu.className = 'videoModels'
      menu.innerHTML =
        '<div class="row"><h2>Make a video</h2><span class="space"></span><button aria-label="Close model selector">×</button></div><button><b>Camera motion</b><small>Browser · Select a still image</small></button>'
      menu.querySelector('button').onclick = () => menu.close()
      menu.lastElementChild.onclick = () => {
        menu.close()
        assets(choose)
      }
      for (const [model, route, host, caption] of catalog.filter(([, route]) =>
        ['film', 'animate', 'recast', 'lipsync'].includes(route),
      )) {
        const entry = document.createElement('button')
        entry.innerHTML = '<b>' + model + '</b><small>' + caption + ' · ' + host + ' · Paid</small>'
        entry.onclick = () => {
          menu.close()
          openTool(route, {
            compose: true,
            prompt: textVideo && route === 'film' ? state.videoPrompt : undefined,
          })
        }
        menu.append(entry)
      }
      screen.append(menu)
      trigger.onclick = () => menu.showModal()
      function connectVideoModels(prompt) {
        localVideo(context, { menu, prompt })
        const openDraft = () => {
          menu.close()
          const { frame, middle, end, seconds, ratio } = state.localClip
          return { source: frame, middle, endImage: end, prompt: prompt.value, seconds: +seconds, ratio }
        }
        const option = imagineChoice(context, 'video', 'ImagineArt video', openDraft)
        menu.firstElementChild.after(option)
        $('localVideo').before(imagineChoice(context, 'video', 'ImagineArt', openDraft))
      }
      const welcome = screen.querySelector('.landing')
      welcome.className = 'videoStudio'
      if (textVideo) {
        welcome.classList.add('filmStudio')
        welcome.innerHTML = `<section class="videoComposer">
          <div class="row"><b>Text to video</b><small>Local Wan · 3–5 seconds · MP4</small></div>
          <div class="row videoPrompt"><textarea aria-label="Video draft" maxlength="2000" placeholder="Describe a scene and its movement…"></textarea>
          <button class="primary" id="localVideo">Local video</button><button id="composeMedia">Paid Wan draft ↗</button></div>
          <div class="row"><button id="filmShots">Animate stills</button><button id="filmEditor">Edit a video</button><small>Review saved fal jobs in Paid Wan draft.</small></div>
        </section>`
        const prompt = welcome.querySelector('textarea')
        prompt.value = state.videoPrompt = routeData?.returnDraft ?? state.videoPrompt ?? ''
        prompt.oninput = () => (state.videoPrompt = prompt.value)
        connectVideoModels(prompt)
        $('composeMedia').onclick = () => openTool('film', { compose: true, prompt: prompt.value })
        $('filmShots').onclick = () => go('video')
        $('filmEditor').onclick = () => go('video-editor')
        return
      }
      const quick = screen.querySelector('.intro .row')
      const videoText = document.createElement('div')
      videoText.className = 'videoStart'
      videoText.innerHTML = `<div class="shotStack"><img alt="" src="${photos[0]}"><img alt="" src="${photos[4]}"><img alt="" src="${photos[6]}"></div>
        <h1>Make a video</h1>
        <p>Set the camera, order your shots and cut between stills.</p>
        <div class="row"><button id="sequenceStart" class="primary">Create sequence</button><button id="sequenceDemo">Try example</button></div>
        <div class="row"><button id="sequenceResume">Continue draft</button><button id="sequenceRestore" hidden>Open saved project</button></div>`
      const panel = document.createElement('section')
      panel.className = 'videoComposer'
      panel.innerHTML = `<div class="row"><b>Camera motion</b><small>One still · Browser</small></div>
        <div class="row videoPrompt"><textarea aria-label="Video draft" maxlength="2000" placeholder="Describe a scene for text to video…"></textarea>
        <button class="primary" id="localVideo">Local video</button><button id="wanDraft">Paid Wan draft ↗</button></div>`
      panel.firstElementChild.append(quick)
      panel.append(nav)
      welcome.replaceChildren(videoText, panel)
      $('sequenceStart').onclick = () => assets((src) => openTool('video', { frames: [src] }))
      $('sequenceDemo').onclick = () =>
        openTool('video', { frames: [photos[0], photos[4], photos[6]], name: 'Across the valley' })
      $('sequenceResume').hidden = !state.sequence
      $('sequenceResume').onclick = () => openTool('video', { resume: true })
      const restore = $('sequenceRestore')
      const unavailable = () => toast('Saved sequences unavailable.')
      restore.onclick = () =>
        chooseProject({
          ...context,
          tool: 'video-sequence-v1',
          title: 'Saved sequences',
          open: (id) => openTool('video', { restore: id }),
          note: toast,
        }).catch(unavailable)
      listProjects(db, 'video-sequence-v1')
        .then((saved) => {
          if (saved.length && !signal.aborted) restore.hidden = false
        })
        .catch(unavailable)
      const prompt = panel.querySelector('textarea')
      prompt.value = state.videoPrompt || ''
      prompt.oninput = () => (state.videoPrompt = prompt.value)
      connectVideoModels(prompt)
      $('wanDraft').onclick = () => openTool('film', { compose: true, prompt: prompt.value })
    }
  }
  async function editor(id, src) {
    const img = new Image()
    img.src = src
    try {
      await img.decode()
    } catch {
      return toast('Could not decode image.')
    }
    if (signal.aborted) return
    const clip = ['motion', 'video'].includes(id),
      text = ['motion', 'ads'].includes(id)
    screen.innerHTML =
      '<div class="editDesk"><div id="picture"><canvas id="result"></canvas><canvas id="before"></canvas></div><section class="properties"><h2>' +
      badge(id) +
      label(id) +
      '</h2><button id="change">Change image</button>' +
      (clip
        ? option('moves', 'Camera', ['Push in', 'Pull back', 'Pan right', 'Pan left']) +
          slider('duration', 'Seconds', 3, 1, 10)
        : '') +
      option('aspect', 'Crop', ['Original', '1:1', '4:5', '9:16', '16:9']) +
      (text
        ? '<input id="headline" placeholder="Headline" value="Into the wild" maxlength="55"><input id="tagline" placeholder="Tagline" value="Explore the collection" maxlength="60"><label>Text color<input type="color" id="letterColor" value="#ffffff"></label>' +
          slider('placement', 'Position', 75, 15, 90)
        : '') +
      slider('light', 'Brightness', 100, 20, 180) +
      slider('contrast', 'Contrast', 100, 20, 180) +
      slider('color', 'Saturation', 100, 0, 200) +
      '<small id="resolutionInfo"></small>' +
      (clip
        ? '<button class="primary" id="record">Export video</button>'
        : '<button class="primary" id="keep">Save to Files</button>') +
      '<button id="exportArt">Download PNG</button><button id="send">Send to Realtime</button></section></div>'
    const c = $('result')
    if (id === 'motion') {
      const studio = document.createElement('button')
      studio.textContent = 'Edit keyframes ↗'
      studio.onclick = () =>
        openTool('motion-studio', {
          image: src,
          headline: $('headline').value,
          tagline: $('tagline').value,
          color: $('letterColor').value,
          seconds: +$('duration').value,
        })
      $('change').after(studio)
    }
    if (clip) {
      const cut = document.createElement('button')
      cut.textContent = 'Build sequence'
      cut.onclick = () => openTool('video', { frames: [src] })
      screen.querySelector('.properties').append(cut)
      const animate = imagineChoice(context, 'video', 'Animate in ImagineArt', () => {
        if ($('record').disabled) throw Error('Finish recording before opening ImagineArt.')
        draw(0)
        const source = c.toDataURL()
        draw(1)
        const ratio = $('aspect').value
        return {
          source, endImage: c.toDataURL(), seconds: +$('duration').value,
          ratio: ratio === 'Original' ? undefined : ratio,
          prompt: $('moves').value + ' with a smooth camera move.',
        }
      })
      $('record').before(animate)
    }
    let mark
    if (kit) {
      $('headline').value = kit.title
      $('tagline').value = kit.cta
      $('letterColor').value = kit.ink
      if (kit.logo) {
        mark = new Image()
        mark.src = kit.logo
        await mark.decode()
        if (signal.aborted) return
      }
    }
    if (id === 'ads') {
      const kitButton = document.createElement('button')
      kitButton.textContent = 'Brand kit with this product'
      kitButton.onclick = () => openAsset('ad-studio', src)
      screen.querySelector('.properties').append(kitButton)
    }
    const ctx = c.getContext('2d')
    $('before').hidden = true
    function draw(t = 0) {
      const ratio = ($('aspect')?.value || 'Original').split(':')
      const ar = ratio.length === 2 ? ratio[0] / ratio[1] : img.width / img.height
      const w = Math.min(img.width, img.height * ar),
        h = w / ar
      const m = Math.min(1, (clip ? 1280 : 4096) / Math.max(w, h))
      const W = Math.max(2, Math.round((w * m) / 2) * 2),
        H = Math.max(2, Math.round((h * m) / 2) * 2)
      if (c.width !== W || c.height !== H) {
        c.width = W
        c.height = H
      }
      const move = $('moves')?.value
      const zoom = !clip
        ? 1
        : move === 'Push in'
          ? 1 + t * 0.25
          : move === 'Pull back'
            ? 1 + (1 - t) * 0.25
            : 1.3
      const x =
        (img.width - w / zoom) * (move === 'Pan right' ? t : move === 'Pan left' ? 1 - t : 0.5)
      const args = [img, x, (img.height - h / zoom) / 2, w / zoom, h / zoom, 0, 0, W, H]
      ctx.save()
      ctx.filter =
        'brightness(' +
        $('light').value +
        '%) contrast(' +
        $('contrast').value +
        '%) saturate(' +
        $('color').value +
        '%)'
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(...args)
      ctx.restore()
      if (text) {
        const family = kit?.font || 'Inter Variable'
        const fit = (id, weight, size, width, max) => fitLines(ctx, $(id).value, {
          width: W * width, size: W * size, max, font: (px) => weight + ' ' + px + 'px "' + family + '", sans-serif',
        })
        const headline = fit('headline', 650, 0.083, 0.83, 3)
        const tagline = fit('tagline', 450, 0.033, 0.82, 2)
        // Extra headline lines go up from the chosen position and extra tagline lines go down.
        // Move the block only if those lines would leave the picture or cover the brand.
        const gap = Math.min(H * 0.07, W * 0.06)
        const edge = Math.min(W, H)
        let y = (H * +$('placement').value) / 100
        const lowest = Math.max(y + gap, H - edge * 0.04)
        const highest = Math.min(y, (kit ? edge * 0.2 + W * 0.09 : edge * 0.03 + W * 0.083))
        y = Math.max(highest + headline.height, Math.min(y, lowest - gap - tagline.height))
        const top = y - headline.height
        const x = W * 0.07 + (clip ? 0.04 * W * t : 0)
        ctx.fillStyle = $('letterColor').value
        ctx.shadowColor = '#0009'
        ctx.shadowBlur = W * 0.016
        if (kit) {
          let left = x
          if (mark) {
            const scale = (edge * 0.13) / Math.max(mark.width, mark.height)
            ctx.drawImage(mark, x, edge * 0.05, mark.width * scale, mark.height * scale)
            left += mark.width * scale + edge * 0.025
          }
          ctx.font = '600 ' + edge * 0.043 + 'px "' + family + '"'
          ctx.fillText(kit.brand, left, edge * 0.13, W - left - x)
          ctx.fillStyle = kit.accent
          ctx.fillRect(x, top - W * 0.09, W * 0.12, edge * 0.009)
          ctx.fillStyle = $('letterColor').value
        }
        drawLines(ctx, headline, x, top)
        drawLines(ctx, tagline, x, y + gap)
        ctx.shadowBlur = 0
      }
      $('resolutionInfo').textContent =
        W +
        ' × ' +
        H +
        (clip
          ? ' · ' + $('duration').value + ' s'
          : ' · Local processing')
    }
    let frame, recorder
    const loop = (ms) => {
      draw(((ms / 1000) % +$('duration').value) / +$('duration').value)
      frame = requestAnimationFrame(loop)
    }
    if (clip) frame = requestAnimationFrame(loop)
    else {
      draw()
      screen.querySelector('.properties').oninput = () => draw()
    }
    signal.addEventListener(
      'abort',
      () => {
        cancelAnimationFrame(frame)
        if (recorder) {
          recorder.onstop = null
          if (recorder.state === 'recording') recorder.stop()
          recorder.stream.getTracks().forEach((t) => t.stop())
        }
      },
      { once: true },
    )
    $('change').onclick = () => assets((src) => openAsset(id, src))
    $('exportArt').onclick = () => c.toBlob((blob) => save(blob, id + '.png'))
    $('send').onclick = () => {
      go('realtime')
      place(c.toDataURL())
    }
    if (!clip)
      $('keep').onclick = () => {
        keep(c.toDataURL(), label(id) + ' · ' + new Date().toLocaleTimeString())
        go('files')
      }
    else
      $('record').onclick = () => {
        if (!window.MediaRecorder || !c.captureStream)
          return toast('This browser does not support recording.')
        cancelAnimationFrame(frame)
        const btn = $('record'),
          chunks = [],
          seconds = +$('duration').value
        btn.disabled = true
        btn.textContent = 'Recording…'
        const stream = c.captureStream(30)
        recorder = new MediaRecorder(stream, { videoBitsPerSecond: 6000000 })
        recorder.ondataavailable = (e) => chunks.push(e.data)
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop())
          save(
            new Blob(chunks, { type: recorder.mimeType }),
            id + (recorder.mimeType.includes('mp4') ? '.mp4' : '.webm'),
          )
          btn.disabled = false
          btn.textContent = 'Export video'
          frame = requestAnimationFrame(loop)
        }
        draw(0)
        recorder.start()
        const start = performance.now()
        const step = (ms) => {
          const t = (ms - start) / 1000 / seconds
          draw(Math.min(1, t))
          if (t >= 1) recorder.stop()
          else frame = requestAnimationFrame(step)
        }
        frame = requestAnimationFrame(step)
      }
  }
}
