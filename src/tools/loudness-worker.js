import { matchLoudness, measure } from './loudness.js'

self.onmessage = ({ data: { channels, rate, target } }) => {
  try {
    const result = target === undefined ? { before: measure(channels, rate) } : matchLoudness(channels, rate, target)
    self.postMessage({ result }, result.channels?.map((samples) => samples.buffer) || [])
  } catch (error) {
    self.postMessage({ error: error.message })
  }
}
