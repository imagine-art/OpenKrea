import test from 'node:test'
import assert from 'node:assert/strict'
import { activeCaptions, formatCaptionTime, formatSrt, parseSrt, validateCaptions } from '../src/tools/sequence-captions.js'

test('SRT parses multiline cues, accepts dot milliseconds and round-trips', () => {
  const source = '\uFEFF1\r\n00:00:00,500 --> 00:00:02.250 position:50%\r\nFirst line\r\nSecond line\r\n\r\n2\r\n00:00:02,500 --> 00:00:04,000\r\nAfter the cut\r\n'
  const cues = parseSrt(source, 4)
  assert.deepEqual(cues, [
    { start: 0.5, end: 2.25, text: 'First line\nSecond line' },
    { start: 2.5, end: 4, text: 'After the cut' },
  ])
  const output = formatSrt([...cues].reverse())
  assert.equal(output, '1\n00:00:00,500 --> 00:00:02,250\nFirst line\nSecond line\n\n2\n00:00:02,500 --> 00:00:04,000\nAfter the cut\n')
  assert.deepEqual(parseSrt(output, 4), cues)
  assert.equal(formatCaptionTime(3661.007), '01:01:01,007')
})

test('SRT errors name the cue that needs a fix', () => {
  assert.throws(() => parseSrt('', 5), /empty/)
  assert.throws(() => parseSrt('1\nText only', 5), /Cue 1 has no timing row/)
  assert.throws(() => parseSrt('1\n00:00:00,000 --> 00:00:02,000', 5), /Cue 1 has no text/)
  assert.throws(() => parseSrt('00:00:00,000 --> 00:00:01,000\nNo number', 5), /Cue 1 needs a number row/)
  assert.throws(() => parseSrt('1\n00:00:03,000 --> 00:00:02,000\nBackwards', 5), /Cue 1 must end after/)
  assert.throws(() => parseSrt('1\n00:00:01,000 --> 00:00:02,000\nA\n\n2\n00:00:04,000 --> 00:00:06,000\nB', 5), /Cue 2 ends outside the movie/)
  assert.throws(() => validateCaptions([{ start: 0, end: 1, text: 'ok' }].concat(Array.from({ length: 200 }, () => ({ start: 0, end: 1, text: 'x' }))), 5), /up to 200/)
})

test('active captions follow the timeline across shot cuts', () => {
  const cues = parseSrt('1\n00:00:00,500 --> 00:00:02,000\nOne\n\n2\n00:00:02,000 --> 00:00:04,000\nTwo', 4)
  assert.deepEqual(activeCaptions(cues, 0).map((c) => c.text), [])
  assert.deepEqual(activeCaptions(cues, 1.5).map((c) => c.text), ['One'])
  assert.deepEqual(activeCaptions(cues, 2).map((c) => c.text), ['Two'])
  assert.deepEqual(activeCaptions(cues, 4).map((c) => c.text), [])
})
