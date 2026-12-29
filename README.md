<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/logo-on-dark.svg">
    <img src="docs/brand/logo-on-light.svg" alt="OpenKrea" width="290">
  </picture>
</p>

<h1 align="center">OpenKrea</h1>

<p align="center">
  <strong>Draw in the browser, preview live print effects and turn your sketch into an image with your own GPU.</strong>
</p>

<div align="center">

[Apache-2.0](LICENSE) · [ComfyUI on your GPU](#use-your-own-gpu) · [Join the Discord community](https://discord.gg/ETFn9MzWvG)

[**Open the studio**](https://imagine-art.github.io/OpenKrea/) · [**Get the local app**](https://github.com/imagine-art/OpenKrea/releases/latest) · [Browse desktop and mobile screens](https://imagine-art.github.io/OpenKrea/screen-guide/)

[Start drawing](#start-drawing) · [Pick a local model](#use-your-own-gpu) · [Use an API key](#generate-from-text-with-your-own-api-key) · [GitHub Pages](#github-pages) · [Roadmap](#roadmap)

</div>

**OpenKrea is a working, browser-first alternative to Krea’s drawing studio.** The editor runs without an account or API key. It saves your editable canvas in the browser and lets you export a project file or PNG. Browser previews use deterministic filters. Neural 2× enhancement runs in the browser. Local diffusion and chat use the [local runner](runtime/README.md).

## Choose where to start

| Where | What you need |
|---|---|
| [Browser studio](https://imagine-art.github.io/OpenKrea/) | Open the page to draw, edit, save, export and build workflows. Mini Pixel Art, subject detection and speech can fetch files on first use. Local diffusion needs a separate connection. |
| [Packaged launcher](https://github.com/imagine-art/OpenKrea/releases/latest) | Choose the archive for your operating system and unzip it. **Start OpenKrea** opens a browser with the local runner connected. ComfyUI and large models are separate installations. The launcher scripts are unsigned. |
| [Source checkout](#start-drawing) | The development server runs the browser app. Follow the Advanced steps below to run a paired launcher from your own build. |

The [29 December desktop ZIPs](https://github.com/imagine-art/OpenKrea/releases/tag/studio-2026.12.29.2) include **Start OpenKrea** for local models and **Start with provider** for a private session with your own API key. Both launchers opened from a clean Apple Silicon Mac download. The Linux archive passed its startup check in CI. The Windows and Intel Mac archives still need native startup tests.

That release calls **Workflows** the **Node Editor**, **Starters** the **Templates** tab and **Photo boards** the **Moodboards** tool. The links in this guide use the same addresses in both versions.

The website, development server and launcher use separate browser storage. Reopen the same browser profile and local address for your files. Export projects before moving between them.

## Verified on a Mac with 24 GB of unified memory

These results came from the production web build and the local launcher run from source on an Apple Silicon Mac. They do not establish performance on other hardware or validate every packaged archive. Times cover a single run from pressing the action button to seeing the result. They exclude setup, playback and saving.

| Tool | Saved result | Elapsed |
|---|---|---:|
| [Image → Z-Image Turbo](#use-your-own-gpu) | [Native 768 × 768 PNG](docs/runs/image/output.png) generated on this Mac and [saved in Files](docs/runs/image/screen.png) | 58.97 s |
| [Image → Mini Pixel Art](#make-a-pixel-icon) | [16 × 16 icon](docs/runs/sprite/output.png) generated in the browser | 3.88 s |
| [Workflows → Starters → Pocket icons](docs/creative-tools.md#pocket-icons) | [Saved workflow](docs/runs/workflow/screen.png) reopened, generated a 16 × 16 icon, increased saturation and [exported a 1024 × 1024 canvas](docs/runs/workflow/output.png) | 3.89 s |
| [Cut out a subject → Find subject](docs/creative-tools.md#cut-out-a-subject) | [Transparent PNG](docs/runs/subject/output.png) with a U²-NetP subject mask | 1.36 s |
| [Text to speech](https://imagine-art.github.io/OpenKrea/#speech) | [Kokoro WAV](docs/runs/speech/output.wav) generated and played through to the end | 11.42 s |

The [full-size image check](tests/local-image.mjs) compared the PNG in Files after a reload with the original model response. Every byte matched. The [prompt](docs/runs/image/receipt.json) asked for a cobalt teapot. The model produced a white one.

The [local video setup](docs/runs/local-video/inspect-1440.png) reached the download offer. A Wan render, SmolLM2 writing, local reference redraw, private Colab execution and live paid jobs still need verification. The browser tests use simulated responses for those services. Video sequences and Motion Studio can render camera moves and keyframes in the browser without a video model.

## Inside the studio

[![OpenKrea Home with creative tools and model discovery](docs/screens/preview/home-1440.jpg)](docs/local-screen-check.md)

**Search the screens.** Open [the offline guide](docs/screens/guide.html) from your checkout to compare desktop and phone views. On the packaged site, open `screen-guide/` to jump straight into a screen.

| [Realtime canvas](docs/creative-tools.md#realtime-inputs-and-output) | [Video sequences](docs/creative-tools.md#video-sequences) |
| --- | --- |
| ![Painted flowers next to a live print preview](docs/screens/preview/realtime-1440.jpg) | ![Video composition, camera tools and reusable sequence example](docs/screens/preview/video-1440.jpg) |
| [Creative agent](docs/creative-tools.md#choosing-a-model-or-creative-brief) | [Brand kit](docs/creative-tools.md#website-and-html-brand-import) |
| ![Local creative briefs with a template gallery](docs/screens/preview/agent-1440.jpg) | ![Teapot campaign in square, vertical and landscape formats](docs/screens/preview/ad-studio-1440.jpg) |

[![OpenKrea Workflows showing the current drawing, a cyanotype filter and its output](docs/screens/preview/nodes-1440.jpg)](docs/creative-tools.md#node-editor)

Choose **Workflows → Edit this graph** to open the connected cards in the banner. **Demos** opens a graph with its source photograph. **Quick filters** keeps a simpler chain of print effects. Both work without a runner. [Explore the eleven templates](https://imagine-art.github.io/OpenKrea/#nodes?tab=templates).

With a graph open, **Save graph** keeps an editable copy in this browser. Reopen it from **My graphs** and select **Run graph**. Each card shows its progress. [Stop, resume or retry a failed step](docs/creative-tools.md#track-and-resume-a-workflow) to reuse unchanged results.

Use **Select** to group cards or attach a private project note. **App form** lets you name inputs and outputs, choose default settings and reorder fields. **Save as app** creates a locked local version with its own run history. [Design and share a form](docs/creative-tools.md#design-an-app-form).

[![Motion Studio with a live canvas, four editable tracks and a keyframe timeline](docs/screens/preview/motion-studio-1440.jpg)](docs/creative-tools.md#motion-studio)

[Open Motion Studio](https://imagine-art.github.io/OpenKrea/#motion-studio) and choose **Orbit** or **High country**. Drag a layer at a new time, press **Play**, then choose **Export**. [Tween.js](https://github.com/tweenjs/tween.js) animates the layers and the [export module](src/tools/media-export.js) writes MP4 or WebM using browser WebCodecs. Record narration or import sound, then trim the recording on a [WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) timeline. Audio is optional. Download keyframes as PNGs or reopen the editable JSON. [See the controls and limits](docs/creative-tools.md#motion-studio).

Use **Templates** to save reusable animation settings, exchange a library or [prepare an editable assistant handoff](docs/creative-tools.md#motion-templates-and-assistant-handoff). Template files include visible text and exclude pictures and recordings.

Open [Text to speech](https://imagine-art.github.io/OpenKrea/#speech), enter an English script, choose a voice and press **↑ Generate speech**. The free Kokoro model runs in the browser. The first run can load up to 124 MB. [Listen to a verified local sample](docs/runs/speech/output.wav). Download a WAV, save to Files, [trim, apply effects and mix two tracks](docs/creative-tools.md#trim-apply-effects-and-mix) or send the narration to Motion Studio.

In the local app, [Video → Local video](docs/creative-tools.md#local-video) checks whether this computer can run Wan 2.1 VACE. The test Mac offered a 4.5 GB compact download. The standard version is 11.3 GB. A full model render is still unverified. The paid Wan draft opens separately.

Open [Animate a photo](docs/creative-tools.md#start-from-a-picture) to compare a camera move with a still, edit the shot in the browser or prepare a local or paid video draft.

Try **Video → Try example** to edit three shots without an account or model download. Change the camera and caption, then choose **Render video**. **Save video** adds the clip to Files. **Edit clip** opens the timeline for trimming and color adjustments.

[Browse 38 screen states on desktop and mobile](docs/local-screen-check.md)

## Organize files

Open **Files** to [import pictures or a folder](docs/creative-tools.md#files), move selected items, add tags, preview, share or restore items from Trash. Cmd/Ctrl + K finds a file by name. Work stays in this browser. Export your files before clearing site data or switching devices.

## Start drawing

[Start in Realtime](https://imagine-art.github.io/OpenKrea/#realtime) for free drawing and live effects. Choose **Examples → Poppies** or **Project → Start blank canvas**. Try the controls below on the left canvas and watch the right preview.

<details>
<summary>Advanced · Run a development copy from source</summary>

Use Node.js 22.23 or newer for the app and runner. If you already have the source, start at `npm ci`.

```sh
git clone https://github.com/imagine-art/OpenKrea.git
cd OpenKrea
npm ci
npm run dev
```

Open the local URL printed by Vite. Choose **Realtime canvas** from Home.

For the paired experience from source, stop Vite and run these commands from the repository root. Keep the new terminal window open while using the app.

```sh
npm run build
npm ci --prefix runtime --ignore-scripts
npm run launch --prefix runtime
```

See [launcher options](runtime/README.md#how-the-launcher-works) for service discovery and model directories.

</details>

| Action | Control |
|---|---|
| Paint or erase | **B** or **X**, then adjust the brush size and foreground color |
| Add shapes | **C** for circle, **R** for rectangle, **T** for triangle |
| Move, resize, recolor or delete | **V** to select, then drag, use the handles, change color or press Delete |
| Import a photo | **I**, paste or drop a PNG, JPEG or WebP |
| Explore looks | Choose Riso, Cyanotype, Mono or Original. Adjust Mix or pause the live preview |
| Save a result | **Use on canvas** adds the preview as a movable layer. **Project** saves or opens editable JSON |
| Live input | Choose **Draw**, **Camera** or **Share screen**. **Add frame** places the unfiltered still on your drawing and stops capture |
| Output | Choose 1:1, 3:2 or 2:3. **Preview only** hides the drawing. **Save to Files** and **Enhance** use the visible result |
| Export | Choose original canvas or preview, then 1024, 2048 or 4096 pixels on the long edge. The original canvas stays square |

The browser keeps one current canvas per origin. Save a project file before clearing browser storage or changing computers. Add a generated preview to the canvas or download it before leaving. PNG export renders vector layers at the chosen size and resizes raster images conventionally.

## Explore references and change part of an image

1. From **Home**, search the gallery by title or select **Match colors** to rank examples and Files by color layout. **Photo boards** has six original starter boards. Collect up to 250 pictures, sample a palette, rearrange images, export a PNG or send the sheet to Image. **Make video** uses the first 16 in order.
2. In **Image**, choose **Image prompt** or drop a reference. Add a second image to adjust the blend. Click the mix thumbnail to download the crop, or choose **Edit mix** for browser adjustments. Styles append visible text to the prompt.
3. With ComfyUI connected, use the sliders button for a seed and one to four variations. Set the aspect ratio and redraw strength, then generate. Results appear in Image and Files.
4. From Files choose **Region**. Paint, draw a rectangle or tap **Wand** to select a connected color. Apply Heal, Blur, Pixelate, Tint or Monochrome. **AI redraw** sends a selection mask to local ComfyUI. The browser preserves unselected pixels. For several changes choose **Add selection to list** after each one and **Apply list** when ready. Pick an earlier revision to branch from it. Save your chosen revision before changing tools.

**Edit** lets you crop or extend edges, drag two lights, adjust perspective and sample a palette. **Save edits** keeps one editable project in the browser. **Save to Files** makes a flat picture. [Editor controls and limits](docs/creative-tools.md#edit-a-picture).

[Image tools and limits](docs/creative-tools.md#image-creation-and-retouching) · [Browser checks](tests/images.spec.js)

## Make a pixel icon

Open [Choose a model](https://imagine-art.github.io/OpenKrea/#image?setup=manual), select **Mini Pixel Art** and click **Use Mini Pixel Art**. Describe one object in a few English words and press Enter. The first run can download 36 MB. Your prompt stays in the browser. Find the native 16 × 16 PNG in **Files**.

[See the saved result](docs/runs/sprite/screen.png) or try [Workflows → Starters → Pocket icons](https://imagine-art.github.io/OpenKrea/#nodes?tab=templates). This three-step workflow makes a pixel image, adjusts its saturation and saves a 1024 × 1024 canvas. [See the completed workflow](docs/runs/workflow/screen.png).

## Use your own GPU

Start at the [model selection screen](https://imagine-art.github.io/OpenKrea/) or open **Choose model** in Image.

- **Use the best model for my computer** checks for [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo), an Apache-2.0 model. If your computer can run it, the local app finds the files or offers a 12.2 GB download. Browser filters are available for drawing without a model.
- **Choose a model** lets you [select an image model yourself](https://imagine-art.github.io/OpenKrea/#image?setup=manual). SDXL Base and Stable Diffusion 1.5 have OpenRAIL use restrictions. They require a manual choice. You must approve each paid request.

[![Choose automatic or manual setup on desktop](docs/screens/preview/image-setup-auto-1440.jpg)](https://imagine-art.github.io/OpenKrea/#image?setup=auto)

1. [Get the local app](https://github.com/imagine-art/OpenKrea/releases/latest) for your computer and unzip it. The app includes its runtime. The local image service uses [ComfyUI](https://github.com/Comfy-Org/ComfyUI), a separate program.
2. Open **Start OpenKrea.command** on Mac, **Start OpenKrea.cmd** on Windows or **Start OpenKrea.sh** on Linux. In the window it opens, **Model setup** should say **Local app connected**. The session stays in memory. Only a compatible installation of Z-Image Turbo is selected automatically.
3. If the image service is offline, follow the message in **Model setup**. **Start image service** appears when the launcher can open ComfyUI Desktop for you. Click it once. The app checks every two seconds for up to a minute. If setup takes longer, finish in ComfyUI Desktop and choose **Check again**.
4. If you see **Get ComfyUI Desktop**, [install the separate app](https://www.comfy.org/download) and open it. On computers without automatic startup, open ComfyUI yourself. Reopen the studio if it asks you to.
5. Choose **Download 12.2 GB** if prompted. Leave the app open during verification. Choose **Use Z-Image Turbo**, write an image prompt and press Enter. For a larger picture, open the sliders and choose **Full · 768 px** or **Full · 1024 px** under Detail. Draft uses 512 px on the long side. Find your result in **Files**.

Project storage is separate for each browser origin. Export work you want to move between the web studio and local app. The app package includes the small neural upscaler. ComfyUI and the large image and video model files are separate.

<details>
<summary>Advanced · Connect manually, inspect hardware or choose a custom checkpoint</summary>

**OpenKrea checks GPU memory, system RAM, installed models and free disk space.** The automatic choice recommends Z-Image Turbo on compatible computers. Launching the app never downloads a model.

1. Start [ComfyUI](https://github.com/Comfy-Org/ComfyUI) locally. The runner defaults to `http://127.0.0.1:8188`. Set `COMFYUI_DIR` to the folder containing `models/checkpoints` if the runner cannot find it.
2. In a second terminal at the repository root, install the download dependency once and start the runner.

   ```sh
   npm ci --prefix runtime
   npm run runner
   ```

3. Open **Model setup → Advanced → ComfyUI**, paste the runner’s temporary token and select **Connect**. Review the hardware report and recommendation.

   | Checkpoint | Dedicated GPU | Apple Silicon unified memory | Download | Free disk required | Render size |
   |---|---:|---:|---:|---:|---:|
   | Z-Image Turbo · automatic | 8 GB VRAM + 16 GB system RAM | 24 GB | 12.2 GB | 14 GB | 512² draft, 768² or 1024² full |
   | SDXL Base 1.0 · manual | 8 GB VRAM | 24 GB | 6.94 GB | 8 GB | 1024² |
   | Stable Diffusion 1.5 · manual | 4 GB VRAM | 16 GB | 4.27 GB | 6 GB | 512² |

   The two manual Stable Diffusion choices require at least 8 GB of system RAM with a dedicated GPU. These thresholds are estimates. Other workloads and drivers affect available memory. If disk space is unknown, configure the ComfyUI directory before downloading.
4. Choose an installed compatible model. For an optional restricted download, choose the model manually, review the license and proceed only if you accept the restrictions. The runner verifies the byte count and SHA-256 for each file from a pinned Hugging Face revision. Refresh after installation if the model is missing.
5. Select **Use these settings**, enter a prompt, set **Redraw** strength and **Seed**, then click **Generate**. **Auto redraw** optionally sends the latest canvas and prompt to local ComfyUI after a pause. It skips superseded edits while a render is running. Speed depends on your GPU.

In **Realtime**, ComfyUI also supports **Text only** and a **New seed** button. For live capture, **Generate** sends one frame to local ComfyUI. Enable **Auto redraw** to send a fresh frame after each completed job. Changing sources disables automatic requests. ComfyUI can retain the frames and generated outputs on disk. Select **Save to Files** to keep a live result in your browser.

Z-Image Turbo uses [separate model, text encoder and VAE files](runtime/workflows/z-image.files.json). The manual Stable Diffusion workflows use a single checkpoint. A custom checkpoint may need a different workflow. See the [runner guide](runtime/README.md) and [model selection rules](runtime/models.mjs).

</details>

## Generate from text with your own API key

Use **Start with provider** in a [desktop download](https://github.com/imagine-art/OpenKrea/releases/latest). For a source checkout, follow the [source setup](#start-drawing) through installing runtime dependencies, then run `node runtime/launch.mjs --with-provider` from the repository root. The provider controls were tested with simulated credentials and requests.

1. Close any running launcher. Open **Start with provider.command** on Mac, **Start with provider.cmd** on Windows or **Start with provider.sh** on Linux. If you started the private prompt from source, go straight to step 2.
2. Select **fal**, **Replicate** or **ImagineArt** with the arrow keys and press Enter. Paste your own API key in the masked launcher prompt, then press Enter. Keep this window open while you work. The browser does not need your API key.
3. In the tab that opens, click **Choose a model**. Check the preselected provider, then click **Use**. Choosing **Use the best model for my computer** keeps automatic setup free.
4. Write a prompt and review the request. Image and Realtime send your prompt only after confirmation. The canvas stays on your device. Your provider may charge you. Check your account history before retrying a timeout.

Close the launcher to end the session. The key entered at that prompt is used for this session only. If you see a request for a pairing token in Advanced, leave it blank when using the packaged launcher.

<details>
<summary>Advanced · Configure provider credentials and manual pairing</summary>

Set the appropriate environment variable in the terminal that runs `npm run runner`. Restart the runner after changing a key.

| Provider | Environment variable | Image model |
|---|---|---|
| fal | `FAL_KEY` | FLUX.1 Schnell |
| Replicate | `REPLICATE_API_TOKEN` | FLUX.1 Schnell |
| ImagineArt | `IMAGINEART_API_KEY` | ImagineArt 1.5 |

For manual pairing, choose the provider in **Model setup → Advanced**, paste only the local pairing token, click **Connect** and **Use these settings**, then enter a prompt.

Keep provider keys in the runner environment. Pair only with a trusted studio page. Stop the runner to revoke the session token.

</details>

To use a provider in a workflow, open **Workflows → Starters → Hosted print** or **Provider comparison**. Choose **Prompts** to edit each model and its text. **Run graph** asks you to review each new paid request separately. Files keeps the original image and prompt. You can adjust downstream filters and reuse the result while the graph stays open. [Learn how to mix hosted images with local ComfyUI and saved apps](docs/creative-tools.md#hosted-images-in-workflows).

## Use a private Colab notebook

In **Image → Colab**, download the [notebook](runtime/Studio-Colab.ipynb) and **Export image job**. The JSON contains the styled prompt, size, seed, redraw strength and your optional blended reference. Keep it private.

1. Open a private copy of the notebook in [Google Colab](https://colab.research.google.com/). Choose a GPU runtime and keep **Z-Image Turbo** selected (Apache-2.0, 12.17 GB). SDXL is optional and has use restrictions. Check the hardware and model terms before running step 2.
2. In step 3 enable `import_openkrea_job` and upload your exported JSON. Download the PNG. Run step 4, then disconnect and delete the runtime.
3. Return to **Image → Colab → Import result to Files**. Select the PNG. Choose **Variations**, **Edit**, **Region** or **Enhance** on its file card.

This is an interactive workflow with one output per run. The browser has no live connection to Colab. Files records the import source and image dimensions. It cannot identify the model or verify the external job. GPU access depends on Colab availability and [usage rules](https://research.google.com/colaboratory/faq.html). Other notebook tasks use their own inputs.

## GitHub Pages

The [Pages workflow](.github/workflows/pages.yml) tests the static client on pull requests. To publish your own copy, choose **Settings → Pages → GitHub Actions**, then manually run **Check browser studio and publish on request** under Actions. It uploads only `dist/`. The client includes the downloadable notebook and the small neural upscaler. The runner, diffusion checkpoints and provider keys stay on your machine.

For a fork, set `STUDIO_ORIGIN` in the runner environment to your trusted Pages origin, such as `https://your-name.github.io`, without a repository path. If your browser blocks loopback access from Pages, use the local Vite URL instead. The browser tools work independently of pairing.

To verify the production build locally, run

```sh
npx playwright install chromium
npm test
npm run preview
```

The browser suite covers editing, persistence, export, phone layout and simulated runner responses. It uses no paid API calls or model downloads.

## Replacing modules and checking screens

[Desktop and mobile captures](docs/local-screen-check.md) show the static build loaded under a project path. Compare them with the [screen map](docs/screen-map.md) and [GitHub source inventory](docs/reuse-sources.md).

The [tool registry](docs/tool-modules.md) defines how each of the 31 tools loads, accepts media and releases resources. Check the [screen comparisons](docs/browser-review.md) before replacing an editor.

The [runner guide for developers](docs/runner-modules.md) covers adapter versions, tests and rollback. The [public screen inventory](docs/public-screen-inventory.md) records measured layouts, visible controls and unverified destinations.

## Roadmap

[Browse the studio screenshots](docs/browser-review.md) and [module and service guide](docs/creative-tools.md). Use **More** or **Ctrl / Cmd + K** to find a tool.

- **Realtime** captures a webcam or shared screen. **Enhancer** offers tiled neural upscaling and optional prompt-guided ComfyUI details with color matching. **Files** supports named collections and ZIP handoff.
- **Home** has ten brief templates, a searchable local image gallery and 16 model choices. On phones, use the bottom bar for Home, Video, Image, Agent and More. Open the top-left menu for **Model setup**.
- **Workflows → Starters** includes eleven editable graphs. Combine browser effects with [local ComfyUI](docs/creative-tools.md#local-generation-in-workflows) or [paid text-to-image models](docs/creative-tools.md#hosted-images-in-workflows). **Save as app** makes a reusable version with editable prompts, provider choices and fresh image inputs.
- **3D relief**, **Vectorize** and **Audio** export meshes, SVG and edited WAV files on the device.
- **Creative agent** stores separate chats in this browser. Try the optional local English writer (367 MB on first use) or connect Ollama. Open the reply as an editable Image or Video draft. [Writer controls and limits](docs/creative-tools.md#writing-with-agent). **Video** turns an ordered moodboard into a sequence with camera keyframes, transitions and optional soundtracks. **Motion** animates a single title card. **Edit keyframes** transfers the photo and titles to Motion Studio. Separate fal forms provide generated video, speech, background removal, meshes and FLUX LoRA training and inference with a paired provider key and per-request approval.

- **Video Editor** and **Video Enhancer** trim, resize and grade clips in the browser. Save frames and rendered clips to Files. **Ad layouts → Import from website** builds an editable [brand kit](docs/creative-tools.md#website-and-html-brand-import) from a public CORS-enabled site or saved HTML. Review the text, colors and optional logo, then create one ad or export three sizes. **Video Lipsync** and **Video Recast** require a paired provider and explicit permission.

Open work includes shared team accounts, hosted workflow apps, native video training, arbitrary provider nodes, multi-view 3D reconstruction and model-specific controls. The browser tests use synthetic camera, microphone and screen inputs. Physical device capture and signed-in Krea screens remain unverified.

- [Screen map](docs/screen-map.md) and [reuse blueprint](docs/reuse-research.md)
- [Repository and product sources](docs/reuse-sources.md)
- [Artwork, samples, screen captures and licenses](docs/media-sources.md)
- [Wording review and coverage](docs/content-review.md)
- [Runtime options and hardware research](docs/runtime-options.md)

OpenKrea is part of [ImagineArt’s open-source ecosystem](https://oss.imagine.art). The project is independent of Krea AI. OpenKrea code is licensed under [Apache-2.0](LICENSE). [Third-party components](public/third-party-notices.txt), model weights and provider services have separate terms. [Brand kit](docs/brand/README.md)
