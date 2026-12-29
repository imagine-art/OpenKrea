import { useStore } from '../../core/store.ts'
import type { AppModule } from '../../core/types.ts'
import { options, shapeTools } from './tools.ts'

function Panel() {
  const { fill } = useStore(options)
  return (
    <>
      <p className="note">
        Pick Rectangle, Ellipse or Line above the canvas and drag. Hold Shift for squares, circles and straight angles.
        Move drags any shape to a new place.
      </p>
      <label>
        <input type="checkbox" checked={fill} onChange={(e) => options.set({ fill: e.target.checked })} /> Fill rectangles
        and ellipses
      </label>
    </>
  )
}

export default { id: 'shapes', title: 'Shapes', Component: Panel, tools: shapeTools } satisfies AppModule
