// A one-model copy of the ImagineArt price list. The runner reads the list
// before every review. That request is free and must not contain the prompt.
export const priceCheck = { provider: 'imagineart', action: 'catalog' }
export const quote = { credits: 5, usd: 0.05 }
export const priceList = {
  models: [{
    id: 'imagineart-1.5', name: 'ImagineArt 1.5', maker: 'ImagineArt', type: 'image',
    inputs: [{ name: 'prompt', kind: 'string', required: true }],
  }],
  costs: { 'image/generate': { 'imagineart-1.5': { base: quote.credits } } },
  usdPerCredit: 0.01,
}
