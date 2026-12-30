const clamp = (value, low, high) => Math.max(low, Math.min(high, value))

export function normalizeMask(mask) {
  const start = Math.max(0, Number(mask.start) || 0)
  const end = Math.max(start, Number.isFinite(+mask.end) ? +mask.end : Infinity)
  return {
    x: clamp(Number(mask.x) || 0, 0, 1),
    y: clamp(Number(mask.y) || 0, 0, 1),
    width: clamp(Number(mask.width) || 0, 0, 1),
    height: clamp(Number(mask.height) || 0, 0, 1),
    mode: mask.mode === 'blur' ? 'blur' : 'pixelate',
    strength: clamp(Number(mask.strength) || 12, 2, 80),
    start,
    end,
  }
}

export function activeMasks(masks = [], time = 0) {
  return masks.map(normalizeMask).filter((mask) => time >= mask.start && time <= mask.end)
}

export function paintPrivacyMasks(ctx, masks = [], time = 0) {
  for (const mask of activeMasks(masks, time)) {
    const x = Math.round(mask.x * ctx.canvas.width)
    const y = Math.round(mask.y * ctx.canvas.height)
    const width = Math.round(mask.width * ctx.canvas.width)
    const height = Math.round(mask.height * ctx.canvas.height)
    if (width < 1 || height < 1) continue
    ctx.save()
    if (mask.mode === 'blur') {
      ctx.filter = 'blur(' + mask.strength + 'px)'
      ctx.drawImage(ctx.canvas, x, y, width, height, x, y, width, height)
    } else {
      const size = Math.max(2, Math.round(mask.strength))
      const small = document.createElement('canvas')
      small.width = Math.max(1, Math.ceil(width / size))
      small.height = Math.max(1, Math.ceil(height / size))
      small.getContext('2d').drawImage(ctx.canvas, x, y, width, height, 0, 0, small.width, small.height)
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(small, 0, 0, small.width, small.height, x, y, width, height)
      ctx.imageSmoothingEnabled = true
    }
    ctx.restore()
  }
}
