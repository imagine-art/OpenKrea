// Alpha-weighted sample counters: transparent padding isn't a crushed shadow.
export const channels = ['r','g','b','luma']
export function histogram(pixels) {
  if (pixels.length % 4) throw new RangeError('Expected RGBA pixels.')
  const bins = Object.fromEntries(channels.map(channel=>[channel,new Float64Array(256)]))
  let weight=0, transparent=0, shadows=0, highlights=0, channelClips=0
  for(let i=0;i<pixels.length;i+=4) {
    const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3]/255
    transparent += 1-a
    if (!a) continue
    const luma=Math.round(.2126*r+.7152*g+.0722*b)
    bins.r[r]+=a; bins.g[g]+=a; bins.b[b]+=a; bins.luma[luma]+=a
    weight+=a
    if (luma<=5) shadows+=a
    if (luma>=250) highlights+=a
    if ([r,g,b].some(value=>value<=5 || value>=250)) channelClips+=a
  }
  const percent = value => weight ? value/weight*100 : 0
  const cumulative = bin => {
    let sum=0
    for(let i=0;i<bin.length;i++) {
      sum+=bin[i]
      if(sum>=weight/2) return i
    }
    return 0
  }
  return {bins,weight,samples:pixels.length/4,transparent,shadowPercent:percent(shadows),highlightPercent:percent(highlights),
    channelClipPercent:percent(channelClips),median:weight?cumulative(bins.luma):null}
}
export function sampleSize(width,height,limit=256) {
  if (![width,height,limit].every(v=>Number.isFinite(v)&&v>0)) throw new RangeError('Invalid image dimensions.')
  const scale=Math.min(1,limit/Math.max(width,height))
  return {width:Math.max(1,Math.round(width*scale)),height:Math.max(1,Math.round(height*scale))}
}
// Percentages normalize sample counts, so before/after can use different crops.
export function histogramSeries(stats, channel) {
  if (!channels.includes(channel)) throw new RangeError('Unknown channel.')
  return Array.from(stats.bins[channel],value=>stats.weight ? value/stats.weight : 0)
}

/** Report low/high extremes separately per channel, where white balance can lose detail before luma clips. */
export function channelExtremes(stats) {
  return ['r','g','b'].map(channel=>{
    const bin=stats.bins[channel]
    const sum=(start,end)=>bin.slice(start,end).reduce((total,value)=>total+value,0)
    return {
      channel,
      low:stats.weight ? 100*sum(0,6)/stats.weight : 0,
      high:stats.weight ? 100*sum(250,256)/stats.weight : 0,
    }
  })
}
