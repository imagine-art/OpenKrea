import { media } from './media.js'
import { audio } from './audio.js'

export function speech(ctx) {
  if (ctx.params.get('provider') === 'fal') {
    media(ctx)
    const script = ctx.screen.querySelector('textarea')
    const estimate = document.createElement('output')
    const price = () => {
      const count = script.value.trim().length
      estimate.textContent = count + ' characters · estimated $' + (count * 0.02 / 1000).toFixed(5) + ' at $0.02 per 1,000 characters. Check current fal prices before submitting.'
    }
    script.after(estimate)
    script.addEventListener('input', price)
    price()
    const back = document.createElement('a')
    back.href = '#speech'
    back.textContent = '← Use free speech on this device'
    ctx.screen.firstElementChild.prepend(back)
    return
  }
  return audio(ctx)
}
