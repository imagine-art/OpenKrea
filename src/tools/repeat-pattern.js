const modes = new Set(['grid', 'brick', 'half-drop', 'mirror'])

export function patternLayout(width, height, { mode = 'grid', scale = 1, gap = 0 } = {}) {
  const kind = modes.has(mode) ? mode : 'grid'
  const w = Math.max(1, Math.round(width * Math.max(.05, scale) + gap))
  const h = Math.max(1, Math.round(height * Math.max(.05, scale) + gap))
  return { mode: kind, width: w, height: h, columns: kind === 'brick' || kind === 'half-drop' ? 2 : 1 }
}

export function repeatPositions(layout, viewportWidth, viewportHeight) {
  const points = []
  const rows = Math.ceil(viewportHeight / layout.height) + 1
  const cols = Math.ceil(viewportWidth / layout.width) + 1
  for (let row = -1; row < rows; row++)
    for (let col = -1; col < cols; col++) {
      let x = col * layout.width, y = row * layout.height
      if (layout.mode === 'brick' && row % 2) x -= layout.width / 2
      if (layout.mode === 'half-drop' && row % 2) y -= layout.height / 2
      points.push({ x, y, mirror: layout.mode === 'mirror' && (row + col) % 2 !== 0 })
    }
  return points
}

export function paintPattern(ctx, source, options = {}) {
  const layout = patternLayout(source.width, source.height, options)
  for (const point of repeatPositions(layout, ctx.canvas.width, ctx.canvas.height)) {
    ctx.save()
    if (point.mirror) {
      ctx.translate(point.x + source.width, point.y)
      ctx.scale(-1, 1)
      ctx.drawImage(source, 0, 0)
    } else ctx.drawImage(source, point.x, point.y)
    ctx.restore()
  }
  return layout
}
