import { link, open, rename, rm } from 'node:fs/promises'

// exFAT and FAT drives have no hard links. The error differs by system:
// ENOTSUP on macOS, EPERM on Linux and EISDIR on Windows.
const noHardLinks = new Set(['ENOTSUP', 'EOPNOTSUPP', 'ENOSYS', 'EPERM', 'EISDIR'])

// Give a verified file its final name without ever replacing an existing file.
export async function publishFile(temp, final, hardLink = link) {
  try {
    await hardLink(temp, final)
  } catch (error) {
    if (!noHardLinks.has(error.code)) throw error
    // Creating the name exclusively fails if another install won the race.
    // After that, the rename can only replace our own empty file.
    await (await open(final, 'wx', 0o600)).close()
    try {
      await rename(temp, final)
    } catch (failure) {
      await rm(final, { force: true })
      throw failure
    }
    return
  }
  await rm(temp)
}
