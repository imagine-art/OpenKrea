import { update } from 'idb-keyval'
import { photos } from '../photos.js'
import { loadImage } from './references.js'
import { savePicture } from './file-import.js'
import { cameras, shot, drawSequence, dimensions, encodeSequence, locate } from './shot-render.js'
import { sequenceAudio } from './sequence-audio.js'
import { sequenceElements, shotDirections } from './sequence-elements.js'
import { sequenceLooks, lookDirections } from './sequence-looks.js'
import { annotateFrame } from './sequence-annotate.js'
import { sceneCamera, pathPanel } from './scene-camera.js'
import { sceneHistory } from './scene-history.js'
import { readProject, saveProject } from './saved-projects.js'
import { fitDuration } from './sequence-retime.js'
import './sequence.css'
const project = 'video-sequence-v1'
const options = (items) => items.map((item) => '<option>' + item + '</option>').join('')
export async function sequence(context) {
  const { screen, signal, db, openTool, openVideo, upload, assets, save, toast, state, routeData } = context
  const data = routeData.restore
    ? await readProject(db, project, routeData.restore).catch(() => {
        if (!signal.aborted) toast('Could not read the saved sequence. Check browser storage and try again.')
        return null
      })
    : routeData.resume
      ? state.sequence
      : {
          name: routeData.name || 'Untitled sequence',
          ratio: '16:9',
          edge: 720,
          format: 'webm',
          shots: routeData.frames.map((src, i) =>
            shot(
              src,
              i === 0 && Object.hasOwn(cameras, routeData.move)
                ? routeData.move
                : Object.keys(cameras)[i % 6],
            ),
          ),
        }
  if (signal.aborted) return
  if (!data?.shots?.length) {
    if (data !== null) toast('Save a sequence first.')
    return openTool('video')
  }
  const { shots } = data
  // Saving again updates this project only. A new sequence gets its own entry.
  data.id = routeData.restore || data.id || crypto.randomUUID()
  state.sequence = data
  const images = new Map()
  screen.innerHTML = '<div class="sequence"><p>Opening shots…</p></div>'
  try {
    for (const item of shots) {
      if (!images.has(item.src)) images.set(item.src, await loadImage(item.src))
      if (signal.aborted) return
    }
  } catch {
    toast('Could not open one of the pictures.')
    return openTool('video')
  }
  screen.innerHTML = `<div class="sequence">
    <div class="seqTools"><button data-back>← Video</button><input aria-label="Sequence name" maxlength="60"><button data-undo>Undo</button><button data-redo>Redo</button><button data-store>Save project</button>
      <select aria-label="Frame ratio">${options(['16:9', '9:16', '1:1'])}</select>
      <select aria-label="Resolution"><option value="360">360p</option><option value="720">720p</option><option value="1080">1080p</option></select>
      <select aria-label="Format"><option value="webm">WebM</option><option value="mp4">MP4</option></select>
      <button data-render class="primary">Render video</button></div>
    <div class="seqMain">
     <div class="seqLeft">
      <div class="seqStage"><canvas aria-label="Sequence preview"></canvas></div>
      <div class="seqTransport"><button data-play>Play</button><input aria-label="Sequence time" type="range" min="0" step="0.01"><output></output><button data-still>Save frame</button></div>
      <div class="seqStrip" aria-label="Shots"></div>
      <div class="seqTools"><button data-add>+ Add shot</button><button data-upload>Upload</button><button data-duplicate>Duplicate</button><button data-earlier>Earlier</button><button data-later>Later</button><button data-delete>Remove</button></div>
      <details class="seqPanel" data-fit><summary>Fit sequence duration</summary><label>Target total (seconds) <input type="number" step="1" aria-label="Target total duration"></label><button data-fit-apply>Apply duration</button><small>Retimes shots proportionally; each shot stays between 1 and 10 seconds. The render limit is 90 seconds. Undo restores the previous timing.</small></details>
      <details class="seqPanel" data-path></details>
      <details class="seqPanel" data-elements></details>
      <details class="seqPanel" data-looks></details>
      <details class="seqSound"></details>
     </div>
     <section class="seqProps">
      <h2></h2>
      <label>Camera<select data-move>${options([...Object.keys(cameras), 'Custom'])}</select></label>
      <label>Duration<select data-time>${options([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])}</select> s</label>
      <label>Transition<select data-join>${options(['Cut', 'Dissolve', 'Wipe'])}</select></label>
      <label>Caption<input maxlength="65" data-caption placeholder="Optional"></label>
      <button data-replace>Replace image</button>
      <div class="seqTools"><button data-annotate>Annotate frame</button><button data-blank>Blank 16:9</button><button data-unmark hidden>Restore original</button></div>
      <div class="seqEnds"><button>Start</button><button>End</button></div>
      ${['Zoom', 'Horizontal', 'Vertical'].map((name, i) => '<label>' + name + '<input type="range" min="' + (i ? 0 : 100) + '" max="' + (i ? 100 : 225) + '" aria-label="' + name + '"><output></output></label>').join('')}
      <button data-reset>Reset camera</button>
      <button data-wan>Draft AI video ↗</button>
      <small>Use flat camera moves here or set a 3D path below the shots. AI video opens a separate paid Wan form for this shot.</small>
     </section>
    </div>
    <div class="seqFoot"><span role="status"></span><button hidden data-stop>Cancel render</button><div hidden class="seqReady"><button data-get>Download</button><button data-keep>Save video</button><button data-edit>Edit clip</button></div></div>
  </div>`
  const $ = (s) => screen.querySelector(s),
    btn = (name) => $('[data-' + name + ']')
  const canvas = $('canvas'),
    seek = $('.seqTransport input'),
    toolbar = $('.seqTools'),
    main = $('.seqMain')
  const note = (text) => {
    if (!signal.aborted) $('[role=status]').textContent = text
  }
  const ranges = [...screen.querySelectorAll('.seqProps input[type=range]')]
  const ends = [...screen.querySelectorAll('.seqEnds button')]
  const current = () => shots[selected]
  const offset = () => shots.slice(0, selected).reduce((sum, s) => sum + s.seconds, 0)
  const total = () => shots.reduce((sum, s) => sum + s.seconds, 0)
  let selected = 0,
    end = 0,
    raf,
    job,
    result,
    history
  const record = () => history?.remember()
  const elements = await sequenceElements({
    host: btn('elements'), current, db, assets, upload, signal, toast, record,
    replace: (src) => pick((apply) => apply(src), true),
  }).catch(() => {
    if (!signal.aborted) btn('elements').textContent = 'Scene references unavailable. Check browser storage.'
    return () => {}
  })
  if (signal.aborted) return
  const looks = sequenceLooks({
    host: btn('looks'), current, images, assets, upload, db, signal, toast,
    apply(look) {
      current().look = look
      change()
      tick(offset(), true)
      record()
    },
  })
  const renderer = sceneCamera(signal)
  const syncPath = pathPanel({
    host: btn('path'), current, renderer,
    time: () => +seek.value - offset(),
    onChange(time) {
      change()
      camera()
      tick(offset() + time, true)
      record()
    },
    onSeek(time) {
      stop()
      tick(offset() + time, true)
      history.cursor()
    },
  })
  const audio = sequenceAudio({
    host: $('.seqSound'),
    data,
    signal,
    stop,
    change: () => {
      change()
      record()
    },
    note,
    save,
    seek: (value) => {
      stop()
      tick((value * total()) / 1000)
    },
    task: async (work) => {
      if (job || signal.aborted) return
      stop()
      toolbar.inert = main.inert = true
      try {
        await work()
      } catch (e) {
        note(e.message)
      } finally {
        toolbar.inert = main.inert = false
      }
    },
  })
  function stop() {
    audio.pause()
    cancelAnimationFrame(raf)
    raf = 0
    btn('play').textContent = 'Play'
  }
  function tick(t, isolated = false) {
    seek.value = t
    data.cursor = { selected, end, time: t, isolated }
    audio.position((1000 * t) / total())
    $('.seqTransport output').textContent = t.toFixed(1) + ' / ' + total() + ' s'
    const i = isolated ? selected : locate(shots, t).index
    for (const [k, b] of [...$('.seqStrip').children].entries())
      b.classList.toggle('playing', k === i)
    try {
      if (isolated) drawSequence(canvas, [current()], images, t - offset(), renderer.draw)
      else drawSequence(canvas, shots, images, t, renderer.draw)
      btn('still').disabled = btn('wan').disabled = false
    } catch {
      canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height)
      btn('still').disabled = btn('wan').disabled = true
      note('Cannot draw this path. Enable hardware acceleration or switch to the flat camera.')
    }
  }
  function change() {
    stop()
    result = null
    $('.seqReady').hidden = true
    const [w, h] = dimensions(data.ratio, data.edge)
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    seek.max = total()
    audio.sync(total())
    note(
      w +
        ' × ' +
        h +
        ' · 24 fps · ' +
        total() +
        ' s · ' +
        (audio.included() ? 'With audio' : 'Silent video'),
    )
  }
  function camera() {
    for (const control of [...ends, ...ranges, btn('move'), btn('reset')])
      control.disabled = !!current().path
    ends.forEach((b, i) => b.setAttribute('aria-pressed', i === end))
    btn('move').value = current().move
    ranges.forEach((r, i) => {
      r.value = current().camera[cameraIndex(i)]
      r.nextElementSibling.textContent = r.value + '%'
    })
  }
  const cameraIndex = (i) => (i === 0 ? end : 1 + i + end * 2)
  function selectShot(i) {
    selected = i
    elements()
    looks()
    syncPath()
    btn('unmark').hidden = !current().annotation
    end = 0
    stop()
    $('.seqProps h2').textContent = 'Shot ' + (i + 1) + ' of ' + shots.length
    btn('caption').value = current().caption
    btn('join').value = current().transition
    btn('time').value = current().seconds
    btn('join').disabled = btn('later').disabled = i === shots.length - 1
    btn('earlier').disabled = i === 0
    btn('delete').disabled = shots.length === 1
    for (const [k, b] of [...$('.seqStrip').children].entries())
      b.setAttribute('aria-pressed', k === i)
    camera()
    tick(offset())
  }
  function refresh(i) {
    change()
    const strip = $('.seqStrip')
    strip.replaceChildren()
    shots.forEach((s, index) => {
      const b = document.createElement('button')
      b.innerHTML = '<img alt=""><span>' + (index + 1) + ' · ' + s.seconds + ' s</span>'
      if (photos.includes(s.src)) b.lastElementChild.append(' · Example')
      b.firstElementChild.src = s.src
      b.onclick = () => { selectShot(index); history.cursor() }
      strip.append(b)
    })
    selectShot(i)
    const active = strip.children[i]
    strip.scrollLeft = active.offsetLeft - strip.offsetLeft - 10
    const target = $('[aria-label="Target total duration"]')
    target.min = shots.length
    target.max = Math.min(90, shots.length * 10)
    target.value = Math.min(total(), +target.max)
    for (const key of ['add', 'upload', 'duplicate']) btn(key).disabled = shots.length >= 16
  }
  const name = $('[aria-label="Sequence name"]')
  name.value = data.name
  name.oninput = () => {
    data.name = name.value
    record()
  }
  for (const [i, el] of [...toolbar.querySelectorAll('select')].entries()) {
    const key = ['ratio', 'edge', 'format'][i]
    el.value = data[key]
    el.onchange = () => {
      data[key] = i === 1 ? +el.value : el.value
      refresh(selected)
      record()
    }
  }
  ends.forEach(
    (b, i) =>
      (b.onclick = () => {
        stop()
        end = i
        camera()
        tick(offset() + end * current().seconds, true)
        history.cursor()
      }),
  )
  ranges.forEach(
    (r, i) =>
      (r.oninput = () => {
        current().camera[cameraIndex(i)] = +r.value
        current().move = 'Custom'
        record()
        change()
        camera()
        tick(offset() + end * current().seconds, true)
      }),
  )
  btn('move').onchange = () => {
    const next = btn('move').value
    current().move = next
    if (cameras[next]) current().camera = [...cameras[next]]
    change()
    camera()
    tick(offset() + current().seconds / 2, true)
    record()
  }
  btn('reset').onclick = () => {
    btn('move').value = 'Still'
    btn('move').onchange()
  }
  btn('time').onchange = () => {
    current().seconds = +btn('time').value
    refresh(selected)
    record()
  }
  btn('fit-apply').onclick = () => {
    if (signal.aborted || job) return
    const input = $('[aria-label="Target total duration"]')
    try {
      const result = fitDuration(shots.map(s => s.seconds), input.valueAsNumber)
      if (result.every((seconds, i) => seconds === shots[i].seconds)) return note('Sequence already matches that duration.')
      result.forEach((seconds, i) => { shots[i].seconds = seconds })
      refresh(selected)
      record()
      note('Sequence fitted to ' + total() + ' seconds.')
    } catch (error) {
      note(error.message)
    }
  }
  btn('join').onchange = () => {
    current().transition = btn('join').value
    change()
    tick(offset() + current().seconds - 0.25)
    record()
  }
  btn('caption').oninput = () => {
    current().caption = btn('caption').value
    change()
    tick(offset())
    record()
  }
  btn('duplicate').onclick = () => {
    shots.splice(selected + 1, 0, structuredClone(current()))
    refresh(selected + 1)
    record()
  }
  btn('delete').onclick = () => {
    shots.splice(selected, 1)
    refresh(Math.min(shots.length - 1, selected))
    record()
  }
  function move(by) {
    shots.splice(selected + by, 0, shots.splice(selected, 1)[0])
    refresh(selected + by)
    record()
  }
  btn('earlier').onclick = () => move(-1)
  btn('later').onclick = () => move(1)
  function pick(method, replace = false) {
    const target = current()
    stop()
    method(async (src) => {
      try {
        const img = await loadImage(src)
        if (signal.aborted || job) return
        images.set(src, img)
        if (replace) {
          if (current() !== target) return
          target.src = src
          target.annotation = undefined
        } else if (shots.length < 16) shots.push(shot(src))
        refresh(replace ? selected : shots.length - 1)
        record()
      } catch {
        toast('Could not open image.')
      }
    })
  }
  for (const mode of ['annotate', 'blank']) {
    btn(mode).onclick = () => {
      stop()
      const target = current()
      annotateFrame({
        screen, shot: target, blank: mode === 'blank' || !!target.annotation?.blank, signal, toast,
        async confirm(src, marks) {
          const image = await loadImage(src)
          if (signal.aborted) return
          if (target !== current()) throw Error('The shot changed. Cancel and open the frame again.')
          await savePicture(context, src, 'Annotated frame')
          if (signal.aborted) return
          images.set(src, image)
          target.src = src
          target.annotation = marks
          refresh(selected)
          record()
        },
      }).catch(() => toast('Could not open the original. Try a different frame.'))
    }
  }
  btn('unmark').onclick = () => pick((fn) => fn(current().annotation.source), true)
  btn('replace').onclick = () => pick(assets, true)
  btn('add').onclick = () => pick(assets)
  btn('upload').onclick = () => pick(upload)
  btn('play').onclick = async () => {
    if (raf) return stop()
    const from = +seek.value === total() ? 0 : +seek.value
    const start = performance.now()
    let clock = () => from + (performance.now() - start) / 1000
    if (audio.included()) {
      try {
        clock = await audio.play(from)
      } catch {
        return note('Unable to play sound. Check browser permissions or uncheck Include audio.')
      }
      if (!clock || signal.aborted) return
    }
    btn('play').textContent = 'Pause'
    function loop() {
      const t = Math.min(total(), Math.max(0, clock()))
      tick(t)
      if (t === total()) stop()
      else raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
  }
  seek.oninput = () => {
    stop()
    tick(+seek.value)
    history.cursor()
  }
  btn('back').onclick = () => openTool('video')
  btn('store').onclick = async () => {
    try {
      await saveProject(db, project, { id: data.id, name: data.name, canvas }, data)
      note('Project saved in this browser.')
    } catch {
      note('Storage full. Make a smaller project.')
    }
  }
  btn('still').onclick = async () => {
    stop()
    try {
      await savePicture(context, canvas, 'Sequence frame')
      note('Frame saved in Files.')
    } catch (error) {
      note(error.message)
    }
  }
  btn('wan').onclick = () => {
    const s = current()
    const prompt = [s.caption, shotDirections(s), lookDirections(s), s.path || s.move === 'Custom' ? '' : s.move + ' camera']
      .filter(Boolean).join(', ')
    if (prompt.length > 2000) return note('Shorten the directions or guidelines to 2,000 characters.')
    let frame = s.src
    if (s.path) {
      stop()
      const still = document.createElement('canvas')
      still.width = canvas.width
      still.height = canvas.height
      try {
        drawSequence(still, [{ ...s, caption: '', look: null }], images, 0, renderer.draw)
        frame = still.toDataURL()
      } catch {
        return note('Could not prepare the first frame. Switch to the flat camera and try again.')
      }
    }
    openTool('animate', {
      frame,
      compose: true,
      ratio: data.ratio,
      seconds: s.seconds,
      prompt,
    })
  }
  btn('render').onclick = async () => {
    if (job) return
    stop()
    if (total() > 90) return note('Shorten the sequence to 90 seconds to render.')
    job = new AbortController()
    main.inert = toolbar.inert = true
    btn('stop').hidden = false
    $('.seqReady').hidden = true
    note('Preparing video…')
    try {
      const render = await encodeSequence({
        canvas,
        shots,
        images,
        drawPath: renderer.draw,
        total: total(),
        audio: audio.render(),
        format: data.format,
        signal: job.signal,
        progress: (n) => note('Rendering ' + n + '%'),
      })
      if (signal.aborted || job.signal.aborted) return
      result = {
        name: (data.name.trim() || 'Sequence') + '.' + data.format,
        blob: render,
        id: crypto.randomUUID(),
      }
      $('.seqReady').hidden = false
      btn('keep').disabled = false
      note('Ready · ' + (render.size / 1e6).toFixed(2) + ' MB')
    } catch (e) {
      note(job.signal.aborted ? 'Render cancelled.' : e.message + ' Try WebM or a smaller frame.')
    } finally {
      job = null
      if (!signal.aborted) {
        main.inert = toolbar.inert = false
        btn('stop').hidden = true
        tick(+seek.value)
      }
    }
  }
  btn('stop').onclick = () => job?.abort()
  btn('get').onclick = () => save(result.blob, result.name)
  btn('edit').onclick = () => openVideo(result.blob)
  btn('keep').onclick = async () => {
    const item = result
    btn('keep').disabled = true
    try {
      await update('video-library-v1', (list = []) => [{ ...item, created: Date.now() }, ...list], db)
      if (result === item) note('Saved in Files → Videos.')
    } catch {
      if (!signal.aborted) btn('keep').disabled = false
      note('Storage full. Download the clip instead.')
    }
  }
  signal.addEventListener(
    'abort',
    () => {
      cancelAnimationFrame(raf)
      job?.abort()
    },
    { once: true },
  )
  function resume(cursor) {
    refresh(Math.min(cursor?.selected || 0, shots.length - 1))
    if (!cursor) return
    end = cursor.end
    camera()
    tick(cursor.time, cursor.isolated)
  }
  resume(data.cursor)
  history = sceneHistory({
    signal,
    undo: btn('undo'),
    redo: btn('redo'),
    read: () => ({
      ...data, tracks: [...data.tracks],
      shots: shots.map((s) => ({ ...s, camera: [...s.camera] })),
    }),
    restore(saved) {
      const { name: title, ratio, edge, format, tracks, includeAudio } = saved
      Object.assign(data, { name: title, ratio, edge, format, includeAudio })
      data.tracks.splice(0, data.tracks.length, ...tracks)
      name.value = title
      toolbar.querySelectorAll('select').forEach((el, i) => (el.value = [ratio, edge, format][i]))
      shots.splice(0, shots.length, ...saved.shots.map((s) => ({ ...s, camera: [...s.camera] })))
      resume(saved.cursor)
    },
  })
}
