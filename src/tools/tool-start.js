// The example opens a control in the current tool. Never start a job, send a
// file, request device access or overwrite a draft from the help button.
import { photos, teapot } from '../photos.js'

const movie = '.movieWelcome [data-upload], .movieProps [data-replace]'
const relief = '#depth, #mediaAsset, #composeMedia'
const speech = '#voiceText, #soundFile, #speech, #composeMedia, .mediaStudio textarea'
const clipDraft = '.videoComposer textarea, .mediaStudio textarea'
const paperBoat = 'A folded paper boat turns slowly in a pool of rainwater.'
const narration = 'The tide has turned. Follow the gulls past the lighthouse.'

// One short introduction, an example, the associated controls, and an
// optional input. Alternatives account for the landing and editing states.
export const toolStarts = {
  image: [
    'Make a picture from words.',
    'Describe a scene, then choose a model. Try a red umbrella on a snowy footbridge.',
    '#description', 'A red umbrella on a snowy footbridge, reflected in a dark canal.',
  ],
  video: [
    'Turn still photos into a video.',
    'Try three landscapes, change a camera move and preview the sequence.',
    '#sequenceDemo, #moves, .seqTransport [data-play]',
  ],
  enhancer: [
    'Enlarge and sharpen a photo.',
    'Use the portrait to compare the original with a sharper, larger copy.',
    '#uploadPhoto, #compare', photos[12],
  ],
  ads: [
    'Design a product ad.',
    'Try the teapot picture, write a headline and choose a crop.',
    '#uploadPhoto, #headline', teapot,
  ],
  edit: [
    'Paint on layers, add text and finish a photo.',
    'Add a title with the Text tool, then choose a square crop. Save edits keeps the layers editable.',
    '#aspect',
  ],
  motion: [
    'Animate a photo and headline.',
    'Try an editable title card. Change the words and preview the motion.',
    '.motionChoices button, #headline',
  ],
  realtime: [
    'Draw and see changes as you go.',
    'Open an example, choose Select and move one shape. Use Undo to go back.',
    '#examples',
  ],
  nodes: [
    'Join steps in a reusable workflow.',
    'Open the blue print and change its filter. Save the result to Files.',
    '#workflow, #changeInput',
  ],
  connections: [
    'Bring notes into a draft.',
    'Find Google Docs. In the desktop app, connect your account to choose a line for a draft.',
    '.connectionDesk input[type=search]', 'Google Docs',
  ],
  workspace: [
    'Share workflow apps with your team.',
    'Open your team’s studio link and sign in. Choose Share apps to see which workflows your team can use.',
    '.workspaceTabs a, .workspaceSetup button, .workspacePane button',
  ],
  files: [
    'Find and organize your work.',
    'Make a folder named Summer trip, then upload your favorite photos.',
    '#newFolder',
  ],
  retouch: [
    'Change part of a picture.',
    'Choose Tint, brush over one area and apply your new color.',
    '#regionEffect',
  ],
  moodboards: [
    'Group photos and find colors.',
    'Choose Still water from the starter boards and try Find colors.',
    '#boardPresets button, #showPresets',
  ],
  'ad-studio': [
    'Save a brand for future ads.',
    'Name your shop Morning Clay. Choose a logo and change the headline.',
    '.kitName input[name=brand]', 'Morning Clay',
  ],
  apps: [
    'Run a workflow as a simple form.',
    'Choose a saved app or a starter. For an image filter, pick a photo and run the app.',
    '.appLibrary [aria-label="App version"]',
  ],
  graph: [
    'Connect tools on a canvas.',
    'Try changing the blue print to another filter. Drag from a dot to join two steps.',
    '.graph-print select, .graphActions input',
  ],
  '3d': [
    'Raise bright areas into a surface.',
    'Try moving Depth to the left to make bright areas sink into the picture.',
    relief,
  ],
  vectorize: [
    'Trace an image as scalable shapes.',
    'Open the example and compare a four-color drawing with smooth curves.',
    '[data-example], #traceMode',
  ],
  audio: [
    'Record, mix or trim sound.',
    'Start with a travel voiceover. Choose a voice before generating. The first use may download 124 MB.',
    speech, narration,
  ],
  'video-editor': [
    'Trim, crop and title your clip.',
    'Choose a short video. Trim the first second, set the frame to Square and add a title.',
    movie,
  ],
  'video-enhancer': [
    'Improve the detail in a clip.',
    'Choose a soft shot. Raise Sharpen a little and compare with the original.',
    movie,
  ],
  gif: [
    'Make a GIF from a clip or pictures.',
    'Try the three example pictures. Choose Back and forth, then make the GIF and check its file size.',
    '[data-example], .gifOptions select[name=direction]',
  ],
  lipsync: [
    'Match a face to speech.',
    'Try a clear portrait or video of one speaker with a short recording. Get consent first. A paid fal key is required.',
    '.mediaStudio [name=speechMode], .mediaStudio [name=video], #composeMedia',
  ],
  recast: [
    'Change who appears in a clip.',
    'Try a presenter against a plain wall with a clear portrait. Get consent first. A paid fal key is required.',
    '.mediaStudio [name=video], #composeMedia',
  ],
  'motion-transfer': [
    'Copy movement from a video.',
    'Try a full-length photo and a clip of a slow wave. Get consent first. A paid fal key is required.',
    '.mediaStudio [name=video], #composeMedia, #mediaUpload',
  ],
  film: [
    'Describe a scene to make a clip.',
    'Try the paper boat. Local video needs a model on your computer. Paid video needs a fal key.',
    clipDraft, paperBoat,
  ],
  animate: [
    'Give a still photo movement.',
    'Try a slow pan on the example. Camera moves work in the browser. Paid animation needs a fal key.',
    '.motionMoves button, #mediaAsset, #composeMedia',
  ],
  speech: [
    'Read a script aloud in English.',
    'Try a short travel story. Local voices may download 124 MB. Paid speech needs a fal key.',
    speech, narration,
  ],
  mesh: [
    'Turn a photo into a 3D object.',
    'Try one object on a plain background. Preview depth for free. Full reconstruction needs a paid fal key.',
    relief,
  ],
  remove: [
    'Cut a subject out of a picture.',
    'Remove matching edge colors on a plain background. For a busy scene try Find subject locally, or use BiRefNet with a paid fal key.',
    '[data-example], [data-edge], #composeMedia, #mediaAsset',
  ],
  train: [
    'Teach a model your visual style.',
    'Choose several drawings in the same ink style that you own. Prepare them here for free. Training needs a paid fal key.',
    '#composeMedia, [name=dataset]',
  ],
  style: [
    'Create art in a trained style.',
    'Choose a finished style from training. Add a scene such as a harbor at sunrise after your trigger word. Requires a paid fal key.',
    '#composeMedia, .mediaStudio textarea',
  ],
  imagineart: [
    'Make art with your ImagineArt key.',
    'Choose Image, pick a model and describe a snowy harbor. Review the price before sending.',
    '.iaDesk select[name=task]',
  ],
  rates: [
    'Estimate the price of a project.',
    'Set the number of outputs to ten, then compare the cost of ten images across providers.',
    '.ratesDesk input[name=count]',
  ],
  app: [
    'Connect a device or edit a local photo.',
    'Choose a picture here, crop it in Edit and download a PNG to this device.',
    '[data-local] button',
  ],
  hosts: [
    'Edit a picture for a desktop app.',
    'Export a texture as a PNG, crop it here, then bring the edited copy back.',
    '[data-take-file]',
  ],
  'motion-studio': [
    'Move text and shapes over time.',
    'Play the title card, change the text, then move the playhead and add a key to set another position.',
    '.motionTimeline [data-play], .motionStudio [data-play], [data-play]',
  ],
  agent: [
    'Draft an idea with a writing model.',
    'Try planning a short film in three shots. Choose a writing model before sending.',
    '#brief', 'Plan three shots of a bicycle crossing a city at sunrise.',
  ],
}

export function toolStart({ id, $, openAsset, toast, onOpen }) {
  const settings = id === 'moodboards' && /^#\/?feed(?:\?|$)/.test(location.hash)
    ? ['Browse and share gallery pictures.',
        'Connect your gallery, then search the public pictures for a rocky coast. Sign in to post or send a file.',
        '#communityFilter input[type=search], #galleryOrigin, #gallerySetup summary', 'rocky coast']
    : toolStarts[id]
  if (!settings) return
  const [line, example, selector, sample] = settings
  const control = document.createElement('button')
  control.className = 'toolStart'
  control.innerHTML = '<span></span><b>Example</b>'
  control.firstChild.textContent = line
  control.setAttribute('aria-label', line + ' Show an example')
  let active = true, stop
  control.onclick = async () => {
    onOpen()
    try {
      const { showExample } = await import('./first-project.js')
      if (!active) return
      const container = id === 'realtime' ? $('live') : $('screens')
      // Prefer the intended field over a fallback that happens to appear first
      // in the page, such as the Narration tab above the script.
      let field
      for (const target of selector.split(',')) {
        field = [...container.querySelectorAll(target.trim())].find(
          el => !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length,
        )
        if (field) break
      }
      if (!field) return toast('Wait for the tool to open or finish the current task, then try again.')
      let action, label
      if (sample && field.id === 'uploadPhoto' && !$('result')) {
        label = 'Open example'
        action = () => openAsset(id, sample)
      } else if (sample && !field.value && field.matches('textarea, input[type=text], input[type=search], input:not([type])')) {
        label = field.type === 'search' ? 'Try this search' : 'Use this text'
        action = () => {
          if (field.value) return field.focus()
          field.value = sample
          field.dispatchEvent(new Event('input', { bubbles: true }))
          field.focus()
        }
      }
      stop = showExample(field, line, example, label, action)
    } catch {
      toast('The example could not open. Reload the studio and try again.')
    }
  }
  const compact = control.cloneNode(true)
  compact.onclick = control.onclick
  $('sidebar').querySelector('.brand').after(control)
  $('rail').append(compact)
  return () => {
    active = false
    stop?.()
    compact.remove()
    control.remove()
  }
}
