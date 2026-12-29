import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { fixture } from './sound-fixture.mjs'

const button = (root, name) => root.getByRole('button', { name, exact: true })
const mode = (page, id) => page.locator('.soundModes [data-sound-mode="' + id + '"]')
async function download(page, trigger) {
  const job = page.waitForEvent('download')
  await trigger.click()
  return readFile(await (await job).path())
}
test.beforeEach(async ({ page, baseURL }) => {
  await page.route('**/*', (route) => route.request().url().startsWith(baseURL)
    ? route.continue() : route.abort())
})

for (const width of [390,1440]) test('voice consent, comparison, dialogue, draft and price at ' + width, async ({page}) => {
  await page.setViewportSize({width, height:900})
  await page.addInitScript((data) => {
    window.calls = []
    window.Worker = class {
      postMessage(job) {
        window.calls.push(job)
        const pcm = Uint8Array.from(atob(data), (ch) => ch.charCodeAt(0))
        this.onmessage({ data: { blob: new Blob([pcm], {type:'audio/wav'}) } })
      }
      terminate() {}
    }
  }, (await fixture()).buffer.toString('base64'))
  await page.goto('./#speech')
  const form = page.locator('#voiceForm')
  await page.locator('#voiceText').fill('Morning')
  await page.locator('#voiceMode').selectOption('design')
  await page.locator('#voiceWeight').fill('35')
  await expect(page.locator('#voiceCost')).toContainText('7 characters · $0')
  await page.locator('#makeSpeech').click()
  await expect(page.locator('#voiceProgress')).toContainText('permission')
  expect(await page.evaluate(() => window.calls)).toEqual([])
  await page.locator('#voiceConsent').check()
  await page.locator('#makeSpeech').click()
  await expect(page.locator('#voiceOriginal')).toBeVisible()
  await expect(page.locator('#voicePlayer')).toBeVisible()
  const calls = await page.evaluate(() => window.calls)
  expect(calls).toHaveLength(2)
  expect(calls[0].direction).toMatchObject({mode:'design',other:'am_michael',percent:35,authorized:true})
  expect(calls[1].direction).toBeUndefined()
  await button(form, 'Save draft').click()
  await expect(page.locator('#voiceProgress')).toContainText('Saved draft')
  await page.reload()
  await button(form, 'Reopen draft').click()
  await expect(page.locator('#voiceWeight')).toHaveValue('35')
  await expect(page.locator('#voiceConsent')).not.toBeChecked()
  await page.locator('#voiceMode').selectOption('dialogue')
  await page.locator('#dialogueExample').click()
  await button(form, 'Undo').click()
  await expect(page.locator('#voiceText')).toHaveValue('Morning')
  await button(form, 'Redo').click()
  await page.locator('#voiceConsent').check()
  await page.locator('#makeSpeech').click()
  await expect(page.locator('#voiceResultTitle')).toHaveText('Dialogue')
  expect(await page.evaluate(() => window.calls[0].direction.mode)).toBe('dialogue')
  await page.locator('#voiceText').fill('New line')
  await expect(page.locator('#voiceConsent')).not.toBeChecked()
  expect(await page.locator('#desk').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('trim, effect, gain and mix settings survive reopening with byte-identical WAVs', async ({page}) => {
  await page.goto('./#audio')
  await mode(page,'effects').click()
  const edit = page.locator('.editView')
  const mix = page.locator('.mixView')
  await page.locator('#soundFile').setInputFiles(await fixture())
  await expect(page.locator('#saveAudio')).toBeEnabled()
  await page.locator('#audioEffect').selectOption('echo')
  await page.locator('#gain').fill('50')
  await page.locator('#endAt').fill('0.7')
  await page.locator('#endAt').press('Tab')
  await button(edit,'Undo').click()
  await expect(page.locator('#endAt')).toHaveValue('1')
  await button(edit,'Redo').click()
  const before = await download(page,page.locator('#saveAudio'))
  await button(edit,'Save draft').click()
  await expect(page.locator('#soundStatus')).toContainText('Saved draft')
  await page.reload()
  await mode(page,'edit').click()
  await button(edit,'Reopen draft').click()
  await expect(page.locator('#soundStatus')).toContainText('Reopened')
  await expect(mode(page,'effects')).toHaveAttribute('aria-pressed','true')
  expect((await download(page,page.locator('#saveAudio'))).equals(before)).toBe(true)
  await page.locator('#sendAudioMix').click()
  await expect(mix.locator('.laneEdit').first()).toBeVisible()
  await page.getByLabel('Mix length').fill('2')
  await page.getByLabel('Mix length').press('Tab')
  const lane = mix.locator('.motionAudio').first()
  for (const name of ['Audio fade in', 'Audio fade out']) {
    await lane.getByLabel(name).fill('0.2')
    await lane.getByLabel(name).press('Tab')
  }
  const original = await download(page,button(mix,'Download mix WAV'))
  await button(mix,'Save draft').click()
  await expect(mix.locator('[role=status]').first()).toContainText('Saved draft')
  await page.reload()
  await mode(page,'mix').click()
  await button(mix,'Reopen draft').click()
  await expect(page.getByLabel('Mix length')).toHaveValue('2')
  const reopened = mix.locator('.motionAudio').first()
  await expect(reopened.getByLabel('Audio fade in')).toHaveValue('0.2')
  await expect(reopened.getByLabel('Audio fade out')).toHaveValue('0.2')
  expect((await download(page,button(mix,'Download mix WAV'))).equals(original)).toBe(true)
})

test('fal audio sends only reviewed requests and preserves job status, output, cancellation and transcript', async ({page}) => {
  const origin = 'http://127.0.0.1:48674', jobs = []
  await page.addInitScript((origin) => {
    window.__OPEN_STUDIO__ = {origin, token:'local-audio-test'}
  }, origin)
  await page.route(origin+'/**', (route) => {
    if (route.request().url().endsWith('/status'))
      return route.fulfill({json:{gpu:'Local',comfy:false,models:[],providers:['fal']}})
    const body = route.request().postDataJSON()
    jobs.push(body)
    if (body.action === 'submit') return route.fulfill({json:{requestId:'job-'+body.task}})
    if (body.action === 'cancel') return route.fulfill({json:{status:'Cancellation requested'}})
    return route.fulfill({json:{status:'COMPLETED', ...body.task === 'transcribe'
      ? {text:'The morning train.'} : {url:'https://fal.media/voice.wav'}}})
  })
  const file = await fixture()
  await page.route('https://fal.media/voice.wav', (route) => route.fulfill({body:file.buffer,contentType:'audio/wav',headers:{'Access-Control-Allow-Origin':'*'}}))
  const ready = page.waitForResponse(origin+'/status')
  await page.goto('./#audio?mode=clone')
  await ready
  const board = page.locator('.soundCreate')
  const task = board.locator('select')
  const grant = board.locator('[name=rights]')
  await expect(task).toHaveValue('clone')
  await board.locator('[name=source]').setInputFiles(file)
  await button(board,'Use example').click()
  await grant.check()
  await board.locator('[name=prompt]').fill('A'.repeat(100))
  await expect(grant).not.toBeChecked()
  await expect(board.locator('output')).toContainText('$0.00250')
  await button(board,'Review paid request').click()
  expect(jobs).toHaveLength(0)
  async function submit() {
    await grant.check()
    page.once('dialog', (dialog) => dialog.accept())
    await button(board,'Review paid request').click()
    await expect(board.locator('[role=status]')).toContainText('Submitted')
  }
  await submit()
  expect(jobs[0]).toMatchObject({task:'clone',kind:'audio',confirmed:true,rights:true,source:expect.stringMatching(/^data:audio\/wav/)})
  await page.reload()
  await button(board,'Check status').click()
  await button(board,'Preview and save').click()
  await expect(board.locator('.soundJobs audio')).toBeVisible()
  expect((await download(page,button(board,'Download WAV'))).toString('ascii',0,4)).toBe('RIFF')
  await task.selectOption('score')
  await button(board,'Use example').click()
  await submit()
  await button(board,'Request cancellation').click()
  await expect(board.locator('.soundJobs')).toContainText('Cancellation requested')
  await task.selectOption('transcribe')
  await board.locator('[name=source]').setInputFiles(file)
  await submit()
  await button(board.locator('[data-id=job-transcribe]'),'Check status').click()
  expect((await download(page,button(board,'Download text'))).toString()).toBe('The morning train.')
  expect(jobs.filter((job) => job.action === 'submit')).toHaveLength(3)
})

test('local Whisper receives only the selection and the corrected transcript exports as text', async ({page}) => {
  await page.addInitScript(() => {
    window.Worker = class {
      postMessage({task, input}) {
        window.lastInput = { task, samples:input.length }
        this.onmessage({data:{text:'The morning train.'}})
      }
      terminate() {}
    }
  })
  await page.goto('./#audio')
  await mode(page,'edit').click()
  await page.locator('#soundFile').setInputFiles(await fixture())
  const transcribe = page.locator('#transcribeSelection')
  await expect(transcribe).toBeEnabled()
  await page.locator('#startAt').fill('0.2')
  await page.locator('#endAt').fill('0.7')
  await transcribe.click()
  const text = page.getByLabel('Selection transcript')
  await expect(text).toHaveValue('The morning train.')
  expect(await page.evaluate(() => window.lastInput)).toEqual({task:'speech',samples:8000})
  await text.fill('The evening train.')
  expect((await download(page,page.locator('#downloadTranscript'))).toString()).toBe('The evening train.')
  await page.locator('#voiceTranscript').click()
  await expect(page.locator('#voiceText')).toHaveValue('The evening train.')
})
