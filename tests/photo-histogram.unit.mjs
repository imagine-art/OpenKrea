import {test} from 'node:test'
import assert from 'node:assert/strict'
import {histogram,sampleSize,histogramSeries,channelExtremes} from '../src/tools/photo-histogram.js'
import {chartSeries,drawHistogram} from '../src/tools/photo-histogram-chart.js'
test('finds black, white and saturated colors and ignores transparent padding',()=>{
  const stats=histogram(new Uint8ClampedArray([0,0,0,255,255,255,255,255,255,0,0,255,0,0,0,0]))
  assert.equal(stats.weight,3)
  assert.equal(stats.transparent,1)
  assert.equal(stats.bins.luma[54],1)
  assert.ok(Math.abs(stats.shadowPercent-100/3)<1e-9)
  assert.ok(Math.abs(stats.highlightPercent-100/3)<1e-9)
  assert.equal(stats.channelClipPercent,100)
  assert.equal(stats.median,54)
})
test('alpha-weights partial visibility and normalizes distributions',()=>{
  const stats=histogram(new Uint8ClampedArray([0,0,0,128,255,255,255,255]))
  assert.ok(Math.abs(stats.shadowPercent-100*(128/255)/(1+128/255))<1e-9)
  assert.ok(Math.abs(histogramSeries(stats,'luma').reduce((a,b)=>a+b,0)-1)<1e-9)
  const empty=histogram(new Uint8ClampedArray([255,255,255,0]))
  assert.equal(empty.median,null)
  assert.equal(empty.highlightPercent,0)
  assert.ok(histogramSeries(empty,'luma').every(v=>v===0))
})
test('bounds browser analysis dimensions without upscaling',()=>{
  assert.deepEqual(sampleSize(4096,2048),{width:256,height:128})
  assert.deepEqual(sampleSize(100,50),{width:100,height:50})
  assert.deepEqual(sampleSize(1,4096),{width:1,height:256})
  assert.throws(()=>sampleSize(0,100),RangeError)
})
test('compares normalized distributions and renders dashed source separately',()=>{
  const before=histogram(new Uint8ClampedArray([0,0,0,255]))
  const after=histogram(new Uint8ClampedArray([255,255,255,255,255,255,255,255]))
  const comparison=chartSeries(before,after,'rgb',true)
  assert.equal(comparison.series.length,6)
  assert.equal(comparison.max,1)
  assert.equal(chartSeries(before,after,'luma',false).series.length,1)
  const dash=[]
  const context={fillRect(){},beginPath(){},moveTo(){},lineTo(){},stroke(){},fillText(){},setLineDash(v){dash.push(v)}}
  drawHistogram({width:420,height:162,getContext:()=>context},before,after,'luma',true)
  assert.ok(dash.some(value=>value.length===2))
  assert.deepEqual(dash.at(-1),[])
})

test('detects channel-specific extremes even when luma is not near black or white',()=>{
  const stats=histogram(new Uint8ClampedArray([255,100,0,255,255,100,0,0]))
  assert.equal(stats.shadowPercent,0)
  assert.equal(stats.highlightPercent,0)
  assert.deepEqual(channelExtremes(stats),[
    {channel:'r',low:0,high:100},
    {channel:'g',low:0,high:0},
    {channel:'b',low:100,high:0},
  ])
})
