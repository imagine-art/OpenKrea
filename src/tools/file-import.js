import { del, delMany, get, setMany } from 'idb-keyval'
import { collectionMetadata } from './asset-source.js'
import { extension, filename } from './file-names.js'
import { zipSync, strToU8 } from 'fflate'

const queue = 'pending-imports-v1'
const canEdit = /^(image\/(jpeg|webp|png))$/
const unavailable = 'File missing from this browser. Choose the original again.'
export class MissingFile extends Error {
  constructor() { super(unavailable) }
}
const dataURL = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(Error(unavailable))
    reader.readAsDataURL(file)
  })
export async function payload(row, db) {
  if (row.blobKey) {
    const file = await get(row.blobKey, db)
    if (!(file instanceof Blob)) throw new MissingFile()
    return file
  }
  if (!/^data:image\/(png|jpeg|webp);base64,/i.test(row.src)) throw new MissingFile()
  return (await fetch(row.src)).blob()
}

// Keep the rendered pixels in Files only after the storage transaction succeeds.
export async function savePicture(ctx, canvas, title, collection, generationContext) {
  const src = typeof canvas === 'string' ? canvas : canvas.toDataURL()
  if (!/^data:image\/(png|jpeg|webp);base64,.+/i.test(src)) throw Error('Could not save the image. Try a smaller picture.')
  const item = { src, title, collection, kind: 'image', id: crypto.randomUUID(), created: Date.now() }
  if (generationContext) item.generationContext = generationContext
  await ctx.filesReady
  try {
    await ctx.storeFiles([item, ...ctx.allFiles()])
    return item
  } catch {
    throw Error('Files could not save this picture. Free up browser storage or download the image.')
  }
}
export function folderName(name) {
  return name
    .split('/')
    .map((p) => p.trim().slice(0, 60))
    .filter((p) => p && p !== '.' && p !== '..')
    .slice(0, 12)
    .join('/')
}
export async function archive(rows, db, includeMetadata) {
  const index = [],
    entries = {}
  if (rows.reduce((sum, f) => sum + (f.size || (f.src?.length || 0) * 0.75), 0) > 75_000_000)
    throw Error('Select fewer files. A ZIP can contain up to 75 MB.')
  for (const row of rows) {
    const blob = await payload(row, db)
    const path = row.id + '.' + (extension(filename(row, blob), blob.type) || 'bin')
    if (includeMetadata) index.push({ ...collectionMetadata(row), filename: path })
    entries[path] = new Uint8Array(await blob.arrayBuffer())
  }
  if (includeMetadata) entries['index.json'] = strToU8(JSON.stringify(index, null, 2))
  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' })
}

// Persist the selected bytes before processing. Each completed record and the
// shortened queue share one IndexedDB transaction. Reloading never adds it twice.
export async function importFiles(ctx, folder, refresh) {
  const { $, screen, db, allFiles, storeFiles, signal, toast } = ctx
  let pending = (await get(queue, db)) || []
  if (signal.aborted) return
  let busy = false,
    paused = false
  const status = $('importStatus')
  const update = () => {
    if (signal.aborted) return
    $('importProgress').hidden = !(pending.length || busy)
    status.textContent = pending.length
      ? pending.length + ' file(s) left · ' + pending[0].title
      : busy
        ? 'Preparing files…'
        : ''
    $('resumeImport').textContent = busy ? 'Pause' : 'Resume'
    $('cancelImport').disabled = busy
    $('uploadFile').disabled = $('uploadFolder').disabled = busy || pending.length > 0
  }
  async function start(files) {
    if (busy || (pending.length && files))
      return toast('Resume or discard the previous import first.')
    if (files && files.length > 200) return toast('Choose up to 200 files at once.')
    busy = true
    paused = false
    update()
    try {
      if (files) {
        const additions = files.map((file) => {
          const id = crypto.randomUUID()
          const parts = file.webkitRelativePath?.split('/') || []
          return {
            id,
            blobKey: 'attachment-' + id,
            title: file.name,
            mime: file.type || 'application/octet-stream',
            collection: folderName([folder(), ...parts.slice(0, -1)].join('/')),
            size: file.size,
            kind: 'attachment',
            created: Date.now(),
          }
        })
        await setMany(
          [[queue, additions], ...additions.map((row, i) => [row.blobKey, files[i]])],
          db,
        )
        pending = additions
      }
      while (pending.length && !signal.aborted && !paused) {
        update()
        const [item, ...rest] = pending
        const row = { ...item }
        const file = await payload(item, db)
        if (canEdit.test(item.mime) && item.size <= 25 * 1024 ** 2) {
          const src = await dataURL(file)
          const img = new Image()
          img.src = src
          try {
            await img.decode()
            Object.assign(row, {
              src,
              kind: 'upload',
              width: img.naturalWidth,
              height: img.naturalHeight,
            })
            delete row.blobKey
          } catch {
            row.warning = 'The image could not be decoded. Download the original or replace it.'
          }
        }
        if (signal.aborted || paused) break
        await storeFiles([row, ...allFiles()], [[queue, rest]])
        pending = rest
        if (!row.blobKey) await del(item.blobKey, db)
        if (!signal.aborted) refresh()
      }
    } catch (e) {
      toast(
        e.message === unavailable
          ? unavailable
          : 'Could not store files. Free some browser storage and try again.',
      )
    } finally {
      busy = false
      update()
    }
  }
  $('resumeImport').onclick = () => {
    if (busy) {
      paused = true
      status.textContent = 'Pausing…'
    } else start()
  }
  $('cancelImport').onclick = async () => {
    if (busy || !confirm('Discard remaining files? Completed imports will stay in Files.')) return
    busy = true
    $('cancelImport').disabled = $('resumeImport').disabled = true
    try {
      await delMany([queue, ...pending.map((row) => row.blobKey)], db)
      pending = []
    } catch {
      toast('Could not discard the remaining files. Resume or try again.')
    } finally {
      busy = false
      if (!signal.aborted) $('resumeImport').disabled = false
      update()
    }
  }
  for (const [button, id] of [
    ['uploadFile', 'filePicker'],
    ['uploadFolder', 'folderPicker'],
  ]) {
    $(button).onclick = () => $(id).click()
    $(id).onchange = (event) => {
      const files = Array.from(event.target.files)
      event.target.value = ''
      if (files.length) start(files)
    }
  }
  screen.addEventListener(
    'drop',
    (e) => {
      if (!e.dataTransfer.files.length) return
      e.preventDefault()
      start(Array.from(e.dataTransfer.files))
    },
    { signal },
  )
  update()
}
