import { wrapText } from '../local/vendor/ads/layout.ts'

// These scripts put no spaces between words, so a line may end after any character.
const unspaced = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u

/**
 * Break text into lines of real, undistorted letters. Typed line breaks are kept. The letters
 * get smaller, down to half size, only when the text needs more than `max` lines or a word is
 * wider than a line. No text is ever left out.
 */
export function fitLines(ctx, text, { width, size, font, max = 3 }) {
  const paragraphs = text.split('\n').filter((part) => part.trim())
  const measure = (part, style) => {
    ctx.font = style
    return ctx.measureText(part).width
  }
  const words = paragraphs.flatMap((part) => part.split(/\s+/)).filter((word) => !unspaced.test(word))
  for (let px = size; ; px = Math.max(size / 2, px * 0.94)) {
    const style = font(px)
    const lines = paragraphs.flatMap((part) => wrapText(part, width, style, measure))
    const whole = words.every((word) => measure(word, style) <= width)
    if ((whole && lines.length <= max) || px <= size / 2) {
      ctx.font = style
      return { lines, font: style, step: px * 1.15, height: Math.max(0, lines.length - 1) * px * 1.15 }
    }
  }
}

/** Draw fitted lines. `y` is the baseline of the first one. */
export function drawLines(ctx, { lines, font, step }, x, y) {
  ctx.font = font
  lines.forEach((line, i) => ctx.fillText(line, x, y + i * step))
}
