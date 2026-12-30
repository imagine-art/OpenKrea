import { showSource } from './asset-source.js'
import { payload, archive, MissingFile } from './file-import.js'
import { filename, renamed } from './file-names.js'

export async function shareFiles(rows, db, save, toast) {
  try {
    if (!rows.length || rows.length > 200) throw Error('Choose between 1 and 200 files.')
    if (navigator.canShare && navigator.share) {
      const files = []
      for (const row of rows) {
        const blob = await payload(row, db)
        files.push(new File([blob], filename(row, blob), { type: blob.type }))
      }
      if (navigator.canShare({ files })) return await navigator.share({ files })
    }
    save(await archive(rows, db, false), 'shared-files.zip')
    toast('ZIP download started. File tags and prompts were left out.')
  } catch (e) {
    if (e.name !== 'AbortError') toast(e.message)
  }
}

export function previewFiles(ctx, draw) {
  const { db, screen, signal, save, toast, openAsset, openVideo, storeFiles, allFiles } = ctx
  const dialog = document.createElement('dialog')
  dialog.className = 'filePreview'
  dialog.setAttribute('aria-label', 'File preview')
  screen.append(dialog)
  let link
  let controller
  function clear() {
    controller?.abort()
    if (link) URL.revokeObjectURL(link)
    link = null
    dialog.replaceChildren()
  }
  dialog.onclose = clear
  signal.addEventListener('abort', clear, { once: true })
  async function open(row, showDetails = false) {
    clear()
    controller = new AbortController()
    const current = controller.signal
    const get = (selector) => dialog.querySelector(selector)
    dialog.innerHTML = `<div class="row"><b></b><span class="space"></span>
      <button data-close aria-label="Close preview">×</button></div>
      <div class="fileStage"></div><p role="status"></p>
      <small></small><div class="row fileActions"></div>`
    get('b').textContent = row.title
    get('[data-close]').onclick = () => dialog.close()
    if (!dialog.open) dialog.showModal()
    const note = (text) => {
      if (!current.aborted) get('[role=status]').textContent = text
    }
    const action = (label, fn) => {
      const button = document.createElement('button')
      button.textContent = label
      button.onclick = fn
      get('.fileActions').append(button)
    }
    // Start from the record as it is now, which another tab may have changed.
    async function change(patch, changes) {
      if (current.aborted) return
      const actions = get('.fileActions')
      actions.inert = true
      try {
        const files = allFiles()
        if (!files.some((item) => item.id === row.id))
          return note('This file is no longer in Files. Close the preview.')
        await storeFiles(
          files.map((item) => (item.id === row.id ? { ...item, ...patch } : item)),
          changes,
        )
        draw()
        const next = allFiles().find((item) => item.id === row.id)
        if (current.aborted) return
        if (next) await open(next)
        else dialog.close()
      } catch {
        note('Files could not save this change. Free up browser storage and try again.')
      } finally {
        actions.inert = false
      }
    }
    const metadata = [
      row.mime || row.kind,
      row.provenance?.origin === 'Colab' ?
        'Imported via ' +
          row.provenance.origin +
          ' · ' +
          row.provenance.width +
          ' × ' +
          row.provenance.height +
          ' · Model unverified' : row.provenance?.model,
      row.collection,
      row.tags?.join(', '),
      row.recipe?.style,
      row.recipe?.aspect,
      row.recipe?.seed != null ? 'Seed ' + row.recipe.seed : null,
    ]
    get('small').textContent = metadata.filter(Boolean).join(' · ')
    void showSource(ctx, row, current, get('.fileActions'), open, draw)
    if (showDetails) get('.assetSource').open = true
    if (!row.deletedAt) {
      action('Rename', async () => {
        const name = prompt('File name', row.title)?.trim()
        if (!name) return
        await change({
          title: renamed(row, name),
          prompt: row.prompt || (row.kind === 'generation' ? row.title : undefined),
        })
      })
      action('Tags', async () => {
        const input = prompt('Tags, separated by commas', row.tags?.join(', ') || '')
        if (input == null) return
        const tags = [
          ...new Set(
            input
              .split(',')
              .map((v) => v.trim().slice(0, 45))
              .filter(Boolean),
          ),
        ].slice(0, 30)
        await change({ tags })
      })
    }
    try {
      const file = await payload(row, db)
      if (current.aborted) return
      const kind = file.type.split('/')[0]
      const supported =
        ['audio', 'video'].includes(kind) || /^image\/(gif|webp|png|jpeg|avif)$/i.test(file.type)
      if (supported) {
        const media = document.createElement(kind === 'image' ? 'img' : kind)
        media.alt = row.title
        media.controls = true
        media.preload = 'metadata'
        media.playsInline = true
        media.onerror = () => note('Preview unavailable. Download the original to open it.')
        media.onload = () =>
          note(
            media.naturalWidth +
              ' × ' +
              media.naturalHeight +
              ' · ' +
              Math.ceil(file.size / 1024) +
              ' KB',
          )
        media.src = link = URL.createObjectURL(file)
        get('.fileStage').append(media)
      } else get('.fileStage').textContent = 'Download this file to open it in another app.'
      note(row.warning || Math.ceil(file.size / 1024) + ' KB')
      if (row.prompt) {
        const prompt = document.createElement('p')
        prompt.textContent = row.prompt
        get('.fileStage').after(prompt)
      }
      action('Download', () => save(file, filename(row, file)))
      if (row.deletedAt) return
      action('Share file', () => shareFiles([row], db, save, toast))
      action('Share privately online', () => { location.hash = 'feed?share=' + encodeURIComponent(row.id) })
      if (row.src) action('Publish picture', () => { location.hash = 'feed?picture=' + encodeURIComponent(row.id) })
      if (row.src) {
        for (const [id, label] of [
          ['image', 'Use as reference'],
          ['edit', 'Edit image'],
          ['enhancer', 'Enhance'],
          ['motion-studio', 'Motion Studio'],
        ])
          action(label, () => openAsset(id, row.src, row.id))
      } else if (kind === 'video') action('Video Editor', () => openVideo(file))
    } catch (error) {
      if (current.aborted) return
      if (!(error instanceof MissingFile)) {
        note('Could not open this file. Check browser storage and try again.')
        action('Try again', () => open(row, showDetails))
        return
      }
      note('This file is missing. Reconnect it by choosing the original.')
      action('Reconnect file', () => {
        const input = document.createElement('input')
        input.type = 'file'
        input.onchange = async () => {
          const file = input.files[0]
          if (!file || current.aborted) return
          if (
            file.name !== row.title &&
            !confirm('Use ' + file.name + ' to replace ' + row.title + '?')
          )
            return
          const blobKey = 'attachment-' + row.id
          const next = {
            blobKey,
            src: undefined,
            recipe: undefined, generationContext: undefined, provenance: undefined, prompt: undefined,
            kind: 'attachment',
            mime: file.type,
            size: file.size,
          }
          await change(next, [[blobKey, file]])
        }
        input.click()
      })
    }
  }
  return open
}
