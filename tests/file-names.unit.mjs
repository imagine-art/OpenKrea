import test from 'node:test'
import assert from 'node:assert/strict'
import { extension, filename, renamed } from '../src/tools/file-names.js'

const upload = (title, mime = '') => ({ id: '01234567-89', kind: 'attachment', blobKey: 'attachment-1', title, mime })
const pdf = new Blob([], { type: 'application/pdf' })
const unknown = new Blob([])

test('a new name keeps the extension of an uploaded file', () => {
  const cases = [
    ['notes.pdf', 'Plan', 'Plan.pdf'],
    ['notes.pdf', 'Plan v1.2', 'Plan v1.2.pdf'],
    ['notes.pdf', 'Plan v1.2 final', 'Plan v1.2 final.pdf'],
    ['notes.pdf', 'Plan.PDF', 'Plan.PDF'],
    ['photo.jpeg', 'Beach.jpg', 'Beach.jpg'],
    // The browser knows no type for these, so only the first name has it.
    ['layers.psd', 'Poster', 'Poster.psd'],
    ['backup.001', 'Archive', 'Archive.001'],
    ['README', 'Read this first', 'Read this first'],
  ]
  for (const [from, to, expected] of cases) assert.equal(renamed(upload(from), to), expected)
  assert.equal(renamed({ kind: 'generation', title: 'A.png' }, 'Harbor'), 'Harbor')
})

test('files renamed by an earlier version get their extension back from their type', () => {
  assert.equal(filename(upload('Plan v1.2 final'), pdf), 'Plan v1.2 final.pdf')
  assert.equal(filename(upload('Plan v1.2'), pdf), 'Plan v1.2.pdf')
  assert.equal(filename(upload('a/b.pdf'), pdf), 'a-b.pdf')
  assert.equal(filename(upload('README'), unknown), 'README')
  assert.equal(filename(upload('.gitignore'), unknown), '.gitignore')
  assert.equal(filename({ id: '0123456789', kind: 'image', title: 'Canvas' }, new Blob([], { type: 'image/png' })), 'openkrea-01234567.png')
  assert.equal(extension('take', 'audio/webm;codecs=opus'), 'webm')
})

test('a long name is shortened before its extension', () => {
  const name = filename(upload('x'.repeat(300) + '.pdf'), pdf, 120)
  assert.equal(name.length, 120)
  assert.ok(name.endsWith('x.pdf'))
  assert.equal(renamed(upload('notes.pdf'), 'y'.repeat(300)).length, 255)
})
