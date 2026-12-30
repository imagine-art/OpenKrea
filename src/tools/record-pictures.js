// A browser refuses a single IndexedDB value over about 133 MB, however much
// storage is free. Keep each embedded picture in a record of its own, so that a
// list holds only names, settings and links, and a small edit writes no pixels.
//
// Everything here runs inside the transaction that writes the list. The list and
// its pictures are saved together or not at all.
const smallest = 8192
const isPicture = (value) => typeof value === 'string' && value.length >= smallest && value.startsWith('data:')
const link = (value) => (typeof value?.pictureRecord === 'string' ? value.pictureRecord : undefined)

// Copy only the branches that change.
function map(value, replace) {
  const next = replace(value)
  if (next !== value || !value || typeof value !== 'object') return next
  if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype) return value
  let copy
  for (const [name, item] of Object.entries(value)) {
    const changed = map(item, replace)
    if (changed === item) continue
    copy ??= Array.isArray(value) ? [...value] : { ...value }
    copy[name] = changed
  }
  return copy || value
}
function linksIn(rows) {
  const names = new Set()
  map(rows, (value) => {
    const name = link(value)
    if (name) names.add(name)
    return value
  })
  return names
}

export function recordPictures(key) {
  // The pictures of the list this tab last saw, by record name and by content.
  let known = new Map()
  let names = new Map()
  const pack = (rows) =>
    map(rows, (value) => {
      if (!isPicture(value)) return value
      if (!names.has(value)) names.set(value, key + '-picture/' + crypto.randomUUID())
      return { pictureRecord: names.get(value) }
    })
  // A picture that is missing from storage reads as an absent value.
  const unpack = (rows, pictures) =>
    map(rows, (value) => {
      const name = link(value)
      return name ? pictures.get(name) : value
    })
  function read(store, rows, pictures) {
    for (const name of linksIn(rows)) {
      if (pictures.has(name)) continue
      if (known.has(name)) pictures.set(name, known.get(name))
      else {
        const request = store.get(name)
        request.onsuccess = () => {
          if (typeof request.result === 'string') pictures.set(name, request.result)
        }
      }
    }
  }
  return {
    pack,
    // Request the pictures of a list. They are complete when the transaction is.
    read(store, rows) {
      const pictures = new Map()
      read(store, rows, pictures)
      return pictures
    },
    // Add the pictures that the next list needs and remove those it leaves. Lists
    // from earlier versions still contain their pictures, so all of them are added.
    write(store, stored, next) {
      const before = linksIn(stored)
      const after = linksIn(next)
      const pictures = new Map()
      for (const [content, name] of names) {
        if (!after.has(name)) continue
        pictures.set(name, content)
        if (!before.has(name)) store.put(content, name)
      }
      for (const name of before) if (!after.has(name)) store.delete(name)
      read(store, next, pictures)
      return pictures
    },
    open(rows, pictures) {
      known = pictures
      names = new Map(Array.from(pictures, ([name, content]) => [content, name]))
      return unpack(rows, pictures)
    },
  }
}
