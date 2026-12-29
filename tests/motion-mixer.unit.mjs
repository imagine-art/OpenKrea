import test from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from './sound-fixture.mjs'
import { combineTracks, mixer } from '../src/tools/motion-mixer.js'
import { parseMotion, createMotion } from '../src/tools/motion-engine.js'
import { assignTracks, soundtrack, rate, mixChannel, parseTrack } from '../src/tools/motion-audio-model.js'

// An in-memory PCM sink for checking channel arithmetic without a browser.
class Samples {
  constructor({ sampleRate, length, numberOfChannels }) {
    this.sampleRate = sampleRate
    this.length = length
    this.numberOfChannels = numberOfChannels
    this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }
  getChannelData(index) { return this.data[index] }
}
globalThis.AudioBuffer = Samples

test('fades follow the audible samples after trimming, offset and timeline clipping', () => {
  const source = new Float32Array(10).fill(1)
  const output = new Float32Array(7)
  const track = { start: 2 / rate, end: 10 / rate, offset: 2 / rate, volume: 50 }
  mixChannel(source, output, { ...track, fadeIn: 2 / rate, fadeOut: 2 / rate })
  assert.deepEqual([...output], [0, 0, 0, 0.25, 0.5, 0.25, 0])
  mixChannel(source, output, { ...track, fadeIn: 4 / rate, fadeOut: 4 / rate })
  assert.deepEqual([...output], [0, 0, 0, 0.125, 0.25, 0.125, 0])
  mixChannel(source, output, track)
  assert.deepEqual([...output], [0, 0, 0.5, 0.5, 0.5, 0.5, 0.5])
})

test('motion projects round-trip independent fades and reject invalid durations', async () => {
  const src = 'data:audio/wav;base64,' + (await fixture()).buffer.toString('base64')
  const track = { name: 'Room', src, start: 0, end: 1, offset: 0, volume: 100 }
  const project = createMotion()
  assignTracks(project, [{ ...track, fadeIn: 0.2 }, { ...track, fadeOut: 0.5 }])
  assert.deepEqual(parseMotion(JSON.parse(JSON.stringify(project))), project)
  assert.deepEqual(parseTrack({ ...track, fadeIn: 0 }, 1), track)
  for (const value of [-1, 46, null, '1', Infinity, NaN]) {
    assert.throws(() => parseTrack({ ...track, fadeOut: value }, 1), /Invalid audio/)
  }
})

test('waveform sum duplicates mono to stereo and clips after summing', () => {
  const mono = new Samples({ numberOfChannels: 1, sampleRate: rate, length: 2 })
  const stereo = new Samples({ numberOfChannels: 2, sampleRate: rate, length: 2 })
  mono.data[0].set([0.75, -0.75])
  stereo.data[0].set([-0.75, 0.75])
  stereo.data[1].set([0.25, -0.25])
  const sound = combineTracks([mono, mono, stereo])
  assert.deepEqual([...sound.data[0]], [0.75, -0.75])
  assert.deepEqual([...sound.data[1]], [1, -1])
})

test('project import, mix duration and independent offsets survive multiple tracks', async () => {
  const src = 'data:audio/wav;base64,' + (await fixture()).buffer.toString('base64')
  const item = { name: 'First', src, start: 0.2, end: 0.4, offset: 0, volume: 50 }
  const project = createMotion()
  assignTracks(project, [item, { ...item, name: 'Second', offset: 0.5 }])
  const clean = parseMotion(JSON.parse(JSON.stringify(project)))
  assert.deepEqual(clean, project)
  const tracks = soundtrack(clean)
  const render = mixer()
  const samples = render(tracks, 1)
  assert.equal(samples.length, rate)
  const channel = samples.getChannelData(0)
  assert.deepEqual(channel.slice(0, 9600), channel.slice(24000, 33600))
  assert.ok(channel.slice(0, 9600).some(Boolean))
  assert.ok(!channel.slice(9600, 24000).some(Boolean))
  assert.equal(render(tracks, 1), samples)
  assert.equal(render(tracks, 2).length, rate * 2)
  assert.throws(() => parseMotion({ ...project, extraAudio: [item, item, item, item] }), /audio/)
  assert.throws(() => parseMotion({ ...project, extraAudio: [{ ...item, offset: 9 }] }), /audio/)
  assert.throws(() => parseMotion({ ...project, extraAudio: [{ ...item, src: 'https://invalid.example/' }] }), /audio/)
  assignTracks(project, [])
  assert.equal(project.audio, undefined)
  assert.equal(project.extraAudio, undefined)
})
