import { histogramSeries } from './photo-histogram.js'
const colors={r:'#ef6868',g:'#67c784',b:'#6ca1ef',luma:'#c7cbd6'}
export function chartSeries(before,after,mode,compare) {
  const names=mode==='rgb'?['r','g','b']:['luma']
  const series=[]
  for(const channel of names) {
    if(compare) series.push({channel,source:'before',values:histogramSeries(before,channel),color:colors[channel],dash:true})
    series.push({channel,source:'after',values:histogramSeries(after,channel),color:colors[channel],dash:false})
  }
  const max=Math.max(0,...series.flatMap(row=>row.values))
  return {series,max}
}
export function drawHistogram(canvas,before,after,mode,compare) {
  const {series,max}=chartSeries(before,after,mode,compare)
  const context=canvas.getContext('2d')
  if(!context) throw Error('Histogram canvas unavailable.')
  const width=canvas.width,height=canvas.height
  context.fillStyle='#20242a';context.fillRect(0,0,width,height)
  const left=8,top=8,bottom=height-22,right=width-8
  const x=i=>left+(right-left)*i/255
  context.strokeStyle='#525760';context.lineWidth=1
  for(const value of [0,64,128,192,255]) {
    context.beginPath();context.moveTo(x(value),top);context.lineTo(x(value),bottom);context.stroke()
  }
  context.fillStyle='#d4d7df';context.font='11px sans-serif'
  context.textAlign='left';context.fillText('0',left,height-5)
  context.textAlign='center';context.fillText('128',x(128),height-5)
  context.textAlign='right';context.fillText('255',right,height-5)
  if(!max) return
  for(const line of series) {
    context.beginPath(); context.strokeStyle=line.color; context.lineWidth=line.dash?1:1.8
    context.setLineDash(line.dash?[4,3]:[])
    line.values.forEach((value,i)=>{
      const y=bottom-(bottom-top)*(value/max)
      if(i===0)context.moveTo(x(i),y);else context.lineTo(x(i),y)
    })
    context.stroke()
  }
  context.setLineDash([])
}
