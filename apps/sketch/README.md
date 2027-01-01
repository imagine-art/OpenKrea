# OpenKrea Sketch

A small drawing app with one job: draw on the left and watch the preview on the right follow every stroke. It is separate from the full studio and easy to read if you want to build your own canvas.

```bash
cd apps/sketch
npm install
npm start
```

Open `http://127.0.0.1:5173`. It needs Node 22.12 or newer. The built-in preview is a paint filter, not an AI model. To use one, open the **fal.ai** panel and add your own key. fal charges your account for each image.

| Panel | What it does |
| --- | --- |
| **Shapes** | Draw rectangles, ellipses and lines, and move them later. |
| **Start from a picture** | Draw on top of a photo or illustration. |
| **Compare styles** | See one sketch in several styles side by side. |
| **Versions** | Keep, compare, restore and download earlier results. |
| **Upscale** | Enlarge a result 2x or 4x. |
| **Make a clip** | Turn a finished frame into a short camera move. |
| **Save and open** | Keep a drawing after a reload or save it to a file. |
| **fal.ai** | Generate from the sketch with your own key. |
| **Local model** | Generate with a Stable Diffusion server on your own machine. |

## Add a panel

Each folder in `src/modules/` with an `index.tsx` appears in the app. It exports an `AppModule` (see [the types](src/core/types.ts)). Run `npm run check` before you open a pull request.

Licensed under [Apache-2.0](../../LICENSE).
