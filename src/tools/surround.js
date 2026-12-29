// Browsers encode mono and stereo only, and Web Audio drops every channel after
// the second one for most layouts. In a film the center channel holds the speech.
const half = Math.SQRT1_2
// The left and right gain of each channel, in the order a decoder returns them.
const left = [1, 0]
const right = [0, 1]
const center = [half, half]
const backLeft = [half, 0]
const backRight = [0, half]
const bass = [0, 0]
const layouts = {
  3: [left, right, center],
  4: [left, right, backLeft, backRight],
  5: [left, right, center, backLeft, backRight],
  6: [left, right, center, bass, backLeft, backRight],
  7: [left, right, center, bass, center, backLeft, backRight],
  8: [left, right, center, bass, backLeft, backRight, backLeft, backRight],
}

// Return the one or two channels to play, save or encode.
export function stereo(buffer) {
  const count = buffer.numberOfChannels
  if (count < 3) return Array.from({ length: count }, (_, i) => buffer.getChannelData(i))
  const layout = layouts[count]
  if (!layout) throw Error('This sound has ' + count + ' channels. Use one with up to 8.')
  const sides = [new Float32Array(buffer.length), new Float32Array(buffer.length)]
  for (const [channel, gains] of layout.entries()) {
    const input = buffer.getChannelData(channel)
    for (const [side, gain] of gains.entries())
      if (gain) for (let i = 0; i < input.length; i++) sides[side][i] += input[i] * gain
  }
  let peak = 1
  for (const side of sides) for (const value of side) peak = Math.max(peak, Math.abs(value))
  // Lower the complete mix instead of clipping its loudest moments.
  if (peak > 1) for (const side of sides) for (let i = 0; i < side.length; i++) side[i] /= peak
  return sides
}
