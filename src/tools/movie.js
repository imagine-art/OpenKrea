import { videoDetail } from './frame-detail.js'
import { movieProjects } from './movie-projects.js'
import { encodeFrames } from './media-export.js'
import { readMovie, readSound } from './movie-reader.js'
import { timeline, restoreFrames } from './restore-frames.js'
import { restorationControls, readTiming, explainTiming } from './restoration-controls.js'
import { restoreProvider } from './restore-provider.js'
import { get, update } from 'idb-keyval'
import './movie.css'

const shelf = 'video-library-v1'
const maxEdge = 2160
const even = (n) => Math.max(2, Math.round(n / 2) * 2)
export function frameSize(width, height, scale, ratio) {
  const aspect = ratio === 'source' ? width / height : Number(ratio)
  const w = Math.min(width, height * aspect),
    h = w / aspect
  const factor = Math.min(scale, maxEdge / Math.max(w, h))
  return { width: even(w * factor), height: even(h * factor) }
}

function render(source, settings, canvas, time = source.currentTime) {
  const { width, height } = canvas,
    // Keep enhancement on the same backend before and after repeated readbacks.
    ctx = canvas.getContext('2d', { willReadFrequently: settings.detail !== undefined })
  ctx.save()
  ctx.filter = settings.filter
  ctx.imageSmoothingQuality = 'high'

  const sourceW = source.videoWidth ?? source.width
  const sourceH = source.videoHeight ?? source.height
  const w = Math.min(sourceW, (sourceH * width) / height)
  const h = (w * height) / width
  ctx.drawImage(
    source,
    (sourceW - w) / 2,
    (sourceH - h) / 2,
    w,
    h,
    0,
    0,
    width,
    height,
  )

  ctx.restore()
  if (settings.detail) videoDetail(canvas, settings.detail, time, settings.frameRate)
  if (settings.title) {
    ctx.fillStyle = settings.color
    ctx.shadowColor = '#000a'
    ctx.shadowBlur = width * 0.012
    ctx.textAlign = 'center'
    ctx.font = '650 ' + width * 0.05 + 'px "Inter Variable", sans-serif'
    ctx.fillText(settings.title, width / 2, height * 0.86, width * 0.88)
    ctx.shadowBlur = 0
  }
  return canvas
}

export async function convertMovie(file, settings, progress, signal, detail = () => {}) {
  const reader = await readMovie(file, signal)
  try {
    const canvas = Object.assign(document.createElement('canvas'), {
      width: settings.width,
      height: settings.height,
    })
    const audio = await readSound(reader.video, file, settings, signal)
    const clock = timeline(settings)
    const restore = settings.smoothing === 'flow' || (settings.restoration && settings.restoration !== 'none')
      ? restoreFrames(reader, settings, signal, (time, percent) =>
          detail('Cleaning frame at ' + (settings.start + time).toFixed(2) + ' s · ' + percent + '%'))
      : null
    return await encodeFrames({
      canvas,
      signal,
      audio,
      format: settings.format,
      frameRate: settings.frameRate,
      total: clock.total,
      draw: async (time) => {
        const position = clock.position(time)
        const source = restore ? await restore(position) : await reader.seek(settings.start + position.offset)
        render(source, settings, canvas, settings.start + time)
      },
      progress: (percent) => progress(percent / 100),
    })
  } finally {
    reader.close()
  }
}

export function movie(ctx) {
  const { screen, id, db, signal, save, keep, toast, sourceVideo, openTool } = ctx
  const enhance = id === 'video-enhancer'
  screen.innerHTML = `<div class="movieDesk"><div class="movieWelcome"></div>
 <div class="movieTop"><a href="#video">← Video</a><strong>${enhance ? 'Video Enhancer' : 'Video Editor'}</strong><span></span><button data-draft>Save draft</button><a href="#lipsync">Lip sync ↗</a><a href="#recast">Recast ↗</a></div>
 <div class="movieMain">
 <div class="movieWork">
 <input hidden type="file" accept="video/webm,video/mp4,video/quicktime" aria-label="Choose video">
 <video hidden playsinline></video><canvas hidden></canvas>
 <div class="movieCompare"><label><input type="checkbox" data-compare> Compare</label><span hidden>Original <input aria-label="Compare position" type="range" min="0" max="100" value="50"> Edited</span></div>
 <div class="movieTransport" hidden><button data-play>Play</button><button data-prev aria-label="Back one frame">‹</button><button data-next aria-label="Forward one frame">›</button><input type="range" min="0" max="1" step=".01" value="0" aria-label="Playhead"><output></output><button data-still>Save frame</button><button data-edit-frame>Edit frame</button><button data-sequence>Start sequence</button></div>
 <div class="movieTimeline" hidden><button data-in>Set in</button><div><i></i></div><button data-out>Set out</button></div>
 </div>
 <section class="movieProps">
 <h2>Clip</h2><div class="movieSources"><button data-replace>Choose video</button><button data-assets>Files &amp; draft</button></div>
 <select aria-label="Saved video"><option value="">Saved videos</option></select>
 <fieldset disabled><div class="movieHistory"><button>Undo</button><button>Redo</button><button>Reset</button></div>
 <div><label>Start (s)<input name="start" type="number" step=".01" min="0" value="0"></label><label>End (s)<input name="end" type="number" step=".01" min="0"></label></div>
 <label>Frame<select name="ratio"><option value="source">Original</option><option value="1">Square · 1:1</option><option value="1.777777778">Landscape · 16:9</option><option value="0.5625">Portrait · 9:16</option></select></label>
 <label>Resize<select name="scale"><option value="1">1×</option><option value="2" ${enhance ? 'selected' : ''}>2×</option><option value="4">4×</option><option value=".5">½×</option></select></label>
 <small data-size></small>
 ${
   enhance
     ? restorationControls + `<details class="movieDetail"><summary>Frame filters</summary>
   <label>Apply filters<input name="detail" type="checkbox" checked></label>
   <label>Softening<input name="softness" type="range" min="0" max="100" value="0"></label>
   <label>Sharpen<input name="sharpness" type="range" min="0" max="100" value="0"></label>
   <label>Grain<input name="grain" type="range" min="0" max="60" value="0"></label>
   <small>Local filters affect each frame. Higher resolutions take longer to render.</small>
 </details>`
     : ''
 }
 <h2>Adjustments</h2>
 ${['Brightness', 'Contrast', 'Saturation'].map((name, i) => `<label>${name}<input aria-label="${name}" name="${name}" type="range" min="0" max="200" value="${enhance && i === 1 ? 113 : 100}"></label>`).join('')}
 <div><input aria-label="Title" name="title" placeholder="Add a title" maxlength="100"><input aria-label="Title color" type="color" name="color" value="#ffffff"></div>
 <label>Mute audio<input type="checkbox" name="mute"></label>
 <label>Export<select name="format"><option value="webm">WebM · VP9</option><option value="mp4">MP4 · H.264</option></select></label>
 <button data-export class="primary">Render video</button>
 </fieldset>
 <button data-cancel hidden>Cancel render</button>
 <small role="status">Runs on this device. Resizing uses browser interpolation.</small>
 <div class="movieActions" hidden><video data-view-render controls playsinline aria-label="Rendered video"></video><button data-download>Download</button><button data-keep>Save video</button></div>
 </section></div></div>`
  const $ = (s) => screen.querySelector(s),
    canvas = $('canvas'),
    input = $('[type=file]'),
    player = $('[data-view-render]'),
    actions = $('.movieActions'),
    playhead = $('.movieTransport input'),
    saved = $('[aria-label="Saved video"]')
  const field = (name) => $('[name="' + name + '"]')
  let video = $('video'),
    reader,
    file,
    animation,
    rendering,
    result,
    seconds = 0,
    opened = 0,
    pass = 0,
    resultURL,
    latest
  const note = (text) => {
    if (!signal.aborted) {
      $('.movieProps [role=status]').textContent = text
      projects.feedback(text)
    }
  }
  const projects = movieProjects(ctx, {
    upload: () => input.click(),
    redraw: () => invalidate(),
    load,
    snapshot: () => ({ file, time: video.currentTime }),
    note,
  })
  const refresh = async () => {
    const clips = ((await get(shelf, db)) || []).filter((clip) => !clip.deletedAt)
    if (signal.aborted) return
    projects.clips(clips)
    saved.length = 1
    for (const item of clips) saved.add(new Option(item.name, item.id))
    saved.onchange = () => {
      const item = clips.find((c) => c.id === saved.value)
      if (item) load(item.blob)
    }
  }
  if (enhance) restoreProvider(ctx, () => {
    if (!result) return
    const settings = options()
    const { width, height, frameRate, format, mute } = settings
    return { render: result, width, height, frameRate, format, mute, total: timeline(settings).total }
  }, refresh)
  function options() {
    const value = (n) => field(n).value
    return {
      ...frameSize(video.videoWidth, video.videoHeight, +value('scale'), value('ratio')),
      start: +value('start'),
      end: +value('end'),
      format: value('format'),
      mute: field('mute').checked,
      title: value('title'),
      color: value('color'),
      ...(enhance ? readTiming(field) : { frameRate: 24, speed: 1, repeats: 1 }),
      detail:
        enhance && field('detail').checked
          ? { softness: +value('softness'), sharpness: +value('sharpness'), grain: +value('grain') }
          : enhance
            ? false
            : undefined,
      filter:
        'brightness(' +
        value('Brightness') +
        '%) contrast(' +
        value('Contrast') +
        '%) saturate(' +
        value('Saturation') +
        '%)',
    }
  }
  function syncPreview() {
    const settings = options()
    video.muted = settings.mute
    video.preservesPitch = false
    video.playbackRate = settings.speed
    if (enhance) explainTiming($, settings, Math.max(0, timeline(settings).total))
  }
  function clearResult() {
    actions.hidden = true
    player.pause()
    player.removeAttribute('src')
    if (resultURL) URL.revokeObjectURL(resultURL)
    resultURL = result = null
  }
  function draw() {
    if (signal.aborted || !file || video.readyState < 2) return
    const settings = options()
    if (canvas.width !== settings.width || canvas.height !== settings.height) {
      canvas.width = settings.width
      canvas.height = settings.height
    }
    render(video, settings, canvas)
    if ($('[data-compare]').checked) {
      const ctx = canvas.getContext('2d')
      const x = Math.round((canvas.width * +$('.movieCompare [type=range]').value) / 100)
      ctx.save()
      ctx.beginPath()
      ctx.rect(0, 0, x, canvas.height)
      ctx.clip()
      render(video, { ...settings, title: '', filter: 'none', detail: undefined }, canvas)
      ctx.restore()
      ctx.fillStyle = 'white'
      ctx.fillRect(x, 0, 2, canvas.height)
    }
    $('[data-size]').textContent = canvas.width + ' × ' + canvas.height + ' · 2160 px maximum edge'
    playhead.value = video.currentTime
    $('output').textContent = video.currentTime.toFixed(2) + ' / ' + seconds.toFixed(2) + ' s'
    $('.movieTimeline i').style.left = (settings.start * 100) / seconds + '%'
    $('.movieTimeline i').style.width = ((settings.end - settings.start) * 100) / seconds + '%'
  }
  function stop() {
    video.pause()
    cancelAnimationFrame(animation)
    $('[data-play]').textContent = 'Play'
  }
  function loop() {
    draw()
    const { start, end, repeats } = options()
    if (video.currentTime >= end || video.ended) {
      if (++pass < repeats && end > start) {
        video.currentTime = start
        if (video.paused) video.play().catch((e) => {
          if (signal.aborted) return
          stop()
          note(e.message)
        })
      } else return stop()
    } else if (video.paused) {
      stop()
      return
    }
    animation = requestAnimationFrame(loop)
  }
  async function load(blob, draft) {
    if (!blob || rendering) return
    const turn = ++opened
    stop()
    note('Reading video…')
    try {
      if (!blob.type.startsWith('video/') || blob.size > 250 * 1024 * 1024)
        throw Error('Choose a video under 250 MB.')
      const next = await readMovie(blob, signal)
      try {
        await next.seek(Math.min(draft?.time || 0, next.duration))
      } catch (e) {
        next.close()
        throw e
      }
      if (signal.aborted || turn !== opened || rendering) {
        next.close()
        return
      }
      video.onseeked = null
      reader?.close()
      reader = next
      reader.video.hidden = true
      video.replaceWith(reader.video)
      video = reader.video
      video.onseeked = draw
      file = blob
      seconds = reader.duration
      field('start').value = 0
      field('end').value = seconds.toFixed(3)
      playhead.max = seconds
      projects.show(draft)
      syncPreview()
      canvas.hidden = false
      $('.movieTransport').hidden = $('.movieTimeline').hidden = false
      clearResult()
      $('fieldset').disabled = false
      $('[data-draft]').disabled = $('[data-play]').disabled = false
      draw()
      note('Ready · Select up to 90 seconds per render.')
    } catch (e) {
      if (turn === opened) note(e.message)
    }
  }
  input.onchange = () => {
    load(input.files[0])
    input.value = ''
  }
  $('[data-replace]').onclick = () => input.click()
  $('[data-play]').onclick = async () => {
    if (!video.paused) return stop()
    const { start, end } = options()
    if (end <= start) return note('End must be after start.')
    pass = 0
    player.pause()
    if (video.currentTime >= end || video.currentTime < start) video.currentTime = start
    try {
      await video.play()
      $('[data-play]').textContent = 'Pause'
      loop()
    } catch (e) {
      note(e.message)
    }
  }
  function seek(time) {
    stop()
    video.currentTime = Math.min(seconds, Math.max(0, time))
  }
  playhead.oninput = () => seek(+playhead.value)
  const step = () => options().speed / options().frameRate
  $('[data-prev]').onclick = () => seek(video.currentTime - step())
  $('[data-next]').onclick = () => seek(video.currentTime + step())
  $('.movieTimeline div').onclick = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    seek(((e.clientX - rect.left) * seconds) / rect.width)
  }
  $('.movieCompare').oninput = () => {
    $('.movieCompare span').hidden = !$('[data-compare]').checked
    draw()
  }
  const invalidate = () => {
    syncPreview()
    clearResult()
    draw()
  }
  $('fieldset').oninput = (event) => {
    projects.remember(event.target)
    invalidate()
  }
  $('[data-in]').onclick = () => {
    field('start').value = video.currentTime.toFixed(2)
    projects.remember()
    invalidate()
  }
  $('[data-out]').onclick = () => {
    field('end').value = video.currentTime.toFixed(2)
    projects.remember()
    invalidate()
  }
  function still() {
    // Comparison and its divider never appear in saved frames or in the movie.
    stop()
    const settings = options()
    const out = Object.assign(document.createElement('canvas'), {
      width: settings.width,
      height: settings.height,
    })
    return render(video, settings, out).toDataURL()
  }
  $('[data-sequence]').onclick = () => openTool('video', { frames: [still()] })
  $('[data-edit-frame]').onclick = () => ctx.openAsset('edit', still())
  $('[data-still]').onclick = () => {
    keep(still(), 'Video frame · ' + video.currentTime.toFixed(2) + 's')
    toast('Frame saved to Files.')
  }
  $('[data-export]').onclick = async () => {
    stop()
    const settings = options()
    if (
      settings.start < 0 ||
      settings.end > seconds + 0.01 ||
      settings.end <= settings.start ||
      timeline(settings).total > 90
    )
      return note('Choose a valid interval. The finished clip can last up to 90 seconds including loops.')
    rendering = new AbortController()
    $('fieldset').disabled = saved.disabled = $('[data-replace]').disabled = true
    $('.movieWork').inert = $('.movieTop').inert = $('.movieSources').inert = true
    clearResult()
    $('[data-cancel]').hidden = false
    note('Preparing render…')
    try {
      result = await convertMovie(
        file,
        settings,
        (n) => note('Rendering · ' + Math.round(n * 100) + '%'),
        rendering.signal,
        note,
      )
      if (signal.aborted) return
      latest =
        'OpenKrea-' +
        new Date().toISOString().slice(0, 19).replaceAll(':', '-') +
        '.' +
        settings.format
      note('Ready · ' + (result.size / 1024 / 1024).toFixed(2) + ' MB')
      resultURL = URL.createObjectURL(result)
      player.src = resultURL
      player.onplay = stop
      actions.hidden = false
      $('[data-keep]').disabled = false
    } catch (e) {
      note(rendering.signal.aborted ? 'Render cancelled.' : e.message)
    } finally {
      rendering = null
      if (!signal.aborted) {
        $('fieldset').disabled = saved.disabled = $('[data-replace]').disabled = false
        $('.movieWork').inert = $('.movieTop').inert = $('.movieSources').inert = false
        $('[data-cancel]').hidden = true
      }
    }
  }
  $('[data-cancel]').onclick = () => rendering?.abort()
  $('[data-draft]').disabled = $('[data-play]').disabled = true
  $('[data-download]').onclick = () => save(result, latest)
  $('[data-keep]').onclick = async () => {
    const item = { id: crypto.randomUUID(), name: latest, blob: result }
    try {
      await update(shelf, (clips = []) => [item, ...clips], db)
      await refresh()
      if (!signal.aborted) {
        if (result !== item.blob) return
        $('[data-keep]').disabled = true
        note('Saved in Files → Videos.')
      }
    } catch {
      note('Storage full. Download the rendered file.')
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      opened++
      cancelAnimationFrame(animation)
      rendering?.abort()
      video.pause()
      clearResult()
      reader?.close()
    },
    { once: true },
  )
  refresh().catch((e) => note(e.message))
  if (sourceVideo) load(sourceVideo)
}
