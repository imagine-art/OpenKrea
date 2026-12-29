// Build the offline and hosted galleries from the route table in the media credits.
import { mkdir, readFile, writeFile, copyFile, stat } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { builtinTools } from '../src/tools/index.js'

const docs = dirname(fileURLToPath(import.meta.url))
const screens = join(docs, 'screens')
const md = await readFile(join(docs, 'media-sources.md'), 'utf8')
const rows = []
const paths = new Set()
const photos = []
// Keep the route for links and search, even when the tool is renamed.
const views = {
  '': 'Model setup',
  'setup=auto': 'Automatic setup',
  'setup=manual': 'Choose a model',
  'tab=apps': 'Run apps',
  'tab=examples': 'Demos',
  'tab=templates': 'Starters',
  'tab=filters': 'Quick filters',
}
for (const line of md.split('\n')) {
  if (!line.startsWith('| `#')) continue
  const route = line.split('`')[1]
  const images = Array.from(line.matchAll(/\(screens\/preview\/([a-zA-Z0-9._-]+\.jpg)\)/g), (m) => m[1])
  if (
    !route ||
    paths.has(route) ||
    images.length !== 2 ||
    !images[0].endsWith('-1440.jpg') ||
    !images[1].endsWith('-390.jpg')
  )
    throw Error('Expected a unique route followed by desktop and phone previews in ' + line)
  paths.add(route)
  for (const name of images) {
    if (!(await stat(join(screens, 'preview', name))).isFile()) throw Error('Missing screenshot ' + name)
    photos.push(name)
  }
  const [tool, query] = route.slice(1).split('?')
  const label = tool ? builtinTools[tool]?.label : views['']
  if (!label || (query && !views[query])) throw Error('Missing screen title for ' + route)
  const title = query ? label + ' · ' + views[query] : label
  rows.push(['OpenKrea', route, ...images.map((n) => 'preview/' + n), title])
}
if (!rows.length || new Set(photos).size !== rows.length * 2)
  throw Error('Expected a distinct pair of images for each route.')
const data = 'globalThis.screenGuide = ' + JSON.stringify(rows, null, 2) + '\n'
const manifest = join(screens, 'guide-data.js')
if (process.argv.includes('--site')) {
  if ((await readFile(manifest, 'utf8')) !== data)
    throw Error('Refresh the gallery with node docs/build-screen-guide.mjs')
  const dist = join(docs, '..', 'dist')
  await stat(join(dist, 'index.html'))
  const target = join(dist, 'screen-guide')
  await mkdir(join(target, 'preview'), { recursive: true })
  for (const name of ['guide.html', 'guide-data.js', 'guide.css', 'guide.js']) {
    await copyFile(join(screens, name), join(target, name === 'guide.html' ? 'index.html' : name))
  }
  for (const name of photos)
    await copyFile(join(screens, 'preview', name), join(target, 'preview', name))
} else await writeFile(manifest, data)
console.log('OpenKrea screen guide · ' + rows.length + ' routes · ' + photos.length + ' pictures')
