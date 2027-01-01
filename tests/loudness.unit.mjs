import assert from 'node:assert/strict'
import test from 'node:test'
import { integratedLoudness, matchLoudness, measure, truePeak } from '../src/tools/loudness.js'

const tone = (rate, seconds, level, frequency = 997, phase = 0) =>
  Float32Array.from({ length: rate * seconds }, (_, i) => level * Math.sin((2 * Math.PI * frequency * i) / rate + phase))
const near = (actual, expected, within = 0.1) =>
  assert.ok(Math.abs(actual - expected) <= within, actual + ' is not within ' + within + ' of ' + expected)

test('reference tones read as the standard says at every sample rate', () => {
  // BS.1770: a full-scale 997 Hz sine in one channel is -3.01 LUFS, in two channels 0 LUFS.
  for (const rate of [44100, 48000, 96000]) {
    near(integratedLoudness([tone(rate, 3, 1)], rate), -3.01)
    near(integratedLoudness([tone(rate, 3, 1), tone(rate, 3, 1)], rate), 0)
    near(integratedLoudness([tone(rate, 3, 0.1)], rate), -23.01)
  }
})

test('pauses and quiet passages do not lower the reading', () => {
  const rate = 48000
  // Blocks that straddle the edge of the tone count too, so allow a little less.
  const sound = new Float32Array(rate * 12)
  sound.set(tone(rate, 4, 0.1))
  near(integratedLoudness([sound], rate), -23.01, 0.3)
  sound.set(tone(rate, 8, 0.003), rate * 4)
  near(integratedLoudness([sound], rate), -23.01, 0.3)
  assert.equal(integratedLoudness([new Float32Array(rate)], rate), -Infinity)
})

test('peaks between two samples are found', () => {
  // At a quarter of the sample rate and 45 degrees, no sample is above 0.707.
  const samples = tone(48000, 1, 1, 12000, Math.PI / 4)
  near(Math.max(...samples), Math.SQRT1_2, 0.001)
  near(truePeak([samples]), 1, 0.05)
})

// Steady sound with a short, much louder click every half second.
function clicks(rate) {
  const sound = tone(rate, 6, 0.04, 330)
  for (let i = 0; i < sound.length; i++) {
    const time = (i / rate) % 0.5
    sound[i] += 0.3 * Math.exp(-90 * time) * Math.sin(2 * Math.PI * 1800 * time)
  }
  return sound
}

test('a quiet recording reaches its target with every peak under the ceiling', () => {
  for (const rate of [44100, 48000])
    for (const target of [-14, -16, -23]) {
      const source = [clicks(rate).map((value) => value * 0.3)]
      const copy = source[0].slice()
      const result = matchLoudness(source, rate, target)
      const level = measure(result.channels, rate)
      near(level.loudness, target, 0.2)
      assert.ok(level.peak <= -0.99, 'peak ' + level.peak)
      assert.equal(result.reached, true)
      assert.deepEqual(source[0], copy)
    }
})

test('both channels share the limiter, so the balance stays the same', () => {
  const left = clicks(48000)
  const { channels } = matchLoudness([left, left.map((value) => value / 2)], 48000, -14)
  for (let i = 0; i < left.length; i += 97) near(channels[1][i], channels[0][i] / 2, 1e-6)
})

test('a loud recording is only turned down, sample by sample', () => {
  const source = tone(48000, 2, 0.9)
  const { channels } = matchLoudness([source], 48000, -23)
  const ratio = channels[0][1000] / source[1000]
  for (let i = 1; i < source.length; i += 501) near(channels[0][i], source[i] * ratio, 1e-6)
})

test('a level that needs heavy limiting stops early and says so', () => {
  const sound = tone(48000, 4, 0.001)
  for (let i = 0; i < 4; i++) sound[20000 + i * 40000] = 0.9
  const result = matchLoudness([sound], 48000, -14)
  assert.equal(result.reached, false)
  assert.ok(result.after.peak <= -0.99)
})

test('silence and very short sounds are refused', () => {
  assert.throws(() => matchLoudness([new Float32Array(48000)], 48000, -14), /too quiet/)
  assert.throws(() => matchLoudness([tone(48000, 0.25, 0.5)], 48000, -14), /0\.4 seconds/)
})
