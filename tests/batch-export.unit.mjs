import assert from 'node:assert/strict'
import test from 'node:test'
import {
  checkSettings, defaults, fitQuality, layout, markPlaces, outputNames, restoreSettings,
} from '../src/tools/batch-export-model.js'

const settings = (changes) => ({ ...defaults, ...changes })

test('a longest edge makes pictures smaller and never larger', () => {
  const edge = settings({ size: 'edge', edge: 1000 })
  const wide = layout({ width: 4000, height: 3000 }, edge)
  assert.deepEqual([wide.width, wide.height], [1000, 750])
  const tall = layout({ width: 500, height: 2000 }, edge)
  assert.deepEqual([tall.width, tall.height], [250, 1000])
  const small = layout({ width: 300, height: 200 }, edge)
  assert.deepEqual([small.width, small.height], [300, 200])
  const thin = layout({ width: 8000, height: 1 }, edge)
  assert.deepEqual([thin.width, thin.height], [1000, 1])
})

test('an exact frame crops around the center or shows the whole picture', () => {
  const source = { width: 2000, height: 1000 }
  const crop = layout(source, settings({ size: 'square', fit: 'crop' }))
  assert.deepEqual(crop, { width: 1080, height: 1080, drawWidth: 2160, drawHeight: 1080, x: -540, y: 0 })
  const whole = layout(source, settings({ size: 'square', fit: 'contain' }))
  assert.deepEqual(whole, { width: 1080, height: 1080, drawWidth: 1080, drawHeight: 540, x: 0, y: 270 })
  const custom = layout(source, settings({ size: 'custom', width: 640, height: 480 }))
  assert.deepEqual([custom.width, custom.height], [640, 480])
})

test('a watermark stays inside the picture and can repeat over all of it', () => {
  const frame = { width: 1000, height: 500 }
  const mark = { width: 200, height: 50 }
  assert.deepEqual(markPlaces(frame, mark, 'top-left'), [[20, 20]])
  assert.deepEqual(markPlaces(frame, mark, 'bottom-right'), [[780, 430]])
  assert.deepEqual(markPlaces(frame, mark, 'center'), [[400, 225]])
  const tiles = markPlaces(frame, mark, 'tile')
  assert(tiles.some(([x]) => x < 200) && tiles.some(([x]) => x > 700))
  assert(tiles.some(([, y]) => y < 100) && tiles.some(([, y]) => y > 300))
})

test('file names are safe, different and follow the pattern', () => {
  const items = [
    { title: 'Beach.JPG', width: 10, height: 20 },
    { title: 'beach.png', width: 10, height: 20 },
    { title: 'a/b:c?.webp', width: 10, height: 20 },
    { title: '...', width: 10, height: 20 },
  ]
  assert.deepEqual(outputNames(items, settings()), ['Beach.jpg', 'beach-2.jpg', 'a-b-c-.jpg', 'picture.jpg'])
  const pattern = settings({ name: '{date} {number} {width}x{height} {other}', format: 'webp' })
  assert.equal(outputNames(items, pattern, new Date(2026, 0, 5))[1], '2026-01-05 02 10x20 {other}.webp')
  // A title may look like part of a pattern or already have the next number.
  const odd = ['{number}', 'A', 'A', 'A-2'].map((title) => ({ title, width: 1, height: 1 }))
  assert.deepEqual(outputNames(odd, settings()), ['{number}.jpg', 'A.jpg', 'A-2.jpg', 'A-2-2.jpg'])
})

test('the file size limit keeps the best quality that fits', async () => {
  const tried = []
  const encode = async (quality) => {
    tried.push(quality)
    return { size: quality * 100, quality }
  }
  assert.equal((await fitQuality(encode, 85, 0)).quality, 85)
  assert.equal((await fitQuality(encode, 85, 9000)).quality, 85)
  assert.deepEqual(tried, [85, 85])
  assert.equal((await fitQuality(encode, 85, 4250)).quality, 42)
  assert(tried.length < 12)
  await assert.rejects(fitQuality(encode, 85, 500), /Does not fit/)
})

test('saved settings from another version keep only values that still work', () => {
  assert.deepEqual(restoreSettings(undefined), defaults)
  const restored = restoreSettings({ size: 'poster', edge: NaN, quality: 70, format: 'webp', color: 'red', extra: 1 })
  assert.deepEqual(restored, { ...defaults, quality: 70, format: 'webp' })
})

test('settings are checked only when they are used', () => {
  checkSettings(settings({ size: 'square', edge: NaN, width: NaN }))
  checkSettings(settings({ format: 'png', limit: NaN }))
  checkSettings(settings({ format: 'png', limit: 5 }))
  assert.throws(() => checkSettings(settings({ size: 'edge', edge: 9000 })), /16 to 8192/)
  assert.throws(() => checkSettings(settings({ size: 'custom', width: 10.5 })), /whole number/)
  assert.throws(() => checkSettings(settings({ mark: 'text', text: ' ' })), /watermark text/)
  assert.throws(() => checkSettings(settings({ limit: 5 })), /at least 10 KB/)
  assert.throws(() => checkSettings(settings({ name: ' ' })), /file name/)
})
