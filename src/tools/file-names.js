// A title is free text once a file was renamed, so what follows its last dot may
// be part of the name. "Plan v1.2" is not a file of type 2.
const types = {
  'application/json': 'json',
  'application/pdf': 'pdf',
  'application/zip': 'zip',
  'audio/flac': 'flac',
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
  'audio/x-m4a': 'm4a',
  'audio/x-wav': 'wav',
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/svg+xml': 'svg',
  'image/webp': 'webp',
  'model/gltf-binary': 'glb',
  'text/csv': 'csv',
  'text/html': 'html',
  'text/markdown': 'md',
  'text/plain': 'txt',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
}
const ending = (title) => /[^.]\.([a-z0-9]{1,10})$/i.exec(title)?.[1]
const written = (title) => {
  const end = ending(title)
  return /[a-z]/i.test(end || '') ? end : undefined
}

// Trust an extension in the title, then the type of the file. A number such as
// ".001" counts only when nothing else is known.
export const extension = (title, type = '') =>
  written(title) || types[type.split(';')[0].toLowerCase()] || ending(title) || ''

// Shorten the name before the extension, never the extension itself.
function complete(title, end, limit) {
  if (!end) return title.slice(0, limit)
  const suffix = '.' + end
  const name = title.toLowerCase().endsWith(suffix.toLowerCase()) ? title.slice(0, -suffix.length) : title
  return name.slice(0, limit - suffix.length) + suffix
}

const imported = (item) => item.kind === 'upload' || !!item.blobKey

export function filename(item, blob, limit = 255) {
  if (!imported(item)) return 'openkrea-' + item.id.slice(0, 8) + '.' + blob.type.split('/')[1]
  return complete(item.title.replace(/[\\/]/g, '-'), extension(item.title, blob.type), limit)
}

// Keep the type when someone types a new name without it.
export function renamed(item, title) {
  const end = imported(item) && !written(title) ? extension(item.title, item.mime) : written(title)
  return complete(title, end, 255)
}
