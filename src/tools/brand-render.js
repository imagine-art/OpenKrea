import {
  AD_LAYOUTS,
  planAd,
  themeFrom,
  readableOn,
  coverCrop,
  exportName,
} from '../local/vendor/ads/layout.ts'
import { drawPlan, measureText } from '../local/vendor/ads/render.ts'
import { loadImage, surface } from './references.js'

export { AD_LAYOUTS, exportName }

export async function renderCreative({ item, ratio, variant }, kit, layout, signal, background) {
  const [photo, logo] = await Promise.all([
    loadImage(item.image),
    kit.logo && loadImage(kit.logo),
    document.fonts.ready,
  ])
  signal.throwIfAborted()
  const theme = {
    ...themeFrom({ colors: kit.colors, fonts: { heading: kit.font } }),
    accent: kit.accent,
    onAccent: readableOn(kit.accent),
  }
  const start = AD_LAYOUTS.findIndex((option) => option.id === layout)
  const chosen = AD_LAYOUTS[(start + variant) % AD_LAYOUTS.length].id
  const headline = item.headline.trim() || kit.title.trim() || item.name.trim()
  const plan = planAd({
    ratio,
    layout: chosen,
    content: {
      headline,
      body: item.claim,
      cta: kit.cta,
      brand: kit.brand,
    },
    theme,
    image: { w: photo.width, h: photo.height },
    logo: logo ? { w: logo.width, h: logo.height } : null,
    measure: measureText,
  })
  // Never shorten an approved statement or lose its qualifier when the layout is tight.
  const complete = (box, original) =>
    (box?.lines.join('') || '').replace(/\s/g, '') === original.replace(/\s/g, '')
  if (!complete(plan.body, item.claim) || !complete(plan.headline, headline) ||
      !complete(plan.cta?.text, kit.cta))
    throw Error('Shorten the headline, claim or button text for ' + item.name + ' so it fits.')
  if (plan.body && plan.cta && plan.body.y + plan.body.lines.length * plan.body.lineHeight > plan.cta.y)
    throw Error('Choose a shorter claim for ' + item.name + ' or try the overlay layout.')
  const canvas = surface(plan.w, plan.h)
  const rect = plan.image
  if (chosen === 'overlay') {
    plan.headline.color = kit.ink
    if (plan.body) plan.body.color = kit.ink
    if (plan.brand) plan.brand.color = kit.ink
  }
  if (plan.scrim) plan.scrim.to = 'rgba(0,0,0,' + kit.shade / 100 + ')'
  const focus = { x: kit.focus / 100, y: 0.5 }
  Object.assign(rect, coverCrop(photo.width, photo.height, rect.w, rect.h, focus))
  let visual = photo
  if (background) {
    // Keep the actual product shot on top of the generated backdrop.
    visual = surface(rect.w, rect.h)
    const ctx = visual.getContext('2d')
    const crop = coverCrop(background.width, background.height, visual.width, visual.height)
    ctx.drawImage(background, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, visual.width, visual.height)
    const scale = Math.min(visual.width / photo.width, visual.height / photo.height) * 0.68
    const w = photo.width * scale, h = photo.height * scale
    const y = (visual.height - h) * (chosen === 'overlay' ? 0.25 : 0.5)
    ctx.shadowColor = 'rgba(0,0,0,.35)'
    ctx.shadowBlur = 26
    ctx.drawImage(photo, (visual.width - w) * focus.x, y, w, h)
    Object.assign(rect, { sx: 0, sy: 0, sw: visual.width, sh: visual.height })
  }
  drawPlan(canvas.getContext('2d'), plan, visual, logo)
  return canvas
}

export function asPNG(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(Error('Could not export the picture. Try a smaller batch.')), 'image/png')
  })
}
