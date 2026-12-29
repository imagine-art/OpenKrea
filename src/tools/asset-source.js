import { get } from 'idb-keyval'
import { examples } from './gallery.js'
import { listStyles, resolveStyle } from './style-access.js'

const styleLabel = ({ name, version }) => name + ' · Version ' + version
const mixPictures = Array.from({ length: 10 }, (_, i) => ['picture' + (i + 1), 'Style picture ' + (i + 1)])
const guideRoles = [
  ['source', 'Picture to edit'], ['appearance', 'Style picture'], ['identity', 'Portrait'], ...mixPictures,
]
const regionActions = { keep: 'Edit in place', move: 'Move or resize', add: 'Add', remove: 'Remove' }

// A copy, an unsaved canvas and a reference to a real file must not be
// interchangeable. Keep order and duplicates, including quarantined sources.
export function sourceLinks(item, files) {
  const guide = item.generationContext?.guide
  const roles = guideRoles.filter(([key]) => guide?.links?.[key])
  return (item.generationContext?.refs || []).map((ref, index) => {
    const label = roles[index]?.[1] || 'Reference ' + (index + 1)
    if (ref.id) {
      const source = files.find((file) => file.id === ref.id)
      // Older boards used a sample ID. An actual file ID always takes priority.
      if (!source && item.generationContext.board) {
        const example = examples.find((entry) => entry.id === ref.id)
        if (example) return { label, example }
      }
      if (!source) return { label, reason: 'Original removed' }
      if (source.deletedAt) return { label, reason: 'In Trash · restore the original in Files' }
      return { label, source }
    }
    const example = examples.find((entry) => entry.src === ref.sample)
    if (example) return { label, example }
    if (/^data:image\/(png|jpeg|webp);base64,/i.test(ref.snapshot))
      return { label, canvas: ref.snapshot }
    return { label, reason: 'Original unavailable' }
  })
}

export function sourceDetails(item) {
  const { recipe = {}, provenance = {}, generationContext = {} } = item
  const community = generationContext.community
  const { workspaceStyle, conditioning = {} } = provenance
  const training = ['train', 'train-video', 'local-train'].includes(provenance.kind)
  return [
    ['Created', item.created && new Date(item.created).toLocaleString()],
    ['File ID', item.id],
    ['Source', community ? 'Community · ' + community.origin : provenance.origin],
    ['Creator ID', community?.artist],
    ['Post ID', community?.post],
    ['Picture in post', Number.isInteger(community?.index) && community.index + 1],
    ['Board', generationContext.board?.name],
    ['Board ID', generationContext.board?.id],
    ['Session ID', recipe.session],
    ['Batch ID', recipe.batch],
    ['Model', recipe.model || provenance.model],
    ['Provider', recipe.provider],
    ['Prompt', recipe.draft || item.prompt || provenance.prompt || (item.kind === 'generation' ? item.title : '')],
    ['Style', workspaceStyle ? styleLabel(workspaceStyle) : recipe.style || conditioning.style],
    ['Style code', workspaceStyle?.code],
    ['Strength', provenance.styleStrength ?? conditioning.scale],
    ['Appearance weight', conditioning.appearanceWeight],
    ['Identity weight', conditioning.identityWeight],
    ...mixPictures.map(([key, label]) => {
      const weight = conditioning[key + 'Weight']
      return [label, weight != null && Math.round(weight * 100) + '%']
    }),
    ['Creativity', conditioning.creativity],
    ['Intensity', conditioning.intensity],
    ['Complexity', conditioning.complexity],
    ['Movement', conditioning.movement],
    ['Regions', conditioning.regions],
    ...(generationContext.guide?.regions?.items || []).map((region, index) => [
      'Region ' + (index + 1), [region.label, regionActions[region.action], region.description].filter(Boolean).join(' · '),
    ]),
    ['Trigger', provenance.trigger],
    ['Generation ID', !training && provenance.requestId],
    ['Training ID', training ? provenance.requestId : provenance.styleJob || provenance.trainer],
    ['Training version', provenance.version],
    ['Aspect', recipe.aspect || conditioning.shape],
    ['Format', recipe.format || conditioning.format],
    ['Resolution', recipe.quality && recipe.quality + ' px'],
    ['Steps', recipe.steps ?? provenance.steps],
    ['Seed', recipe.seed ?? conditioning.seed],
    ['Blend', recipe.referenceCount > 1 && recipe.mix != null && recipe.mix + '%'],
    ['Redraw', recipe.redraw != null && recipe.redraw + '%'],
    ['Original size', provenance.width && provenance.height && provenance.width + ' × ' + provenance.height],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '' && value !== false)
}

// Never include job handles, raw references, signed model links or service
// credentials in the collection index. Share file has no index at all.
export function collectionMetadata(item) {
  const only = (row, fields) =>
    Object.fromEntries(fields.filter((name) => Object.hasOwn(row, name)).map((name) => [name, row[name]]))
  const data = only(item, ['id', 'title', 'mime', 'size', 'width', 'height', 'kind', 'created',
    'collection', 'tags', 'star', 'deletedAt', 'prompt'])
  if (item.recipe) data.recipe = only(item.recipe, ['draft', 'model', 'style', 'aspect', 'quality', 'seed',
    'steps', 'pixel', 'provider', 'referenceCount', 'mix', 'redraw', 'format'])
  if (item.provenance) data.provenance = only(item.provenance, ['width', 'height', 'model', 'styleStrength'])
  return data
}

export function appliedStyle(item, jobs) {
  const p = item.provenance
  if (p?.workspaceStyle || p?.origin === 'local') return null
  const id = p?.styleJob || (p?.trigger && item.kind === 'attachment' ? p.requestId : null)
  return id ? jobs.find((job) => job.requestId === id && job.url && (!job.kind || job.kind === 'train')) : null
}

function node(tag, text) {
  const result = document.createElement(tag)
  result.textContent = text
  return result
}

export async function showSource(ctx, item, current, panel, open, draw) {
  const { db, allFiles, storeFiles, openAsset, openTool } = ctx
  const details = node('details', '')
  details.className = 'assetSource'
  details.append(node('summary', 'Source and settings'))
  const fields = node('dl', '')
  for (const [label, value] of sourceDetails(item)) fields.append(node('dt', label), node('dd', value))
  details.append(fields)
  panel.before(details)
  const action = (text, click) => {
    const button = node('button', text)
    button.type = 'button'
    button.onclick = click
    details.append(button)
    return button
  }
  if (item.deletedAt) return
  if (item.generationContext?.guide)
    action('Reopen directions', () => openTool('image', { guideFile: item.id }))
  for (const { label, source, example, canvas, reason } of sourceLinks(item, allFiles())) {
    if (source) action(label + ' · ' + source.title, () => open(source))
    else if (example || canvas)
      action(label + ' · ' + (example?.title || 'Saved canvas'), () => openAsset('image', example?.src || canvas))
    else details.append(node('p', label + ' · ' + reason))
  }
  let jobs = []
  try {
    jobs = (await get('jobs-train', db) || []).filter((job) => job.requestId && job.url && (!job.kind || job.kind === 'train'))
  } catch {
    if (!current.aborted) details.append(node('p', 'Training history is unavailable. Reopen Files to retry.'))
  }
  if (current.aborted) return
  function use(title, job) {
    action(title + ' · ' + (job.trigger || job.title || job.requestId), () =>
      openTool('style', { weights: job.url, trigger: job.trigger, styleJob: job.requestId }))
  }
  const status = node('p', '')
  status.setAttribute('role', 'status')
  function useWorkspaceStyle(title, link) {
    action(title + ' · ' + styleLabel(link), async event => {
      const button = event.currentTarget
      button.disabled = true
      status.textContent = 'Checking workspace access…'
      try {
        const draft = await resolveStyle(link, current)
        if (!current.aborted) openTool('style', draft)
      } catch (error) {
        if (!current.aborted) status.textContent = error.message
      } finally {
        button.disabled = false
      }
    })
  }
  const applied = appliedStyle(item, jobs)
  if (item.provenance?.workspaceStyle) useWorkspaceStyle('Reuse trained style', item.provenance.workspaceStyle)
  else if (applied) use('Reuse trained style', applied)
  else if (item.provenance?.styleJob && item.provenance.origin !== 'local')
    details.append(node('p', 'The original training job is no longer available on this device.'))
  // Follow the version used for the result, never a related style or a matching name.
  const version = item.provenance?.version || applied?.version
  if (version) {
    try {
      const versions = await get('training-versions-v1', db)
      if (current.aborted) return
      const saved = versions?.find(entry => entry.id === version)
      if (saved) action('Open training version · ' + saved.title, () => openTool('train', { compose: true, version }))
      else details.append(node('p', 'The training set is no longer saved on this device.'))
    } catch {
      if (current.aborted) return
      details.append(node('p', 'Could not read saved training versions. Reopen Files to retry.'))
    }
  }
  if (!item.src) {
    details.append(status)
    return
  }
  const related = item.generationContext?.linkedStyle
  const workspaceLink = item.generationContext?.linkedWorkspaceStyle
  const linked = jobs.find((job) => job.requestId === related)
  if (workspaceLink) useWorkspaceStyle('Open related style', workspaceLink)
  else if (linked) use('Open related style', linked)
  const label = node('label', 'Related style · for later use only')
  const select = node('select', '')
  const workspaceKey = link => 'workspace:' + link.workspace + ':' + link.code
  const selected = workspaceLink ? workspaceKey(workspaceLink) : related || ''
  const releases = new Map()
  function options(styles) {
    releases.clear()
    for (const style of styles) releases.set(workspaceKey(style), style)
    select.replaceChildren(new Option('No link', ''))
    for (const job of jobs) select.add(new Option([job.title, job.trigger, job.requestId].filter(Boolean).join(' · '), job.requestId))
    if (related && !linked) select.add(new Option('Missing training job', related))
    if (workspaceLink && !releases.has(selected))
      select.add(new Option('Linked · ' + styleLabel(workspaceLink), selected))
    for (const [key, style] of releases)
      select.add(new Option('Workspace · ' + styleLabel(style) + ' · ' + style.code, key))
    select.value = selected
    label.hidden = select.options.length === 1
  }
  options([])
  label.append(select)
  details.append(label)
  const load = action('Load workspace styles', async () => {
    load.disabled = select.disabled = true
    status.textContent = 'Checking workspace access…'
    try {
      const styles = await listStyles(current)
      if (current.aborted) return
      options(styles)
      status.textContent = styles.length ? 'Choose a related style above.' : 'No styles available in this workspace.'
    } catch (error) {
      if (!current.aborted) status.textContent = error.message
    } finally {
      load.disabled = select.disabled = false
    }
  })
  action('Manage workspace styles', () => ctx.go('workspace?tab=styles'))
  details.append(status)
  select.onchange = async () => {
    const files = allFiles()
    if (!files.includes(item)) {
      select.value = selected
      status.textContent = 'This file changed. Close the preview and open it again.'
      return
    }
    load.disabled = select.disabled = true
    try {
      const generationContext = { refs: [], ...item.generationContext }
      delete generationContext.linkedStyle
      delete generationContext.linkedWorkspaceStyle
      if (releases.has(select.value)) generationContext.linkedWorkspaceStyle = releases.get(select.value)
      else if (select.value) generationContext.linkedStyle = select.value
      const updated = { ...item, generationContext }
      await storeFiles(files.map((file) => file === item ? updated : file))
      if (current.aborted) return
      draw()
      await open(updated, true)
    } catch {
      if (current.aborted) return
      load.disabled = select.disabled = false
      select.value = selected
      status.textContent = 'Could not save the link. Free some browser storage and retry.'
    }
  }
}
