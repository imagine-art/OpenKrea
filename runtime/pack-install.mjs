import lockfile from 'proper-lockfile'
import { publishFile } from './publish-file.mjs'
import { createReadStream } from 'node:fs'
import { mkdir, lstat, open, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream/promises'

async function inspect(path) {
  try {
    const entry = await lstat(path)
    if (!entry.isFile() || entry.nlink !== 1) throw Error('Choose a regular model file in your model folder.')
    return entry
  } catch (error) {
    if (error.code === 'ENOENT') return null
    throw error
  }
}

async function verify(path, expected, signal) {
  const info = await inspect(path)
  if (!info || info.size !== expected.size) return false
  // The Hub returns Git object IDs for small repository files and SHA-256
  // digests for LFS weights. Never infer the hash algorithm from a response.
  const hash = createHash(expected.gitBlob ? 'sha1' : 'sha256')
  if (expected.gitBlob) hash.update('blob ' + expected.size + '\0')
  for await (const chunk of createReadStream(path, { signal })) hash.update(chunk)
  return hash.digest('hex') === (expected.gitBlob || expected.sha)
}

// Publish one verified component at a time. A following attempt can keep prior components
// and resume an interrupted network transfer from a private partial file.
export async function installPack(model, checkpointDirectory, report, source, signal) {
  const base = join(checkpointDirectory, '..')
  let release
  try {
    release = await lockfile.lock(base, {
      lockfilePath: join(base, '.studio-' + model.id + '.lock'),
      stale: 120000,
      update: 10000,
    })
  } catch (error) {
    if (error.code === 'ELOCKED')
      throw Error('Another studio is installing this model. Check again after it finishes.')
    throw error
  }
  let completed = 0
  try {
    for (const spec of model.files) {
      signal?.throwIfAborted()
      const dir = join(base, spec.folder)
      await mkdir(dir, { recursive: true })
      const final = join(dir, spec.name)
      const temp = join(dir, '.' + (spec.gitBlob || spec.sha) + '.partial')
      const progress = (bytes) => report(Math.min(99, Math.floor(((completed + bytes) * 100) / model.size)))
      if (await inspect(final)) {
        if (!(await verify(final, spec, signal)))
          throw Error('A model file has a different version. Move it aside in ComfyUI before trying again.')
      } else {
        let bytes = (await inspect(temp))?.size ?? 0
        if (bytes > spec.size) {
          await rm(temp)
          bytes = 0
        }
        progress(bytes)
        if (bytes < spec.size) {
          const stream = await source(
            { ...spec, repo: spec.repo ?? model.repo, revision: spec.revision ?? model.revision },
            bytes,
          )
          const file = await open(temp, bytes ? 'a' : 'wx', 0o600)
          await pipeline(
            stream,
            async function* (chunks) {
              for await (const chunk of chunks) {
                bytes += chunk.length
                if (bytes > spec.size) throw Error('The download was larger than expected. Please retry.')
                progress(bytes)
                yield chunk
              }
            },
            file.createWriteStream(),
            { signal },
          )
        }
        if (bytes < spec.size) throw Error('The download stopped. Select Download again to resume.')
        if (!(await verify(temp, spec, signal))) {
          await rm(temp, { force: true })
          throw Error('The download failed verification. Please retry.')
        }
        await publishFile(temp, final)
      }
      completed += spec.size
      progress(0)
    }
    report(100)
  } finally {
    await release()
  }
}
