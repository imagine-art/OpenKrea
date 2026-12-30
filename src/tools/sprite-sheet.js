export function spriteLayout(count, frameWidth, frameHeight, { columns = 4, padding = 0 } = {}) {
  const safeColumns = Math.max(1, Math.min(count || 1, Math.floor(columns) || 1))
  const rows = Math.max(1, Math.ceil(count / safeColumns))
  return {
    columns: safeColumns,
    rows,
    width: safeColumns * frameWidth + (safeColumns + 1) * padding,
    height: rows * frameHeight + (rows + 1) * padding,
  }
}

export function spriteManifest(count, seconds, frameRate, layout) {
  return {
    frameRate,
    duration: seconds,
    frames: Array.from({ length: count }, (_, index) => ({
      filename: 'frame-' + String(index).padStart(4, '0') + '.png',
      frame: index,
      x: layout.padding + (index % layout.columns) * (layout.frameWidth + layout.padding),
      y: layout.padding + Math.floor(index / layout.columns) * (layout.frameHeight + layout.padding),
      w: layout.frameWidth,
      h: layout.frameHeight,
      duration: 1 / frameRate,
    })),
  }
}

export function drawSpriteSheet(frames, { frameWidth, frameHeight, columns = 4, padding = 0 } = {}) {
  const layout = spriteLayout(frames.length, frameWidth, frameHeight, { columns, padding })
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  frames.forEach((frame, index) => {
    const x = padding + (index % layout.columns) * (frameWidth + padding)
    const y = padding + Math.floor(index / layout.columns) * (frameHeight + padding)
    ctx.drawImage(frame, x, y, frameWidth, frameHeight)
  })
  return { canvas, layout: { ...layout, frameWidth, frameHeight, padding } }
}
