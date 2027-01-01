// Only the explicitly chosen desktop launcher loads the terminal prompt.
// Keep values in the API instance. Never pass them to the browser or a child process.
const writers = { openai: 'OpenAI', openrouter: 'OpenRouter' }
const providers = { imagineart: 'ImagineArt', fal: 'fal', replicate: 'Replicate', odyssey: 'Odyssey · Live video' }
function valid(value) {
  return typeof value === 'string' && /^[\x21-\x7e]{1,4096}$/.test(value.trim()) && !/[\r\n]/.test(value)
}
export async function chooseProvider({ select, password, isCancel }, requested) {
  const provider = requested ?? await select({
    message: 'Which service do you want to use?',
    options: Object.entries(providers).map(([value, label]) => ({ value, label })),
  })
  if (isCancel(provider)) return
  const list = requested && Object.hasOwn(writers, requested) ? writers : providers
  if (!Object.hasOwn(list, provider)) throw Error('Choose one of the listed providers.')
  const value = await password({
    message:
      'Paste your ' + list[provider] + ' API key and press Enter. It lasts until you close this window.',
    mask: '*',
    validate: (input) => (valid(input) ? undefined : 'Paste a single key with no spaces or line breaks.'),
  })
  if (isCancel(value)) return
  if (!valid(value)) throw Error('Check the key and try again.')
  return { provider, value: value.trim() }
}
export async function providerStart(requested) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error('Open Start with provider in a terminal on your computer.')
  const prompts = await import('@clack/prompts')
  console.log((requested ? '' : 'Choose with the arrow keys and press Enter. ') + 'Esc cancels. Your provider may charge for a run.')
  const choice = await chooseProvider(prompts, requested)
  if (!choice) console.log('Cancelled. No service was contacted.')
  return choice
}

export function sessionEnvironment(env, choice, keys) {
  if (!choice) return env
  // Live sessions have separate credentials from the image adapters.
  const allowed = { ...keys, odyssey: 'ODYSSEY_API_KEY' }
  if (
    !Object.hasOwn(providers, choice.provider) ||
    !Object.hasOwn(allowed, choice.provider) ||
    !valid(choice.value)
  )
    throw Error('Choose a service and enter a single key.')
  return { ...env, [allowed[choice.provider]]: choice.value }
}
