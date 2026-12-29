# OpenKrea media sources

This inventory covers the browser app, static screen guide and media in the source tree. The OpenKrea drawings, interface, layouts, text and captures are distributed under [Apache-2.0](../LICENSE) to the extent of the project's rights. Embedded photos, fonts and icons keep the terms below. Model licenses describe the tools used to make an output. They do not establish ownership of generated pixels or voices.

Run `node tests/media-sources.mjs` from the project root to check file coverage, sample source URLs, screen guide pairs and checksums for both the [gallery photos](photos.sha256) and local outputs. This offline check also runs at the start of `npm test`.

## Gallery and example photos

All sixteen local JPEGs use the [Unsplash License](https://unsplash.com/license). The original source record in [third-party notices](../public/third-party-notices.txt) identifies each photo by its Unsplash CDN address. Names below are [local gallery labels](../src/tools/gallery.js). The app reuses these files in example cards, reference boards and motion previews. The Times Square photo is also a [CSS background](../src/shell.css).

| Sample | Local JPEG | Source |
|---|---|---|
| Alpine valley | [1464822759023-fed622ff2c3b.jpg](../public/photos/1464822759023-fed622ff2c3b.jpg) | [Unsplash](https://images.unsplash.com/photo-1464822759023-fed622ff2c3b) |
| Mountain lake | [1470770841072-f978cf4d019e.jpg](../public/photos/1470770841072-f978cf4d019e.jpg) | [Unsplash](https://images.unsplash.com/photo-1470770841072-f978cf4d019e) |
| Shopping in winter | [1483985988355-763728e1935b.jpg](../public/photos/1483985988355-763728e1935b.jpg) | [Unsplash](https://images.unsplash.com/photo-1483985988355-763728e1935b) |
| Times Square | [1496442226666-8d4d0e62e6e9.jpg](../public/photos/1496442226666-8d4d0e62e6e9.jpg) | [Unsplash](https://images.unsplash.com/photo-1496442226666-8d4d0e62e6e9) |
| Canyon road | [1500530855697-b586d89ba3ee.jpg](../public/photos/1500530855697-b586d89ba3ee.jpg) | [Unsplash](https://images.unsplash.com/photo-1500530855697-b586d89ba3ee) |
| Portrait in magenta | [1502823403499-6ccfcf4fb453.jpg](../public/photos/1502823403499-6ccfcf4fb453.jpg) | [Unsplash](https://images.unsplash.com/photo-1502823403499-6ccfcf4fb453) |
| Dusk reflections | [1511300636408-a63a89df3482.jpg](../public/photos/1511300636408-a63a89df3482.jpg) | [Unsplash](https://images.unsplash.com/photo-1511300636408-a63a89df3482) |
| Starry mountains | [1519681393784-d120267933ba.jpg](../public/photos/1519681393784-d120267933ba.jpg) | [Unsplash](https://images.unsplash.com/photo-1519681393784-d120267933ba) |
| Blank paper | [1520004434532-668416a08753.jpg](../public/photos/1520004434532-668416a08753.jpg) | [Unsplash](https://images.unsplash.com/photo-1520004434532-668416a08753) |
| Neon workspace | [1526925539332-aa3b66e35444.jpg](../public/photos/1526925539332-aa3b66e35444.jpg) | [Unsplash](https://images.unsplash.com/photo-1526925539332-aa3b66e35444) |
| Street fashion | [1529139574466-a303027c1d8b.jpg](../public/photos/1529139574466-a303027c1d8b.jpg) | [Unsplash](https://images.unsplash.com/photo-1529139574466-a303027c1d8b) |
| Conference hall | [1531058020387-3be344556be6.jpg](../public/photos/1531058020387-3be344556be6.jpg) | [Unsplash](https://images.unsplash.com/photo-1531058020387-3be344556be6) |
| Blue portrait | [1534528741775-53994a69daeb.jpg](../public/photos/1534528741775-53994a69daeb.jpg) | [Unsplash](https://images.unsplash.com/photo-1534528741775-53994a69daeb) |
| City fashion | [1539109136881-3be0616acf4b.jpg](../public/photos/1539109136881-3be0616acf4b.jpg) | [Unsplash](https://images.unsplash.com/photo-1539109136881-3be0616acf4b) |
| Red sneaker | [1542291026-7eec264c27ff.jpg](../public/photos/1542291026-7eec264c27ff.jpg) | [Unsplash](https://images.unsplash.com/photo-1542291026-7eec264c27ff) |
| Machu Picchu | [1587595431973-160d0d94add1.jpg](../public/photos/1587595431973-160d0d94add1.jpg) | [Unsplash](https://images.unsplash.com/photo-1587595431973-160d0d94add1) |

Photographer names and individual model, property and trademark releases are absent from the source record. The red sneaker sample shows Nike branding. It appears in the reference gallery, editor examples and older captures. Do not assume endorsement or use these samples as training data. For training and identity-sensitive work, supply media you have permission to use. See the [Unsplash terms](https://unsplash.com/terms).

The [Home](../src/tools/home.js) ad previews and [Brand kit](../src/tools/brand.js) starter use the locally generated teapot below. The logo starts empty unless the user has saved a kit.

## Drawings, icons and type

- [OpenKrea drawing code](../src/art.js) defines the editable Poppies, Dunes and Orbit examples with shapes and paths. Original, Riso, Cyanotype and Mono use the local canvas renderer. The editor uses [Konva](https://github.com/konvajs/konva) under MIT.
- The [square mark](brand/mark.svg), [raster icon](brand/mark.png) and outlined wordmarks for [dark](brand/logo-on-dark.svg) and [light](brand/logo-on-light.svg) backgrounds are OpenKrea brand assets. The browser tab, studio and documentation use these files.
- [Inter](https://github.com/rsms/inter) is bundled through Fontsource under SIL OFL 1.1. [Lucide](https://github.com/lucide-icons/lucide) supplies interface symbols under ISC, including [Feather](https://github.com/feathericons/feather) derivatives under MIT. [Notices](../public/third-party-notices.txt) include the license texts.

The [example previews](../examples/previews/) show the editable Signal Point drawing, the opening frame of Eclipse and two workflows that reuse gallery photographs. The [project files](../examples/README.md) accompany the four WebP previews. The [SuperSplat icons](../vendor/supersplat/src/ui/svg/) come from the [PlayCanvas editor](../vendor/supersplat/UPSTREAM.md) under its [MIT license](../vendor/supersplat/LICENSE).

### Layers editor icons

ViliusL's [miniPaint 5.0.1](../vendor/minipaint/UPSTREAM.md) supplies these toolbar and layer controls under the [MIT license](../public/minipaint/LICENSE.txt). The [editor notices](../public/minipaint/NOTICES.txt) cover its additional dependencies.

- [adjustment.svg](../public/minipaint/images/icons/adjustment.svg) · [align-bottom.svg](../public/minipaint/images/icons/align-bottom.svg) · [align-center.svg](../public/minipaint/images/icons/align-center.svg) · [align-left.svg](../public/minipaint/images/icons/align-left.svg)
- [align-middle.svg](../public/minipaint/images/icons/align-middle.svg) · [align-right.svg](../public/minipaint/images/icons/align-right.svg) · [align-top.svg](../public/minipaint/images/icons/align-top.svg) · [animation.svg](../public/minipaint/images/icons/animation.svg)
- [arrow-down.svg](../public/minipaint/images/icons/arrow-down.svg) · [blur.svg](../public/minipaint/images/icons/blur.svg) · [bold.svg](../public/minipaint/images/icons/bold.svg) · [brush.svg](../public/minipaint/images/icons/brush.svg)
- [bulge_pinch.svg](../public/minipaint/images/icons/bulge_pinch.svg) · [chevron.svg](../public/minipaint/images/icons/chevron.svg) · [clone.svg](../public/minipaint/images/icons/clone.svg) · [crop.svg](../public/minipaint/images/icons/crop.svg)
- [delete.svg](../public/minipaint/images/icons/delete.svg) · [desaturate.svg](../public/minipaint/images/icons/desaturate.svg) · [distribute-horizontal.svg](../public/minipaint/images/icons/distribute-horizontal.svg) · [distribute-vertical.svg](../public/minipaint/images/icons/distribute-vertical.svg)
- [dodge_burn.svg](../public/minipaint/images/icons/dodge_burn.svg) · [erase.svg](../public/minipaint/images/icons/erase.svg) · [external.png](../public/minipaint/images/icons/external.png) · [fill.svg](../public/minipaint/images/icons/fill.svg)
- [folder-new.svg](../public/minipaint/images/icons/folder-new.svg) · [folder.svg](../public/minipaint/images/icons/folder.svg) · [gradient.png](../public/minipaint/images/icons/gradient.png) · [grid.png](../public/minipaint/images/icons/grid.png)
- [heal.svg](../public/minipaint/images/icons/heal.svg) · [italic.svg](../public/minipaint/images/icons/italic.svg) · [lasso.svg](../public/minipaint/images/icons/lasso.svg) · [layer-clip.svg](../public/minipaint/images/icons/layer-clip.svg)
- [layer-down.svg](../public/minipaint/images/icons/layer-down.svg) · [layer-duplicate.svg](../public/minipaint/images/icons/layer-duplicate.svg) · [layer-gradient.svg](../public/minipaint/images/icons/layer-gradient.svg) · [layer-mask.svg](../public/minipaint/images/icons/layer-mask.svg)
- [layer-new.svg](../public/minipaint/images/icons/layer-new.svg) · [layer-raster.svg](../public/minipaint/images/icons/layer-raster.svg) · [layer-up.svg](../public/minipaint/images/icons/layer-up.svg) · [link.svg](../public/minipaint/images/icons/link.svg)
- [lock.svg](../public/minipaint/images/icons/lock.svg) · [magic_erase.svg](../public/minipaint/images/icons/magic_erase.svg) · [magic_wand.svg](../public/minipaint/images/icons/magic_wand.svg) · [media.svg](../public/minipaint/images/icons/media.svg)
- [menu.svg](../public/minipaint/images/icons/menu.svg) · [panels.svg](../public/minipaint/images/icons/panels.svg) · [pencil.svg](../public/minipaint/images/icons/pencil.svg) · [pick_color.svg](../public/minipaint/images/icons/pick_color.svg)
- [refresh.svg](../public/minipaint/images/icons/refresh.svg) · [remove.svg](../public/minipaint/images/icons/remove.svg) · [select.svg](../public/minipaint/images/icons/select.svg) · [selection.svg](../public/minipaint/images/icons/selection.svg)
- [shape.svg](../public/minipaint/images/icons/shape.svg) · [sharpen.svg](../public/minipaint/images/icons/sharpen.svg) · [smudge.svg](../public/minipaint/images/icons/smudge.svg) · [strikethrough.svg](../public/minipaint/images/icons/strikethrough.svg)
- [text.svg](../public/minipaint/images/icons/text.svg) · [tools.svg](../public/minipaint/images/icons/tools.svg) · [transform.svg](../public/minipaint/images/icons/transform.svg) · [trash.svg](../public/minipaint/images/icons/trash.svg)
- [underline.svg](../public/minipaint/images/icons/underline.svg) · [undo.svg](../public/minipaint/images/icons/undo.svg) · [view-off.svg](../public/minipaint/images/icons/view-off.svg) · [view.svg](../public/minipaint/images/icons/view.svg)

## Sample outputs

The project supplies these samples under [Apache-2.0](../LICENSE) where it holds rights. Each receipt includes the prompt or input and the SHA-256 hash of the output.

| File | How it was made | Details |
|---|---|---|
| [Teapot, 768 × 768](runs/image/output.png) | Text-only [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo), Apache-2.0, seed 735104. The model rendered a white pot despite the request for cobalt. | [Receipt](runs/image/receipt.json) · [History](runs/image/screen.png) |
| [Potion bottle, 16 × 16](runs/sprite/output.png) | [AnticPan mini-pixel-art](https://huggingface.co/AnticPan/mini-pixel-art/tree/bd954d7888f863e37a6af8846bb523bf6aec214f), MIT, seed 42. | [Receipt](runs/sprite/receipt.json) · [Image](runs/sprite/screen.png) |
| [Apple, 1024 × 1024](runs/workflow/output.png) | Same MIT mini-pixel-art model, seed 7. The workflow increased saturation to 135% and enlarged a 16 × 16 sprite. [Apps](../src/tools/apps.js) uses this as an example. | [Receipt](runs/workflow/receipt.json) · [Workflow](runs/workflow/screen.png) |
| [Poppies cutout](runs/subject/output.png) | [U²-NetP](https://github.com/xuebinqin/U-2-Net) under Apache-2.0 with [rembg](https://github.com/danielgatis/rembg) preprocessing under MIT made an alpha mask for the built-in drawing. | [Receipt](runs/subject/receipt.json) · [Capture script](../tests/local-subject.mjs) |
| [Teapot narration, 6.335 s](runs/speech/output.wav) | Original two-sentence script in the Heart voice, [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) using the [ONNX Community conversion](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/tree/1939ad2a8e416c0acfeecc08a694d14ef25f2231), Apache-2.0. | [Receipt and text](runs/speech/receipt.json) · [Playback](runs/speech/screen.png) |

The WAV is the only recorded sound in the repository. The app includes no pre-recorded music, camera footage or sample video. Motion previews pan and zoom source images in the browser. Recording, microphone and export tests use synthetic frames and tones made by the [test code](../tests). User imports and newly generated work stay outside this inventory.

## Promotional artwork

The banners and previews use OpenKrea screenshots, local artwork, the wordmark and Inter. The [brand kit](brand/README.md) describes the source files and [layout script](brand/build.mjs).

| File | Source |
|---|---|
| README banners for [light](brand/studio-light.webp) and [dark](brand/studio-dark.webp) themes | OpenKrea wordmarks and details from [Home](screens/home.jpg), [Realtime](screens/realtime.jpg) and the [Video Editor](screens/preview/video-editor-open-1440.jpg) |
| [Still life banner](brand/hero-banner.webp) | Teapot PNG and run settings |
| [Print study](brand/canvas-showcase.webp) | Poppies and the four canvas render modes |
| [Social preview](brand/social-preview.png) | Teapot and apple PNGs |

## Interface captures

These images show OpenKrea with the drawings, photos and model outputs credited above. Your screen may differ depending on your project, installed models and version.

### Setup and brand import

| View | Source and files |
|---|---|
| Local setup | OpenKrea launcher at [desktop](runs/setup/setup-1440.png) and [phone](runs/setup/setup-390.png) widths |
| Video readiness | Local model inspection, [desktop](runs/local-video/inspect-1440.png) and [phone](runs/local-video/inspect-390.png) widths |
| Website import | [Import screen](runs/brand/website.png) reading [OpenKrea's own site](https://imagine-art.github.io/OpenKrea/) and raster mark, documented by the [receipt](runs/brand/receipt.json) |

### Static screen guide

Browse the desktop and phone previews below. In a local copy of this repository, open [the interactive guide](screens/guide.html) in your browser. Search by route and use the arrow keys to switch views. **Copy route** gives you the part of the address beginning with `#`. Paste it after the studio URL to open that view.

The [gallery builder](build-screen-guide.mjs) and [screen capture script](check-screens.mjs) use the table below. After editing the route table, run `node docs/build-screen-guide.mjs` from the project root to refresh the [manifest](screens/guide-data.js). To include the guide under `screen-guide/` on a static site, run `node docs/build-screen-guide.mjs --site` after `npm run build`.

| Route | 1440 px | 390 px |
|---|---|---|
| `#` | [Desktop](screens/preview/landing-1440.jpg) | [Phone](screens/preview/landing-390.jpg) |
| `#home` | [Desktop](screens/preview/home-1440.jpg) | [Phone](screens/preview/home-390.jpg) |
| `#image` | [Desktop](screens/preview/image-1440.jpg) | [Phone](screens/preview/image-390.jpg) |
| `#image?setup=auto` | [Desktop](screens/preview/image-setup-auto-1440.jpg) | [Phone](screens/preview/image-setup-auto-390.jpg) |
| `#image?setup=manual` | [Desktop](screens/preview/image-setup-manual-1440.jpg) | [Phone](screens/preview/image-setup-manual-390.jpg) |
| `#video` | [Desktop](screens/preview/video-1440.jpg) | [Phone](screens/preview/video-390.jpg) |
| `#enhancer` | [Desktop](screens/preview/enhancer-1440.jpg) | [Phone](screens/preview/enhancer-390.jpg) |
| `#ads` | [Desktop](screens/preview/ads-1440.jpg) | [Phone](screens/preview/ads-390.jpg) |
| `#edit` | [Desktop](screens/preview/edit-1440.jpg) | [Phone](screens/preview/edit-390.jpg) |
| `#motion` | [Desktop](screens/preview/motion-1440.jpg) | [Phone](screens/preview/motion-390.jpg) |
| `#motion-studio` | [Desktop](screens/preview/motion-studio-1440.jpg) | [Phone](screens/preview/motion-studio-390.jpg) |
| `#realtime` | [Desktop](screens/preview/realtime-1440.jpg) | [Phone](screens/preview/realtime-390.jpg) |
| `#nodes` | [Desktop](screens/preview/nodes-1440.jpg) | [Phone](screens/preview/nodes-390.jpg) |
| `#nodes?tab=apps` | [Desktop](screens/preview/nodes-tab-apps-1440.jpg) | [Phone](screens/preview/nodes-tab-apps-390.jpg) |
| `#nodes?tab=examples` | [Desktop](screens/preview/nodes-tab-examples-1440.jpg) | [Phone](screens/preview/nodes-tab-examples-390.jpg) |
| `#nodes?tab=templates` | [Desktop](screens/preview/nodes-tab-templates-1440.jpg) | [Phone](screens/preview/nodes-tab-templates-390.jpg) |
| `#nodes?tab=filters` | [Desktop](screens/preview/nodes-tab-filters-1440.jpg) | [Phone](screens/preview/nodes-tab-filters-390.jpg) |
| `#files` | [Desktop](screens/preview/files-1440.jpg) | [Phone](screens/preview/files-390.jpg) |
| `#retouch` | [Desktop](screens/preview/retouch-1440.jpg) | [Phone](screens/preview/retouch-390.jpg) |
| `#moodboards` | [Desktop](screens/preview/moodboards-1440.jpg) | [Phone](screens/preview/moodboards-390.jpg) |
| `#ad-studio` | [Desktop](screens/preview/ad-studio-1440.jpg) | [Phone](screens/preview/ad-studio-390.jpg) |
| `#apps` | [Desktop](screens/preview/apps-1440.jpg) | [Phone](screens/preview/apps-390.jpg) |
| `#graph` | [Desktop](screens/preview/graph-1440.jpg) | [Phone](screens/preview/graph-390.jpg) |
| `#3d` | [Desktop](screens/preview/3d-1440.jpg) | [Phone](screens/preview/3d-390.jpg) |
| `#vectorize` | [Desktop](screens/preview/vectorize-1440.jpg) | [Phone](screens/preview/vectorize-390.jpg) |
| `#audio` | [Desktop](screens/preview/audio-1440.jpg) | [Phone](screens/preview/audio-390.jpg) |
| `#video-editor` | [Desktop](screens/preview/video-editor-1440.jpg) | [Phone](screens/preview/video-editor-390.jpg) |
| `#video-enhancer` | [Desktop](screens/preview/video-enhancer-1440.jpg) | [Phone](screens/preview/video-enhancer-390.jpg) |
| `#lipsync` | [Desktop](screens/preview/lipsync-1440.jpg) | [Phone](screens/preview/lipsync-390.jpg) |
| `#recast` | [Desktop](screens/preview/recast-1440.jpg) | [Phone](screens/preview/recast-390.jpg) |
| `#film` | [Desktop](screens/preview/film-1440.jpg) | [Phone](screens/preview/film-390.jpg) |
| `#animate` | [Desktop](screens/preview/animate-1440.jpg) | [Phone](screens/preview/animate-390.jpg) |
| `#speech` | [Desktop](screens/preview/speech-1440.jpg) | [Phone](screens/preview/speech-390.jpg) |
| `#mesh` | [Desktop](screens/preview/mesh-1440.jpg) | [Phone](screens/preview/mesh-390.jpg) |
| `#remove` | [Desktop](screens/preview/remove-1440.jpg) | [Phone](screens/preview/remove-390.jpg) |
| `#train` | [Desktop](screens/preview/train-1440.jpg) | [Phone](screens/preview/train-390.jpg) |
| `#style` | [Desktop](screens/preview/style-1440.jpg) | [Phone](screens/preview/style-390.jpg) |
| `#agent` | [Desktop](screens/preview/agent-1440.jpg) | [Phone](screens/preview/agent-390.jpg) |

### More screen examples

These previews show an open project in each video editor.

| View | 1440 px | 390 px |
|---|---|---|
| sequence | [Desktop](screens/preview/sequence-1440.jpg) | [Phone](screens/preview/sequence-390.jpg) |
| video-editor-open | [Desktop](screens/preview/video-editor-open-1440.jpg) | [Phone](screens/preview/video-editor-open-390.jpg) |
| video-enhancer-open | [Desktop](screens/preview/video-enhancer-open-1440.jpg) | [Phone](screens/preview/video-enhancer-open-390.jpg) |

Other views of individual tools are available here.

- [3d](screens/3d.jpg) · [ad-studio](screens/ad-studio.jpg) · [ads](screens/ads.jpg) · [agent](screens/agent.jpg)
- [animate](screens/animate.jpg) · [apps](screens/apps.jpg) · [audio](screens/audio.jpg) · [edit](screens/edit.jpg)
- [enhancer](screens/enhancer.jpg) · [files](screens/files.jpg) · [film](screens/film.jpg) · [graph](screens/graph.jpg)
- [home](screens/home.jpg) · [image-references](screens/image-references.jpg) · [image](screens/image.jpg) · [lipsync](screens/lipsync.jpg)
- [mesh](screens/mesh.jpg) · [model-picker](screens/model-picker.png) · [moodboards](screens/moodboards.jpg) · [motion](screens/motion.jpg)
- [nodes](screens/nodes.jpg) · [realtime](screens/realtime.jpg) · [recast](screens/recast.jpg) · [remove](screens/remove.jpg)
- [retouch](screens/retouch.jpg) · [speech](screens/speech.jpg) · [style](screens/style.jpg) · [train](screens/train.jpg)
- [vectorize](screens/vectorize.jpg) · [video-editor](screens/video-editor.jpg) · [video-enhancer](screens/video-enhancer.jpg) · [video](screens/video.jpg)
