import { gifEncoder, paletteBuilder } from './gif-encoder.js'

let builder, gif
onmessage = ({ data }) => {
  const { type, pixels, delay, options } = data
  let reply
  if (type === 'open') {
    builder = paletteBuilder(options.colors)
    gif = undefined
  }
  if (type === 'sample') builder.add(pixels)
  if (type === 'encode') gif = gifEncoder({ ...options, palette: builder.finish() })
  if (type === 'frame') gif.add(pixels, delay)
  if (type === 'finish') reply = gif.finish()
  postMessage({ size: gif?.size, reply }, reply ? [reply.buffer] : [])
}
