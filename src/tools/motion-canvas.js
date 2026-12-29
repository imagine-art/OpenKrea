// Motion Canvas 3.17.2. The v1 project remains the source of editable keys,
// including template slots, undo snapshots and the first-pose rig bindings.
import {
  all, createSignal, Logger, PlaybackManager, PlaybackStatus, SharedWebGLContext, threads,
  useDuration, Vector2,
} from '@motion-canvas/core'
import { ReadOnlyTimeEvents } from '@motion-canvas/core/lib/scenes/timeEvents/ReadOnlyTimeEvents'
import { Circle, Img, makeScene2D, Node, Rect, Scene2D, Txt } from '@motion-canvas/2d'
import { curves, insertKey } from './motion-engine.js'
import { rigPose } from './motion-rig.js'

// A photo is resampled differently after any use on a GPU canvas. Keep layer
// caches on the same CPU path as the frame below, so seeking, reopening a
// project and exporting it all return exactly the pixels in the preview.
Node.prototype.cacheCanvas = () => document.createElement('canvas').getContext('2d', { willReadFrequently: true })

// Use the project's validated, decoded images. Never let Img resolve a URL
// relative to the domain root or keep a user's upload in its global pool.
class LocalPhoto extends Img {
  constructor(image, width, height) {
    const cover = Math.max(width / image.width, height / image.height)
    super({ src: null, size: [image.width * cover, image.height * cover] })
    this.decoded = image
  }

  image() {
    return this.decoded
  }
}

function makeLayer(layer, images, width, height) {
  switch (layer.type) {
    case 'Photo':
      return new Rect({
        size: [width, height], clip: true,
        children: [new LocalPhoto(images.get(layer.src), width, height)],
      })
    case 'Text':
      return new Txt({
        text: layer.text, textWrap: 'pre', fontFamily: '"Inter Variable", sans-serif',
        fontWeight: 800, fontSize: width * 0.143, lineHeight: width * 0.146,
        shadowColor: '#00000066', shadowBlur: width * 0.009,
      })
    case 'Circle':
      return new Circle({ size: Math.min(width, height) * 0.24 })
    case 'Bar':
      return new Rect({ size: [width * 0.58, height * 0.106] })
  }
}

const values = ({ x, y, scale, angle, alpha }) => ({ x, y, scale, angle, alpha })
const eventName = (layer, key) => layer + '/' + key

// Each layer is a Motion Canvas signal tweened through its keys. A first
// key after zero holds its pose. Easing belongs to the outgoing interval.
function* animate(keys, channel, layer) {
  channel(values(keys[0]))
  for (const [i, key] of keys.entries()) {
    const duration = useDuration(eventName(layer, i))
    if (duration > 0) yield* channel(values(key), duration, curves[(keys[i - 1] || key).ease])
  }
}

class MotionScene extends Scene2D {
  constructor(canvas, project, images) {
    const { width, height } = canvas
    const logger = new Logger()
    const graphics = new SharedWebGLContext(logger)
    const clock = new PlaybackManager()
    // Persisted times are normalized to 1000 ticks, independent of output fps.
    clock.fps = 1000 / project.seconds
    clock.duration = 1000
    const channels = project.layers.map(({ keys }) => createSignal(values(keys[0])))
    const description = makeScene2D(function* (view) {
      view.fill(project.background)
      yield* all(...project.layers.map(({ keys }, i) => animate(keys, channels[i], i)))
    })
    super({
      ...description, name: 'Motion', logger, size: new Vector2(width, height), resolutionScale: 1,
      playback: new PlaybackStatus(clock), timeEventsClass: ReadOnlyTimeEvents,
      sharedWebGLContext: graphics,
    })
    clock.setup([this])
    this.clock = clock
    this.graphics = graphics
    this.channels = channels
    this.project = project
    this.retime()
    this.context = canvas.getContext('2d', { willReadFrequently: true })
    this.animation = () => threads(() => description.config(this.getView()))
    this.nodes = this.execute(() => {
      const nodes = project.layers.map((layer) => makeLayer(layer, images, width, height))
      this.getView().add(nodes)
      return nodes
    })
  }

  secondsAt(t) {
    return this.playback.framesToSeconds(t)
  }

  ticksAt(seconds) {
    return seconds * this.clock.fps
  }

  retime() {
    this.meta.timeEvents.set(this.project.layers.flatMap(({ keys }, i) =>
      keys.map(({ t }, k) => ({ name: eventName(i, k), targetTime: this.secondsAt(t) })),
    ))
    this.reload()
  }

  markers(layer) {
    return this.meta.timeEvents.get()
      .filter(({ name }) => layer === undefined || name.startsWith(layer + '/'))
      .map(({ targetTime }) => Math.round(this.ticksAt(targetTime)))
  }

  setKey(index, changes) {
    const layer = this.project.layers[index]
    const count = layer.keys.length
    insertKey(layer, this.clock.frame, changes, this.keys[index])
    if (count !== layer.keys.length) this.retime()
  }

  removeKey(index) {
    const layer = this.project.layers[index]
    if (layer.keys.length < 2) return
    layer.keys = layer.keys.filter((key) => key.t !== this.clock.frame)
    this.retime()
  }

  frame(t) {
    return this.execute(() => {
      // Run the parallel scene from zero with a single variable time step.
      // This also handles reverse seeks, edits and fractional encoder times
      // without replaying or caching the intervening frames.
      this.clock.frame = 0
      this.clock.speed = t
      const run = this.animation()
      run.next()
      this.clock.frame = t
      if (t > 0) run.next()
      run.return()
      const { layers } = this.project
      this.keys = this.channels.map((channel, i) => {
        const track = layers[i].keys
        const key = track.findLast((k) => k.t <= t) || track[0]
        return { ...(key.t === t ? key : channel()), t, ease: key.ease }
      })
      const { width, height } = this.context.canvas
      this.poses = rigPose(layers, this.keys, width, height)
      for (const [i, node] of this.nodes.entries()) {
        const layer = layers[i]
        const { matrix: [a, b, , , x, y], alpha } = this.poses[i]
        const scale = Math.hypot(a, b)
        node.position([x - width / 2, y - height / 2])
        node.rotation(Math.atan2(b, a) * 180 / Math.PI)
        node.opacity(alpha)
        if (layer.type !== 'Photo') node.fill(layer.color)
        if (layer.type === 'Text') {
          if (node.text() !== layer.text) node.text(layer.text)
          const fit = Math.min(1, width * 0.92 / Math.max(1, node.width()))
          node.scale([scale * fit, scale])
        } else node.scale(scale)
      }
      this.draw(this.context)
      return this.keys
    })
  }

  pick(x, y) {
    return this.execute(() => {
      const point = this.transformMousePosition(x, y)
      const index = this.nodes.findLastIndex((node) => node.opacity() > 0 && node.hit(point))
      if (index >= 0) return { index, delta: this.poses[index].drag }
    })
  }

  close() {
    for (const node of this.nodes) node.dispose()
    this.getView().dispose()
    for (const signal of this.channels) signal.context.dispose()
    this.graphics.dispose()
  }
}

export function openMotion(canvas, project, images) {
  return new MotionScene(canvas, project, images)
}
