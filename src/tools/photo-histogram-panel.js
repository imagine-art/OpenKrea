import { histogram, sampleSize, channelExtremes } from './photo-histogram.js'
import { drawHistogram } from './photo-histogram-chart.js'

function analyze(canvas, scratch) {
  const size=sampleSize(canvas.width,canvas.height)
  scratch.width=size.width;scratch.height=size.height
  const ctx=scratch.getContext('2d',{willReadFrequently:true})
  if(!ctx) throw Error('Image analysis is unavailable.')
  ctx.clearRect(0,0,size.width,size.height)
  ctx.drawImage(canvas,0,0,size.width,size.height)
  return histogram(ctx.getImageData(0,0,size.width,size.height).data)
}
export function photoHistogram(panel,{before,after,signal}) {
  panel.innerHTML=`<summary>Tone histogram</summary>
    <p>Analyze the current crop and edited image. Transparent areas are excluded; percentages are sampled estimates.</p>
    <label>Channels<select aria-label="Histogram channels"><option value="luma">Luminance</option><option value="rgb">RGB</option></select></label>
    <label><input type="checkbox" aria-label="Compare source histogram" checked> Compare source crop (dashed)</label>
    <canvas width="420" height="162" aria-label="Histogram: dark tones left, light tones right"></canvas>
    <div data-tone-summary role="status"></div>
    <small>Near-black and near-white measure luma values 0–5 and 250–255. A channel at either limit may indicate lost color detail, but does not prove clipping in the original file.</small>`
  const canvas=panel.querySelector('canvas'),scratch=document.createElement('canvas')
  const channel=panel.querySelector('select'),compare=panel.querySelector('input'),summary=panel.querySelector('[data-tone-summary]')
  let queued=0
  function measure() {
    queued=0
    if(!panel.open||signal.aborted||!before.width||!after.width) return
    try {
      const original=analyze(before,scratch),edited=analyze(after,scratch)
      drawHistogram(canvas,original,edited,channel.value,compare.checked)
      const describe=(name,data)=>data.weight?`${name}: near-black ${data.shadowPercent.toFixed(1)}%, near-white ${data.highlightPercent.toFixed(1)}%, channel extremes ${data.channelClipPercent.toFixed(1)}%; median luma ${data.median}`:`${name}: no visible pixels`
      const extremes=channel.value==='rgb' && edited.weight
        ? channelExtremes(edited).map(({channel,low,high})=>`${channel.toUpperCase()}: ${low.toFixed(1)}% low / ${high.toFixed(1)}% high`).join(' · ')
        : ''
      summary.textContent=[describe('Edited',edited),...(compare.checked?[describe('Source crop',original)]:[]),extremes].filter(Boolean).join(' · ')
    } catch {
      summary.textContent='Could not read image tones. Try another image.'
    }
  }
  function update() {
    if(!panel.open||signal.aborted||queued) return
    queued=requestAnimationFrame(measure)
  }
  panel.addEventListener('toggle',update,{signal})
  channel.addEventListener('change',update,{signal})
  compare.addEventListener('change',update,{signal})
  signal.addEventListener('abort',()=>{if(queued)cancelAnimationFrame(queued)},{once:true})
  return update
}
