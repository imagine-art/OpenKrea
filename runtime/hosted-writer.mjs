// The launcher keeps the secret in process memory. The page can only ask for text.
const targets = {
  openai: ['https://api.openai.com/v1/chat/completions', 'gpt-4.1-mini'],
  openrouter: ['https://openrouter.ai/api/v1/chat/completions', 'openai/gpt-4.1-mini'],
}
export async function writeDraft(input, choice, signal, send = fetch) {
  if (!choice?.value || input.writer !== choice.provider || !Object.hasOwn(targets, input.writer))
    throw Error('Connect this writing provider in the private launcher first.')
  if (input.approved !== true) throw Error('Approve sending the text and possible provider charges.')
  if (!Array.isArray(input.messages) || !input.messages.length || input.messages.length > 20)
    throw Error('Choose a shorter conversation.')
  const messages = input.messages.map(message => {
    if (!['system', 'user', 'assistant'].includes(message?.role) ||
        typeof message.content !== 'string' || message.images || message.content.length > 16000)
      throw Error('Use a shorter text prompt without attachments.')
    return { role: message.role, content: message.content }
  })
  if (messages.reduce((n,m) => n + m.content.length, 0) > 48000) throw Error('Start a shorter conversation.')
  const [url, model] = targets[input.writer]
  const response = await send(url, {
    method:'POST', redirect:'error',
    headers: { Authorization:'Bearer ' + choice.value, 'Content-Type':'application/json' },
    body:JSON.stringify({ model, messages, max_tokens:Math.min(2048, Math.max(16, Number(input.maxTokens) || 512)) }),
    signal:AbortSignal.any([signal, AbortSignal.timeout(90000)]),
  })
  if (!response.ok) throw Error('The writing service returned HTTP ' + response.status + '. Check your key and account limits.')
  const text = (await response.json()).choices?.[0]?.message?.content
  if (typeof text !== 'string' || !text.trim()) throw Error('The writing service returned no text.')
  return { text }
}
