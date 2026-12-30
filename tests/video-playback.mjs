import { readFileSync } from 'node:fs'

// This function runs in the browser on the original, unmodified video element.
// Sample decoded frames at playback speed so a static or blank clip cannot pass.
export async function measurePlayback(player) {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 36
  const context = canvas.getContext('2d', { willReadFrequently: true })
  let samples = 0,
    first,
    motion = 0,
    contrast = 0,
    request
  const sample = () => {
    context.drawImage(player, 0, 0, canvas.width, canvas.height)
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    first ??= data
    let difference = 0,
      low = 255,
      high = 0
    for (let i = 0; i < data.length; i += 4) {
      for (let c = i; c < i + 3; c++) difference += Math.abs(data[c] - first[c])
      const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3
      low = Math.min(low, brightness)
      high = Math.max(high, brightness)
    }
    motion = Math.max(motion, difference / (canvas.width * canvas.height * 3))
    contrast = Math.max(contrast, high - low)
    samples++
    request = player.requestVideoFrameCallback(sample)
  }
  request = player.requestVideoFrameCallback(sample)
  let timer
  try {
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(Error('The video did not play.')), 15000)
      player.onended = resolve
      player.onerror = () => reject(Error('Unable to decode this MP4.'))
      player.play().catch(reject)
    })
  } finally {
    player.cancelVideoFrameCallback(request)
    clearTimeout(timer)
    player.onended = player.onerror = null
  }
  return {
    duration: player.duration,
    width: player.videoWidth,
    height: player.videoHeight,
    samples,
    motion,
    contrast,
  }
}

export async function sample(page) {
  return 'data:video/mp4;base64,' + readFileSync(new URL('./fixtures/sample.mp4', import.meta.url)).toString('base64')
}

