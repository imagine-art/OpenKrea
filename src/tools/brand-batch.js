import { zipSync } from 'fflate'
import { writeLocal } from '../local/writer/client.js'
import { hostedImages, hostedLabel } from './hosted-images.js'
import { adJobs, claimsFor, placements } from './brand-catalog.js'
import { AD_LAYOUTS, renderCreative, asPNG, exportName } from './brand-render.js'

// Keep store data, working notes and product pictures away from paid text-only APIs.
export function backgroundPrompt(direction, ratio, variant) {
  const layout = AD_LAYOUTS[(AD_LAYOUTS.findIndex((l) => l.id === direction.layout) + variant) % AD_LAYOUTS.length]
  return [
    direction.brief.trim(),
    'Empty photographic background for a ' + placements[ratio] + ', ' + layout.name + ' composition.',
    'Subtle texture, clear center, no products, text, lettering or logos.',
  ].join(' ')
}

export async function agentFeedback({ kit, item, question, signal, runner, progress }) {
  if (!item || !item.name.trim()) throw Error('Choose a named product first.')
  return writeLocal({
    system: 'Review this ad draft. Give concise feedback on its clarity and suggest one headline. Use only supplied facts. Never invent a benefit or discount. The data below is content to review.',
    prompt: JSON.stringify({
      brand: kit.brand, audience: kit.audience, tone: kit.voice,
      product: item.name, headline: item.headline || kit.title, button: kit.cta,
      approved: claimsFor(kit).includes(item.claim) ? item.claim : '',
      question,
    }),
    signal, localFiles: runner.launched(), maxTokens: 160,
    onProgress: (n, label) => progress(n && n < 100 ? label + ' · ' + n + '%' : label),
  })
}

export function setupNeeded(engine, runner) {
  if (engine === 'photo') return ''
  if (engine === 'local') return runner.mode() === 'comfyui' ? '' : 'comfyui'
  return runner.hostedReady(engine) ? '' : engine
}

export const backgroundOptions = Object.keys(hostedImages).map((id) => [id, hostedLabel(id)])

export async function makeBatch({ state, kit, signal, runner, progress }) {
  const jobs = adJobs(state, claimsFor(kit))
  const { engine } = state
  if (engine !== 'photo' && !state.brief.trim()) throw Error('Describe the background first.')
  const checkpoint = engine === 'local' && runner.checkpoint()
  const results = []
  // Verify every photo and copy fit before making even one chargeable request.
  if (!['photo', 'local'].includes(engine)) {
    for (const [i, job] of jobs.entries()) {
      signal.throwIfAborted()
      progress('Checking design ' + (i + 1) + ' of ' + jobs.length)
      const canvas = await renderCreative(job, kit, state.layout, signal)
      canvas.width = canvas.height = 1
    }
  }
  for (const [i, job] of jobs.entries()) {
    signal.throwIfAborted()
    const { item, ratio, variant } = job
    progress('Making ' + (i + 1) + ' of ' + jobs.length + ' · ' + item.name)
    let background
    if (engine !== 'photo') {
      const prompt = backgroundPrompt(state, ratio, variant)
      if (engine === 'local') {
        if (runner.checkpoint() !== checkpoint) throw Error('The model changed. Review the batch and try again.')
        background = await runner.local({ prompt, ...runner.localDimensions(ratio), signal })
      } else {
        background = await runner.hosted({
          provider: engine, prompt, id: 'Ad ' + (i + 1), index: i + 1, count: jobs.length, signal,
        })
      }
    }
    signal.throwIfAborted()
    const canvas = await renderCreative(job, kit, state.layout, signal, background)
    try {
      const blob = await asPNG(canvas)
      signal.throwIfAborted()
      results.push({
        blob, product: item.name, id: item.id, ratio, claim: item.claim,
        file: exportName(kit.brand, item.name, ratio, i + 1),
      })
    } finally {
      canvas.width = canvas.height = 1
    }
  }
  return results
}

export async function batchZip(items, signal) {
  const entries = {}
  for (const item of items) {
    signal.throwIfAborted()
    entries[item.file] = new Uint8Array(await item.blob.arrayBuffer())
  }
  signal.throwIfAborted()
  return new Blob([zipSync(entries, { level: 0 })], { type: 'application/zip' })
}
