import { parse } from 'parse5'
import { siteURL } from './brand-source.js'

const clean = (s) => s?.replace(/\s+/g, ' ').trim() || ''
function cssColors(value, colors) {
  for (const [, hex, red, green, blue] of value.matchAll(
    /#([0-9a-f]{6}|[0-9a-f]{3})\b|rgb\(\s*(\d{1,3})[,\s]+(\d{1,3})[,\s]+(\d{1,3})\s*\)/gi,
  )) {
    if (colors.size >= 18) break
    if (hex)
      colors.add('#' + (hex.length === 3 ? [...hex].map((x) => x + x).join('') : hex).toLowerCase())
    else if ([red, green, blue].every((n) => +n <= 255))
      colors.add('#' + [red, green, blue].map((n) => (+n).toString(16).padStart(2, '0')).join(''))
  }
}

// A name such as #add before an opening brace selects an element. It is not a color.
const withoutSelectors = (css) =>
  css.split(/(?<=[;{}])/).filter((part) => !part.endsWith('{')).join('')

// parse5 builds plain data. No imported element, script, CSS or link enters the DOM.
export function extractBrand(html, base) {
  const metadata = new Map(),
    colors = new Set(),
    logos = []
  const stack = [[parse(html), '']]
  let title = '',
    heading = '',
    cta = '',
    actionDone = false,
    hasHeading = false
  while (stack.length) {
    const [node, parent] = stack.pop()
    const tag = node.tagName
    if (['template', 'script', 'noscript', 'iframe', 'object', 'svg'].includes(tag)) continue
    const attrs = Object.fromEntries((node.attrs || []).map((a) => [a.name, a.value]))
    if (tag === 'meta' && attrs.content) {
      const key = (attrs.property || attrs.name || '').toLowerCase()
      if (!metadata.has(key)) metadata.set(key, clean(attrs.content))
    }
    if (tag === 'link' && /\bicon\b/i.test(attrs.rel) && attrs.href)
      logos.push(['Icon', attrs.href])
    if (
      tag === 'img' &&
      /logo|wordmark/i.test(
        [attrs.class, attrs.id, attrs.alt, attrs.src?.slice(0, 180)].join(' '),
      ) &&
      attrs.src
    )
      logos.push(['Logo', attrs.src])
    if (attrs.style) cssColors(attrs.style, colors)
    let context = parent
    if (tag === 'title' || tag === 'style') context = tag
    if (tag === 'h1' && !hasHeading) {
      context = tag
      hasHeading = true
    }
    if ((tag === 'button' || tag === 'a') && !actionDone) {
      context = 'action'
      stack.push([{ nodeName: 'end-action' }, ''])
    }
    if (node.nodeName === 'end-action') {
      if (
        /\b(shop|try|explore|buy|order|discover|start|get|join|book|learn|subscribe|sign up)\b/i.test(
          cta,
        )
      )
        actionDone = true
      else cta = ''
    }
    if (node.nodeName === '#text') {
      if (context === 'title') title += node.value
      if (context === 'h1') heading += node.value
      if (context === 'action') cta += node.value
      if (context === 'style') cssColors(withoutSelectors(node.value), colors)
    }
    for (let i = (node.childNodes?.length || 0) - 1; i >= 0; i--)
      stack.push([node.childNodes[i], context])
  }
  const meta = (...keys) => keys.map((key) => metadata.get(key)).find(Boolean) || ''
  const accent = new Set()
  cssColors(meta('theme-color', 'msapplication-tilecolor'), accent)
  const choices = new Map()
  const origin = base || meta('og:url') || undefined
  const sources = [
    ['Logo', meta('og:logo', 'logo')],
    ...logos,
    ['Social preview', meta('og:image:secure_url', 'og:image', 'twitter:image')],
  ]
  for (const [label, raw] of sources) {
    if (!raw || choices.size >= 10) continue
    try {
      const embedded = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(raw)
      if (!embedded && raw.length > 2048) continue
      const value = embedded ? raw : siteURL(raw, origin)
      if (!embedded && /\.(?:svg|ico)(?:\?|$)/i.test(value)) continue
      if (!choices.has(value)) choices.set(value, { label, value, embedded })
    } catch {
      /* Relative local paths and unsupported schemes require a manual upload. */
    }
  }
  const name = meta('og:site_name', 'application-name') || clean(title).split(/\s+[|–—-]\s+/)[0]
  const headline =
    clean(heading) ||
    meta('og:title', 'twitter:title') ||
    clean(title) ||
    meta('description', 'og:description')
  return {
    brand: name.slice(0, 44),
    title: headline.slice(0, 56),
    cta: clean(cta).slice(0, 28),
    description: meta('description', 'og:description').slice(0, 250),
    colors: [...new Set([...accent, ...colors])].slice(0, 6),
    logos: [...choices.values()],
  }
}
