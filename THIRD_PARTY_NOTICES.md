# Third-party notices

OpenKrea's own code is licensed under [Apache-2.0](LICENSE). We thank the projects and creators whose work makes the studio possible. This index points to the original notices, license texts and source records.

## Browser studio

The [browser notices](public/third-party-notices.txt) and [license files](public/licenses/) ship with the site. The [package lock](package-lock.json) records exact versions.

| Use | Components and licenses |
| --- | --- |
| Type and icons | Inter via Fontsource (SIL OFL 1.1), Lucide (ISC) and icons derived from Feather (MIT) |
| Canvas and image editing | Konva and [Magic Wand](public/licenses/magic-wand.txt) (MIT), ImageTracer.js (Unlicense) |
| Workflows and lists | Drawflow, Viselect and SortableJS (MIT) |
| Local storage and archives | idb-keyval (Apache-2.0), fflate (MIT) |
| Motion and 3D | Tween.js, Three.js and the Comfy Org FBX exporter (MIT) |
| Audio and video | WaveSurfer.js (BSD-3-Clause), mp4-muxer and webm-muxer (MIT) |
| Website import | parse5 (MIT) and entities (BSD-2-Clause) |
| Image enhancement | TensorFlow.js (Apache-2.0) and the UpscalerJS default model (MIT) |

For gallery photographs, sample outputs and screenshots, see the [media sources](docs/media-sources.md). The gallery photographs use the [Unsplash License](https://unsplash.com/license).

## Browser models and adapted code

- **Inference.** [ONNX Runtime Web](public/licenses/onnxruntime.txt) (MIT) includes [additional third-party notices](public/licenses/onnxruntime-third-party.txt). The model loaders adapt [Massless](public/licenses/massless.txt) (MIT).
- **Speech.** The English speech worker adapts [OpenHiggsfield](https://github.com/imagine-art/OpenHiggsfield) code under Apache-2.0. It uses [Kokoro-82M](public/licenses/kokoro.txt) (Apache-2.0) and [CMUdict](public/licenses/cmudict.txt) (BSD-2-Clause).
- **Writing.** The local writer adapts [OpenHeyGen](https://github.com/imagine-art/OpenHeyGen) code under Apache-2.0. It uses [SmolLM2](public/licenses/smollm2.txt), [Transformers.js](public/licenses/transformers.txt) and [Tokenizers](public/licenses/tokenizers.txt) under Apache-2.0, plus [Jinja](public/licenses/jinja.txt) under MIT.
- **Pixel art.** The [sampling code](src/local/pixel/sample.js) adapts [Mini Pixel Art](public/licenses/mini-pixel-art.txt) (MIT) for a browser worker. Read the [upstream notice](public/licenses/mini-pixel-art-notice.txt) for the model's training data and terms.
- **Subject selection.** The [worker](src/local/subject-worker.js) uses [U²-NetP](public/licenses/u2net.txt) (Apache-2.0) with processing adapted from [rembg](public/licenses/rembg.txt) (MIT) through [OpenFal](https://github.com/imagine-art/OpenFal).

## Local runner and desktop downloads

The [runner dependencies](runtime/package.json) include Clack prompts, the fal client, Hugging Face Hub, http-proxy-3, [image-size](runtime/workflows/LICENSE-image-size.txt), open, pid-port, proper-lockfile and sirv. The [runner lockfile](runtime/package-lock.json) lists MIT for these direct dependencies and records the licenses of their dependencies.

The [portable packager](runtime/portable.py) includes Node.js with its own `NODE-LICENSE.txt`. The extracted folder also contains the browser notices at `site/third-party-notices.txt` and package notices under `runtime/node_modules/`.

The [Z-Image and Wan workflows](runtime/workflows/README.md) adapt Fuobe graphs under the [MIT license](runtime/workflows/LICENSE-Fuobe.txt). The [Colab notebook](runtime/Studio-Colab.ipynb) adapts OpenHiggsfield's interactive rendering code. Its [notice](runtime/NOTICE-colab.txt) and [Apache-2.0 license](runtime/LICENSE-colab.txt) accompany the notebook.

## Separate downloads and services

ComfyUI, Ollama and ACE-Step run separately. The desktop ZIP excludes their installations and large model packs. The manifests for [Z-Image Turbo](runtime/workflows/z-image.files.json), [Wan](runtime/workflows/wan.files.json) and [compact Wan](runtime/workflows/wan-compact.files.json) record Apache-2.0 and identify the exact files. The [manual checkpoint catalog](runtime/models.mjs) lists separate Open RAIL terms for SDXL and Stable Diffusion 1.5. Review the applicable model and provider terms before use.

## Development tools

Vite (MIT) builds the site. Playwright (Apache-2.0) drives browser tests. The tests use [Mediabunny](tests/tool-notices.txt) (MPL-2.0) to inspect media exports independently.
