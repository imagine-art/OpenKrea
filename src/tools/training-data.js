// fflate streams original bytes unchanged. Dataset names are neutral, unique
// and paired by stem, even when two camera rolls use the same filenames.
import { Zip, ZipPassThrough, strToU8 } from 'fflate'

export const localTrainer = (model) => model === 'zimage' || model === 'wan'
export const videoTrainer = (model) => model === 'ltx' || model === 'wan'
export const freshSet = (model = 'flux') => ({
  model,
  ...(model === 'ltx' && { rank: 32, learningRate: 0.0002, ratio: '16:9', resolution: 'medium' }),
  ...(localTrainer(model) && { rank: 16, learningRate: 0.0001, batch: 1 }),
  title: 'My style',
  trigger: 'MY_STYLE',
  steps: 500,
  items: [],
})

export function validateSet(project, partial = false) {
  const { model, title, trigger, steps, items } = project
  if (!localTrainer(model) && !['flux', 'ltx'].includes(model)) throw Error('Choose the image or video trainer.')
  const video = videoTrainer(model)
  if (localTrainer(model) && (![8, 16, 32].includes(project.rank) ||
    ![0.00005, 0.0001, 0.0002].includes(project.learningRate) ||
    ![1, 2, 4].includes(project.batch))) throw Error('Check the advanced settings for local training.')
  if (!partial && (!title.trim() || !/^[a-zA-Z0-9_]{2,32}$/.test(trigger)))
    throw Error('Give the style a name and use 2–32 letters, numbers or underscores for the trigger.')
  if (!(video ? [500, 1000, 1500, 2000] : [500, 1000, 1500]).includes(steps)) throw Error('Choose a training length.')
  if ((!partial && items.length < 3) || items.length > 30 ||
      items.reduce((sum, row) => sum + row.file.size, 0) > (video ? 125_000_000 : 10_000_000))
    throw Error(video ? 'Select 3–30 video clips totalling up to 125 MB.' : 'Select 3–30 images totalling up to 10 MB.')
  for (const { file, caption } of items) {
    if (video) {
      if (!file.size || !['video/mp4', 'video/quicktime'].includes(file.type))
        throw Error('Choose non-empty MP4 or MOV clips only.')
    } else if (!file.size || !/^image\/(png|jpeg|webp)$/.test(file.type))
      throw Error('Choose non-empty PNG, JPEG or WebP pictures.')
    if (caption.length > 500) throw Error('Keep each caption within 500 characters.')
  }
}

export async function datasetZip(project, { exporting = false, signal, progress } = {}) {
  validateSet(project)
  const parts = []
  const zip = new Zip((error, chunk) => {
    if (error) throw error
    parts.push(chunk)
  })
  function text(name, value) {
    const entry = new ZipPassThrough(name)
    zip.add(entry)
    entry.push(strToU8(value), true)
  }
  const { items, ...settings } = project
  const captions = items.some(({ caption }) => caption.trim())
  const files = []
  for (const [index, { file, caption }] of items.entries()) {
    const path = index + '.' + (file.type === 'video/quicktime' ? 'mov' : file.type.split('/')[1])
    files.push({ path, caption })
    const entry = new ZipPassThrough(path)
    zip.add(entry)
    for (let offset = 0; offset < file.size; offset += 1024 ** 2) {
      signal?.throwIfAborted()
      const end = offset + 1024 ** 2
      entry.push(new Uint8Array(await file.slice(offset, end).arrayBuffer()), end >= file.size)
    }
    // FLUX does not prepend trigger_word when the input has a caption.
    // The video trainer always prepends trigger_phrase itself.
    if (settings.model === 'ltx') {
      if (caption.trim()) text(index + '.txt', caption.trim())
    } else if (captions) text(index + '.txt', [settings.trigger, caption.trim()].filter(Boolean).join(', '))
    progress?.(index + 1, items.length)
  }
  if (exporting) text('openkrea.json', JSON.stringify({ ...settings, files }, null, 2))
  zip.end()
  return { blob: new Blob(parts, { type: 'application/zip' }), captions }
}
