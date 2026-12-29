// A backup is one file: a header, a JSON manifest, then the raw bytes of every
// picture and recording. Blobs are referenced, not copied, while it is written
// and read, so its size is not limited by what fits in memory at once.
const magic = 'OPENKREA-BACKUP1'
const headerSize = magic.length + 4 + 32
const longText = 1024
const broken = () => Error('This file is not a complete OpenKrea backup.')

const digest = async (blob) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
const tag = (value) => Object.prototype.toString.call(value).slice(8, -1)

export async function encodeBackup(databases, created = Date.now()) {
  const nodes = []
  const parts = []
  // Shared objects and long strings are written once. The canvas history points
  // at the same imported picture from every step.
  const seen = new Map()

  function part(data) {
    return parts.push(new Blob([data])) - 1
  }
  function encode(value) {
    if (value === null || typeof value === 'boolean') return value
    if (typeof value === 'string' && value.length < longText) return value
    if (typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)) return value
    if (seen.has(value)) return { $: seen.get(value) }
    const index = nodes.length
    const node = {}
    nodes.push(node)
    seen.set(value, index)
    const kind = tag(value)
    if (value === undefined) node.t = 'undefined'
    else if (typeof value === 'number')
      Object.assign(node, { t: 'number', v: Object.is(value, -0) ? '-0' : String(value) })
    else if (typeof value === 'string') Object.assign(node, { t: 'text', p: part(value) })
    else if (Array.isArray(value)) Object.assign(node, { t: 'array', v: value.map(encode) })
    else if (kind === 'Object')
      Object.assign(node, { t: 'object', v: Object.entries(value).map(([k, v]) => [k, encode(v)]) })
    else if (kind === 'Map')
      Object.assign(node, { t: 'map', v: [...value].map(([k, v]) => [encode(k), encode(v)]) })
    else if (kind === 'Set') Object.assign(node, { t: 'set', v: [...value].map(encode) })
    else if (kind === 'Date') Object.assign(node, { t: 'date', v: value.getTime() })
    else if (value instanceof Blob) {
      Object.assign(node, { t: 'blob', p: part(value), type: value.type })
      if (kind === 'File') Object.assign(node, { name: value.name, at: value.lastModified })
    } else if (kind === 'ArrayBuffer') Object.assign(node, { t: 'buffer', p: part(value) })
    else if (ArrayBuffer.isView(value))
      Object.assign(node, {
        t: 'view',
        kind,
        b: encode(value.buffer),
        offset: value.byteOffset,
        length: kind === 'DataView' ? value.byteLength : value.length,
      })
    else if (kind === 'ImageData')
      Object.assign(node, {
        t: 'pixels',
        b: encode(value.data),
        width: value.width,
        height: value.height,
      })
    // Fail loudly. A backup that leaves work out is worse than no backup.
    else throw Error('The backup cannot hold a ' + kind + ' record yet.')
    return { $: index }
  }

  const stored = databases.map(({ name, stores }) => ({
    name,
    stores: stores.map(({ name, entries }) => ({
      name,
      entries: entries.map(([key, value]) => [key, encode(value)]),
    })),
  }))
  const list = []
  for (const blob of parts) list.push({ size: blob.size, sha256: await digest(blob) })
  const manifest = new Blob([JSON.stringify({ created, databases: stored, nodes, parts: list })])
  const header = new Uint8Array(headerSize)
  header.set(new TextEncoder().encode(magic))
  new DataView(header.buffer).setUint32(magic.length, manifest.size)
  header.set(
    new Uint8Array(await crypto.subtle.digest('SHA-256', await manifest.arrayBuffer())),
    magic.length + 4,
  )
  return new Blob([header, manifest, ...parts], { type: 'application/octet-stream' })
}

// Check every byte before handing back anything to store.
export async function decodeBackup(file) {
  const header = new Uint8Array(await file.slice(0, headerSize).arrayBuffer())
  if (header.length < headerSize || new TextDecoder().decode(header.slice(0, magic.length)) !== magic)
    throw broken()
  const size = new DataView(header.buffer).getUint32(magic.length)
  const raw = file.slice(headerSize, headerSize + size)
  const expected = [...header.slice(magic.length + 4)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  if (raw.size !== size || (await digest(raw)) !== expected) throw broken()
  try {
    return await read(file, JSON.parse(await raw.text()), headerSize + size)
  } catch {
    throw broken()
  }
}

async function read(file, { created, databases, nodes, parts }, start) {
  let offset = start
  const slices = []
  for (const { size, sha256 } of parts) {
    const slice = file.slice(offset, (offset += size))
    if (slice.size !== size || (await digest(slice)) !== sha256) throw broken()
    slices.push(slice)
  }
  if (offset !== file.size) throw broken()

  const values = new Array(nodes.length)
  const get = (item) => {
    if (item === null || typeof item !== 'object') return item
    if (!Number.isInteger(item.$) || item.$ < 0 || item.$ >= nodes.length) throw broken()
    return values[item.$]
  }
  const slice = (index) => {
    if (!slices[index]) throw broken()
    return slices[index]
  }
  const bytes = (index) => slice(index).arrayBuffer()
  // Containers come first so that they can hold each other, then their contents.
  for (const [i, node] of nodes.entries()) {
    if (node.t === 'object') values[i] = {}
    else if (node.t === 'array') values[i] = []
    else if (node.t === 'map') values[i] = new Map()
    else if (node.t === 'set') values[i] = new Set()
    else if (node.t === 'date') values[i] = new Date(node.v)
    else if (node.t === 'number') values[i] = Number(node.v)
    else if (node.t === 'text') values[i] = await slice(node.p).text()
    else if (node.t === 'buffer') values[i] = await bytes(node.p)
    else if (node.t === 'blob')
      values[i] =
        node.name === undefined
          ? slice(node.p).slice(0, slice(node.p).size, node.type)
          : new File([slice(node.p)], node.name, { type: node.type, lastModified: node.at })
    else if (!['undefined', 'view', 'pixels'].includes(node.t)) throw broken()
  }
  const views = /^(Int8|Uint8|Uint8Clamped|Int16|Uint16|Int32|Uint32|Float32|Float64|BigInt64|BigUint64)Array$|^DataView$/
  for (const [i, node] of nodes.entries()) {
    if (node.t !== 'view') continue
    if (!views.test(node.kind)) throw broken()
    values[i] = new globalThis[node.kind](get(node.b), node.offset, node.length)
  }
  for (const [i, node] of nodes.entries())
    if (node.t === 'pixels') values[i] = new ImageData(get(node.b), node.width, node.height)
  for (const [i, node] of nodes.entries()) {
    if (node.t === 'array') for (const item of node.v) values[i].push(get(item))
    else if (node.t === 'set') for (const item of node.v) values[i].add(get(item))
    else if (node.t === 'map') for (const [k, v] of node.v) values[i].set(get(k), get(v))
    else if (node.t === 'object')
      // A key such as __proto__ stays an ordinary property.
      for (const [key, item] of node.v)
        Object.defineProperty(values[i], key, {
          value: get(item),
          enumerable: true,
          writable: true,
          configurable: true,
        })
  }
  return {
    created,
    databases: databases.map(({ name, stores }) => ({
      name,
      stores: stores.map(({ name, entries }) => ({
        name,
        entries: entries.map(([key, value]) => [key, get(value)]),
      })),
    })),
  }
}

const listed = (rows) => rows.every((row) => typeof row?.id === 'string')
const plain = (rows) => rows.every((row) => typeof row === 'string')

// Restoring only adds. Lists gain the records they are missing, and anything this
// browser already has under the same name or ID stays as it is.
export function mergeValue(current, incoming) {
  if (current === undefined)
    return { value: incoming, added: Array.isArray(incoming) ? incoming.length : 1 }
  if (Array.isArray(current) && Array.isArray(incoming)) {
    const both = [...current, ...incoming]
    const key = listed(both) ? (row) => row.id : plain(both) ? (row) => row : null
    if (key) {
      const have = new Set(current.map(key))
      const missing = incoming.filter((row) => !have.has(key(row)))
      if (missing.length) return { value: [...current, ...missing], added: missing.length }
    }
  }
  return { added: 0 }
}

// Files puts a picture's ID and address into markup. Refuse a file that could
// break out of it, since a script here could use the paired local runner.
export function checkFileRecords(rows) {
  if (rows === undefined) return
  const safe = (text) => typeof text === 'string' && !/["<>]/.test(text)
  if (
    !Array.isArray(rows) ||
    !rows.every((row) => safe(row?.id) && (row.src === undefined || safe(row.src)))
  )
    throw Error('This backup holds a file record that the studio did not write.')
}
