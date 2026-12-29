import { test } from 'node:test'
import assert from 'node:assert/strict'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { publishFile } from '../publish-file.mjs'

const failWith = (code) => async () => {
  throw Object.assign(Error(code), { code })
}
async function folder(t) {
  const directory = await mkdtemp(join(tmpdir(), 'publish-'))
  t.after(() => rm(directory, { recursive: true, force: true }))
  const temp = join(directory, 'model.partial')
  await writeFile(temp, 'verified')
  return { directory, temp, final: join(directory, 'model.safetensors') }
}

for (const code of [undefined, 'ENOTSUP', 'EPERM', 'EISDIR']) {
  const drive = code ? 'a drive without hard links (' + code + ')' : 'a drive with hard links'
  const args = code ? [failWith(code)] : []

  test('a verified model is published on ' + drive, async (t) => {
    const { directory, temp, final } = await folder(t)
    await publishFile(temp, final, ...args)
    assert.deepEqual(await readdir(directory), ['model.safetensors'])
    assert.equal(await readFile(final, 'utf8'), 'verified')
  })

  test('an existing model is never replaced on ' + drive, async (t) => {
    const { temp, final } = await folder(t)
    await writeFile(final, 'existing')
    await assert.rejects(publishFile(temp, final, ...args), { code: 'EEXIST' })
    assert.equal(await readFile(final, 'utf8'), 'existing')
    assert.equal(await readFile(temp, 'utf8'), 'verified')
  })
}

test('a failed rename leaves no empty model behind', async (t) => {
  const { directory, temp, final } = await folder(t)
  await rm(temp)
  await assert.rejects(publishFile(temp, final, failWith('ENOTSUP')), { code: 'ENOENT' })
  assert.deepEqual(await readdir(directory), [])
})

test('other link errors are reported and keep the download', async (t) => {
  const { directory, temp, final } = await folder(t)
  await assert.rejects(publishFile(temp, final, failWith('ENOSPC')), { code: 'ENOSPC' })
  assert.deepEqual(await readdir(directory), ['model.partial'])
})
