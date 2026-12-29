# Third-party notices

OpenKrea's own code is licensed under [Apache-2.0](LICENSE). We thank the projects and creators whose work makes the studio possible. This index points to the original notices, license texts and source records.

## Browser studio

The [browser notices](public/third-party-notices.txt) and [license files](public/licenses/) ship with the site. The [package lock](package-lock.json) records exact versions.

| Use | Components and licenses |
| --- | --- |
| Type and icons | Inter via Fontsource (SIL OFL 1.1), Lucide (ISC) and icons derived from Feather (MIT) |
| Canvas and image editing | Konva and [Magic Wand](public/licenses/magic-wand.txt) (MIT), ImageTracer.js (Unlicense) |
| Workflows, lists and search | Drawflow, Viselect, SortableJS and driver.js (MIT), [Fuse.js](public/licenses/fuse.txt) (Apache-2.0) |
| Local storage and archives | idb-keyval (Apache-2.0), fflate (MIT) |
| Motion and 3D | Tween.js, Three.js, the Comfy Org FBX exporter, [Motion Canvas](public/licenses/motion-canvas.txt) and [Matter.js](public/licenses/motion-render.txt) (MIT) |
| Audio and video | WaveSurfer.js and MP4Box.js (BSD-3-Clause), mp4-muxer, webm-muxer, [audio-buffer-utils](public/licenses/audio-buffer-utils.txt), [JavaScript Undo Manager](public/licenses/audio-undo.txt) and the Odyssey SDK (MIT) |
| Website import | parse5 (MIT) and entities (BSD-2-Clause) |
| Image enhancement | TensorFlow.js (Apache-2.0) and the UpscalerJS default model (MIT) |
| Ad design | [Fuobe layouts](public/licenses/ad-layout.txt) and [undo history](public/licenses/ad-history.txt) (MIT), [d3-dsv](public/licenses/d3-dsv.txt) (ISC) |
| Community and pricing | [PocketBase and its JavaScript SDK](public/community/LICENSE.txt), [OpenAI CLIP](public/community/CLIP-LICENSE.txt) and [PriceToken](public/licenses/pricetoken.txt) (MIT) |

For gallery photographs, sample outputs and screenshots, see the [media sources](docs/media-sources.md). The gallery photographs use the [Unsplash License](https://unsplash.com/license).

## Editor sources

- **Layers.** [miniPaint](vendor/minipaint/UPSTREAM.md) supplies the editor, dictionaries, icons and GIF worker under the [MIT license](vendor/minipaint/LICENSE). The [editor notices](public/minipaint/NOTICES.txt) include the [JSManipulate filters](vendor/jsmanipulate/UPSTREAM.md).
- **Video timeline.** [Omniclip](vendor/omniclip/UPSTREAM.md) supplies timeline and editing controls under the [MIT license](vendor/omniclip/LICENSE). [Carbon](vendor/omniclip/s/icons/carbon-icons/LICENSE.md), [Material Design](vendor/omniclip/s/icons/material-design-icons/LICENSE.md) and [Remix Icon](vendor/omniclip/s/icons/remix-icon/LICENSE.md) use Apache-2.0. [Gravity UI](vendor/omniclip/s/icons/gravity-ui/LICENSE.md) uses MIT.
- **3D.** The [3D notices](public/mesh-notices.txt) cover Google model-viewer (Apache-2.0), [SuperSplat](vendor/supersplat/UPSTREAM.md), its [viewer](vendor/supersplat/LICENSE-viewer), PlayCanvas and [LodePNG](public/static/lib/lodepng/LICENSE). The browser reconstruction code adapts [python-visual-hull](public/LICENSE-visual-hull.txt) (MIT).
- **Realtime.** The redraw queue adapts SketchLive (MIT). Input and recording adapt WebRTC samples (BSD-3-Clause). The [browser notices](public/third-party-notices.txt) include both license texts.

## Browser models and adapted code

- **Inference.** [ONNX Runtime Web](public/licenses/onnxruntime.txt) (MIT) includes [additional third-party notices](public/licenses/onnxruntime-third-party.txt). The model loaders adapt [Massless](public/licenses/massless.txt) (MIT).
- **Speech.** The English speech worker adapts [OpenHiggsfield](https://github.com/imagine-art/OpenHiggsfield) code under Apache-2.0. It uses [Kokoro-82M](public/licenses/kokoro.txt) (Apache-2.0) and [CMUdict](public/licenses/cmudict.txt) (BSD-2-Clause). Voice blending adapts [kokoro-onnx](public/licenses/kokoro-onnx.txt) (MIT).
- **Agent inputs.** The [browser notices](public/third-party-notices.txt) identify the optional ONNX downloads of OpenAI Whisper tiny.en from Xenova and Google MobileNetV2 from WebNN (Apache-2.0).
- **Enhancement.** The [tiling and comparison code](public/licenses/enhancer.txt) adapts [Real-ESRGAN](public/licenses/Real-ESRGAN.txt), Diffusers and Fuobe. The video tools use [oflow](public/licenses/oflow.txt) for optical flow.
- **Writing.** The local writer adapts [OpenHeyGen](https://github.com/imagine-art/OpenHeyGen) code under Apache-2.0. It uses [SmolLM2](public/licenses/smollm2.txt), [Transformers.js](public/licenses/transformers.txt) and [Tokenizers](public/licenses/tokenizers.txt) under Apache-2.0, plus [Jinja](public/licenses/jinja.txt) under MIT.
- **Pixel art.** The [sampling code](src/local/pixel/sample.js) adapts [Mini Pixel Art](public/licenses/mini-pixel-art.txt) (MIT) for a browser worker. Read the [upstream notice](public/licenses/mini-pixel-art-notice.txt) for the model's training data and terms.
- **Subject selection.** The [worker](src/local/subject-worker.js) uses [U²-NetP](public/licenses/u2net.txt) (Apache-2.0) with processing adapted from [rembg](public/licenses/rembg.txt) (MIT) through [OpenFal](https://github.com/imagine-art/OpenFal).

## Local runner and desktop downloads

The [runner dependencies](runtime/package.json) include Clack prompts, the [fal client](runtime/adapters/NOTICE-image-references.txt), Hugging Face Hub, http-proxy-3, [image-size](runtime/workflows/LICENSE-image-size.txt), open, pid-port, proper-lockfile, sirv, [Croner](runtime/LICENSE-croner.txt), [oauth4webapi](runtime/connections/LICENSE-oauth4webapi.md) and the Odyssey SDK (MIT). The ImagineArt SDK uses Apache-2.0. The [runner lockfile](runtime/package-lock.json) records versions and dependency licenses.

The [native package notices](src-tauri/notices/UPSTREAM.md) cover Tauri, its plugins and Rust dependencies. The [workspace service notices](workspace/THIRD-PARTY-NOTICES.txt) cover its server packages. The [host integrations](hosts/) keep the relevant license files alongside their adapters.

The [portable packager](runtime/portable.py) includes Node.js with its own `NODE-LICENSE.txt`. The extracted folder also contains the browser notices at `site/third-party-notices.txt` and package notices under `runtime/node_modules/`.

The [Z-Image and Wan workflows](runtime/workflows/README.md) adapt Fuobe graphs under the [MIT license](runtime/workflows/LICENSE-Fuobe.txt). The [Colab notebook](runtime/Studio-Colab.ipynb) adapts OpenHiggsfield's interactive rendering code. Its [notice](runtime/NOTICE-colab.txt) and [Apache-2.0 license](runtime/LICENSE-colab.txt) accompany the notebook.

## Separate downloads and services

On first setup, the [source installer](runtime/adapters/install-source.py) downloads pinned revisions of the requested tools and verifies their files. [AI Toolkit](vendor/ai-toolkit/UPSTREAM.md) by Ostris, LLC uses the [MIT license](vendor/ai-toolkit/LICENSE). [StreamDiffusion](vendor/StreamDiffusion/UPSTREAM.md) uses [Apache-2.0](vendor/StreamDiffusion/LICENSE). The repository includes their [training](vendor/ai-toolkit/sources.json) and [realtime](vendor/StreamDiffusion/sources.json) source manifests. Model weights are separate downloads.

ComfyUI, Ollama and ACE-Step run separately. The desktop ZIP excludes their installations and large model packs. The manifests for [Z-Image Turbo](runtime/workflows/z-image.files.json), [Wan](runtime/workflows/wan.files.json) and [compact Wan](runtime/workflows/wan-compact.files.json) record Apache-2.0 and identify the exact files. The [manual checkpoint catalog](runtime/models.mjs) lists separate Open RAIL terms for SDXL and Stable Diffusion 1.5. Review the applicable model and provider terms before use.

## Development tools

Vite (MIT) builds the site. Playwright (Apache-2.0) drives browser tests. The tests use [Mediabunny](tests/tool-notices.txt) (MPL-2.0) to inspect media exports independently.
