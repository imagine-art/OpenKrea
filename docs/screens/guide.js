const all = globalThis.screenGuide
const hosted =
  /^https?:$/.test(location.protocol) && /\/screen-guide\/(?:index\.html)?$/.test(location.pathname)
const $ = (id) => document.getElementById(id)
const colors = {
  OpenFal: '#1c5ae6',
  OpenKrea: '#262626',
  OpenHeyGen: '#885cf7',
  OpenHiggsfield: '#97bd22',
}
for (const key of new Set(all.map((r) => r[0]))) $('studio').add(new Option(key, key))
const title = (s) =>
  decodeURIComponent(s.slice(1))
    .replace(/^\//, '')
    .replace(/[?=&/]+/g, ' / ')
    .replaceAll('-', ' ')
    .replace(/(^|\s)\w/g, (m) => m.toUpperCase())
    .replace(/\b(Ai|Mcp|Gpu|Api|Ugc)\b/g, (t) => t.toUpperCase()) || 'Landing page'
const key = (r) => r[0] + '/' + r[1]
let rows = [],
  current = 0
function show(i, move = true) {
  if (!rows[i]) return
  const r = rows[i],
    [name, path, ...pictures] = r
  current = i
  for (const [j, item] of Array.from($('list').children).entries())
    item.setAttribute('aria-current', String(j === i))
  const list = $('list'),
    item = list.children[i]
  if (move) {
    const a = item.getBoundingClientRect(),
      b = list.getBoundingClientRect()
    if (a.top < b.top || a.bottom > b.bottom) list.scrollTop += a.top - b.top - b.height / 3
    if (a.left < b.left || a.right > b.right) list.scrollLeft += a.left - b.left - 6
  }
  $('title').textContent = title(path)
  $('brand').textContent = name + '   ·   ' + (i + 1) + ' / ' + rows.length
  $('brand').style.setProperty('--color', colors[name])
  $('route').textContent = path
  $('open').hidden = !hosted
  $('open').href = '../' + path
  $('home').href = hosted ? '../' : '../README.md'
  $('home').textContent = hosted ? '← ' + name : '← ' + name + ' manual'
  $('github').href =
    'https://github.com/imagine-art/' + name + '/blob/main/docs/media-sources.md#static-screen-guide'
  $('prev').disabled = i === 0
  $('next').disabled = i === rows.length - 1
  $('copy').textContent = hosted ? 'Copy link' : 'Copy route'
  for (const [j, id] of ['large', 'small'].entries()) {
    const img = $(id)
    img.parentNode.href = img.src = pictures[j]
    img.alt = name + ' ' + title(path) + ' ' + (j ? 'phone' : 'desktop')
  }
  const params = new URLSearchParams({ screen: key(r) })
  if ($('studio').value) params.set('studio', $('studio').value)
  if ($('query').value) params.set('q', $('query').value)
  history.replaceState(null, '', '#' + params)
}
function filter(selected) {
  const words = $('query').value.trim().toLowerCase().split(/\s+/)
  rows = all.filter(
    ([name, path]) =>
      (!$('studio').value || name === $('studio').value) &&
      words.every((w) => (name + ' ' + path + ' ' + title(path)).toLowerCase().includes(w)),
  )
  $('count').textContent = rows.length
    ? rows.length + (rows.length === 1 ? ' screen' : ' screens')
    : 'No matches. Try another search.'
  $('panel').hidden = !rows.length
  $('list').replaceChildren(
    ...rows.map(([name, path], i) => {
      const btn = document.createElement('button'),
        label = document.createElement('small')
      label.textContent = name
      btn.append(label, title(path))
      btn.onclick = () => show(i, false)
      return btn
    }),
  )
  if (rows.length)
    show(
      Math.max(
        0,
        rows.findIndex((r) => key(r) === selected),
      ),
    )
  else history.replaceState(null, '', '#')
}
$('prev').onclick = () => show(current - 1)
$('next').onclick = () => show(current + 1)
$('studio').onchange = $('query').oninput = () => filter()
$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(hosted ? location.href : rows[current][1])
    $('copy').textContent = 'Copied'
  } catch {
    $('copy').textContent = 'Select the route above'
  }
}
document.addEventListener('keydown', (e) => {
  if (e.target.matches('input,select') || e.altKey || e.metaKey || e.ctrlKey) return
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault()
    show(current + (e.key === 'ArrowLeft' ? -1 : 1))
  }
})
const params = new URLSearchParams(location.hash.slice(1))
$('studio').value = params.get('studio') || ''
$('query').value = params.get('q') || ''
filter(params.get('screen'))
