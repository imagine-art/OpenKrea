import {
  Home,
  ReceiptText,
  Sparkles,
  PanelsTopLeft,
  Image as Picture,
  Video,
  WandSparkles,
  Megaphone,
  PencilRuler,
  Spline,
  Paintbrush,
  Workflow,
  FolderOpen,
  Cable,
  Box,
  SplinePointer,
  AudioLines,
  Film,
  Bot,
  Network,
  Scissors,
  Speech,
  GraduationCap,
  Palette,
  Boxes,
  Clapperboard,
  BookImage,
  SwatchBook,
  Grid2X2,
  ScissorsLineDashed,
  FileVideo,
  AudioWaveform,
  UsersRound,
  PersonStanding,
  PaintbrushVertical,
  GalleryHorizontalEnd,
  BetweenHorizontalStart,
} from 'lucide'
import { live } from './capture.js'
import { media, agent } from './media.js'
import { home } from './home.js'
import { library } from './library.js'
import { imageView } from './image.js'
import { nodes } from './nodes.js'
import { assetEditor } from './editor.js'

export const builtinTools = {
  home: { contract: 1, version: '1.3.0', label: 'Home', icon: Home, color: '#fafafa', mount: home },
  image: {
    contract: 1,
    version: '1.3.0',
    label: 'Image',
    icon: Picture,
    color: '#4aaeff',
    mount: imageView,
    acceptsAsset: true,
    tracksFiles: true,
  },
  video: {
    contract: 1,
    version: '1.1.0',
    label: 'Video',
    icon: Video,
    color: '#ffa900',
    mount: assetEditor,
    acceptsAsset: true,
  },
  enhancer: {
    contract: 1,
    version: '1.1.0',
    label: 'Enhancer',
    icon: WandSparkles,
    color: '#444',
    mount: assetEditor,
    acceptsAsset: true,
  },
  ads: {
    contract: 1,
    version: '1.2.0',
    label: 'Ad layouts',
    icon: Megaphone,
    color: '#e97550',
    mount: assetEditor,
    acceptsAsset: true,
  },
  edit: {
    contract: 1,
    version: '1.2.0',
    label: 'Edit',
    icon: PencilRuler,
    color: '#8848bd',
    async mount(context) {
      await assetEditor(context)
      if (context.routeData?.firstProject && !context.signal.aborted) {
        const { firstProject } = await import('./first-project.js')
        if (!context.signal.aborted) firstProject(context)
      }
    },
    acceptsAsset: true,
  },
  motion: {
    contract: 1,
    version: '1.1.0',
    label: 'Motion',
    icon: Spline,
    color: '#355ce6',
    mount: assetEditor,
    acceptsAsset: true,
  },
  realtime: {
    contract: 1,
    version: '1.2.0',
    label: 'Realtime',
    icon: Paintbrush,
    color: '#25af96',
    mount: live,
    live: true,
  },
  nodes: {
    contract: 1,
    version: '1.4.0',
    label: 'Workflows',
    icon: Workflow,
    color: '#0076ed',
    mount: nodes,
    projectMenu: true,
  },
  connections: {
    contract: 1,
    version: '1.0.0',
    label: 'Connections',
    icon: Cable,
    color: '#278973',
    async mount(ctx) {
      const { connections } = await import('./connections.js')
      if (!ctx.signal.aborted) return connections(ctx)
    },
  },
  files: {
    contract: 1,
    version: '1.1.0',
    label: 'Files',
    icon: FolderOpen,
    color: '#8787a2',
    mount: library,
    tracksFiles: true,
  },
  retouch: {
    contract: 1,
    version: '1.0.0',
    label: 'Change region',
    icon: PaintbrushVertical,
    color: '#9059df',
    acceptsAsset: true,
    mount: async (context) => {
      const module = await import('./retouch.js')
      if (!context.signal.aborted) return module.retouch(context)
    },
  },
  moodboards: {
    contract: 1,
    version: '1.0.0',
    label: 'Photo boards',
    icon: GalleryHorizontalEnd,
    color: '#de6962',
    acceptsAsset: true,
    mount: async (context) => {
      const module = await import('./moodboards.js')
      if (!context.signal.aborted) return module.moodboards(context)
    },
  },
  lookbook: {
    contract: 1,
    version: '1.0.0',
    label: 'PDF Lookbook',
    icon: BookImage,
    color: '#c2503f',
    mount: async (context) => {
      const module = await import('./lookbook.js')
      if (!context.signal.aborted) return module.lookbook(context)
    },
  },
  'ad-studio': {
    contract: 1,
    version: '1.1.0',
    label: 'Brand kit',
    icon: SwatchBook,
    color: '#ed7a3d',
    acceptsAsset: true,
    mount: async (context) => {
      const module = await import('./brand.js')
      if (!context.signal.aborted) return module.brand(context)
    },
  },
  apps: {
    contract: 1,
    version: '1.3.0',
    label: 'Apps',
    icon: Grid2X2,
    color: '#167bfb',
    projectMenu: true,
    mount: async (context) => {
      const module = await import('./apps.js')
      if (!context.signal.aborted) return module.apps(context)
    },
  },
  graph: {
    contract: 1,
    version: '1.3.1',
    label: 'Workflow editor',
    projectMenu: true,
    icon: Network,
    color: '#3878fa',
    mount: (context) =>
      import('./graph.js').then((module) =>
        context.signal.aborted ? undefined : module.graph(context),
      ),
    acceptsAsset: false,
  },
  '3d': {
    contract: 1,
    version: '1.1.0',
    label: '3D relief',
    icon: Box,
    color: '#8264eb',
    mount: (context) =>
      import('./geometry.js').then((module) =>
        context.signal.aborted ? undefined : module.geometry(context),
      ),
    acceptsAsset: true,
  },
  vectorize: {
    contract: 1,
    version: '1.1.0',
    label: 'Vectorize',
    icon: SplinePointer,
    color: '#20a6b1',
    mount: (context) =>
      import('./vector.js').then((module) =>
        context.signal.aborted ? undefined : module.vector(context),
      ),
    acceptsAsset: true,
  },
  audio: {
    contract: 1,
    version: '1.2.0',
    label: 'Audio',
    icon: AudioLines,
    color: '#dc693c',
    mount: (context) =>
      import('./audio.js').then((module) =>
        context.signal.aborted ? undefined : module.audio(context),
      ),
    acceptsAsset: false,
  },
  'video-editor': {
    contract: 1,
    version: '1.0.0',
    label: 'Video Editor',
    icon: ScissorsLineDashed,
    color: '#497ace',
    mount: movieTool,
  },
  'video-enhancer': {
    contract: 1,
    version: '1.0.0',
    label: 'Video Enhancer',
    icon: FileVideo,
    color: '#a54afe',
    mount: movieTool,
  },
  lipsync: {
    contract: 1,
    version: '1.0.0',
    label: 'Lip sync',
    icon: AudioWaveform,
    color: '#8865e4',
    mount: media,
  },
  recast: {
    contract: 1,
    version: '1.0.0',
    label: 'Replace a person',
    icon: UsersRound,
    color: '#c160ad',
    mount: media,
  },
  'motion-transfer': {
    contract: 1,
    version: '1.0.0',
    label: 'Motion transfer',
    icon: PersonStanding,
    color: '#bc6fd1',
    mount: media,
  },
  film: {
    contract: 1,
    version: '1.2.0',
    label: 'Text to video',
    icon: Film,
    color: '#f68b1c',
    mount(ctx) {
      if (!ctx.routeData?.compose && !ctx.routeData?.prompt)
        return assetEditor({ ...ctx, id: 'video', textVideo: true })
      media(ctx)
      const back = document.createElement('button')
      back.textContent = '← Local video draft'
      back.onclick = () => ctx.openTool('film', { returnDraft: ctx.state.prompt })
      ctx.screen.querySelector('.mediaStudio').prepend(back)
    },
    acceptsAsset: false,
  },
  animate: {
    contract: 1,
    version: '1.1.0',
    label: 'Animate a photo',
    icon: Clapperboard,
    color: '#e8a229',
    async mount(ctx) {
      if (ctx.src || ctx.routeData?.compose) {
        media(ctx)
        const back = document.createElement('button')
        back.textContent = '← Try local video'
        back.onclick = () =>
          ctx.openTool('animate', { preview: ctx.state.source, motion: ctx.state.prompt })
        ctx.screen.querySelector('.mediaStudio').prepend(back)
        return
      }
      const { animate } = await import('./animate.js')
      if (!ctx.signal.aborted) return animate(ctx)
    },
    acceptsAsset: true,
  },
  speech: {
    contract: 1,
    version: '1.2.0',
    label: 'Text to speech',
    icon: Speech,
    color: '#239aab',
    mount: (ctx) =>
      import('./speech.js').then((tool) => {
        if (!ctx.signal.aborted) return tool.speech(ctx)
      }),
    acceptsAsset: false,
  },
  mesh: {
    contract: 1,
    version: '1.1.0',
    label: 'Image to 3D',
    icon: Boxes,
    color: '#8855df',
    async mount(ctx) {
      if (ctx.src || ctx.params.get('provider') === 'fal' || ctx.routeData?.compose) {
        media(ctx)
        const back = document.createElement('button')
        back.textContent = '← Compare local relief'
        back.onclick = () => {
          if (ctx.params.get('provider') === 'fal') history.replaceState(null, '', '#mesh')
          ctx.openTool('mesh', { preview: ctx.state.source || ctx.src })
        }
        ctx.screen.querySelector('.mediaStudio').prepend(back)
        return
      }
      const { geometry } = await import('./geometry.js')
      if (!ctx.signal.aborted) return geometry({ ...ctx, src: ctx.routeData?.preview })
    },
    acceptsAsset: true,
  },
  remove: {
    contract: 1,
    version: '1.1.0',
    label: 'Cut out a subject',
    icon: Scissors,
    color: '#e36893',
    async mount(ctx) {
      if (ctx.params.get('provider') === 'fal') {
        media(ctx)
        const back = document.createElement('a')
        back.href = '#remove'
        back.textContent = '← Use the local color tool'
        ctx.screen.firstElementChild.prepend(back)
        return
      }
      const { removeBackground } = await import('./remove.js')
      if (!ctx.signal.aborted) return removeBackground(ctx)
    },
    acceptsAsset: true,
  },
  train: {
    contract: 1,
    version: '1.2.0',
    label: 'Style training',
    icon: GraduationCap,
    color: '#2a77fd',
    mount: media,
    acceptsAsset: false,
  },
  style: {
    contract: 1,
    version: '1.2.0',
    label: 'Use a trained style',
    icon: Palette,
    color: '#d868d6',
    mount: media,
    acceptsAsset: false,
  },
  hosts: {
    contract: 1,
    version: '1.0.0',
    label: 'Desktop apps',
    icon: PanelsTopLeft,
    color: '#7061dc',
    async mount(ctx) {
      if (ctx.params.get('tab') === 'devices') {
        const { devices } = await import('./hosts-native.js')
        if (!ctx.signal.aborted) return devices(ctx)
        return
      }
      const module = await import('./hosts.js')
      if (!ctx.signal.aborted) return module.hosts(ctx)
    },
  },
  'motion-studio': {
    contract: 1,
    version: '1.1.0',
    label: 'Motion Studio',
    icon: BetweenHorizontalStart,
    color: '#7051ff',
    acceptsAsset: true,
    mount: async (context) => {
      const module = await import('./motion-studio.js')
      if (!context.signal.aborted) return module.motionStudio(context)
    },
  },
  imagineart: {
    contract: 1, version: '1.0.0', label: 'ImagineArt', icon: Sparkles, color: '#8866ed',
    acceptsAsset: true,
    async mount(ctx) {
      const { imagineart } = await import('./imagineart.js')
      if (!ctx.signal.aborted) return imagineart(ctx)
    },
  },
  rates: {
    contract: 1, version: '1.0.0', label: 'Models and rates', icon: ReceiptText, color: '#20735e',
    async mount(ctx) {
      const { rates } = await import('./rates.js')
      if (!ctx.signal.aborted) return rates(ctx)
    },
  },
  workspace: {
    contract: 1, version: '1.0.0', label: 'Workspace', icon: UsersRound, color: '#336add',
    async mount(ctx) {
      const { workspace } = await import('./workspace.js')
      if (!ctx.signal.aborted) return workspace(ctx)
    },
  },
  agent: {
    contract: 1,
    version: '1.3.0',
    label: 'Creative agent',
    icon: Bot,
    color: '#1ca473',
    mount: agent,
    acceptsAsset: false,
  },
}

async function movieTool(context) {
  const module = await import('./movie.js')
  if (!context.signal.aborted) return module.movie(context)
}
