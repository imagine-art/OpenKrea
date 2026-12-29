# Run an image model on your hardware

## Start without a terminal

[Download OpenKrea](https://github.com/imagine-art/OpenKrea/releases/latest), unzip the folder and open **Start OpenKrea**. Choose the file for your machine. Windows uses x64, Linux uses x64 with glibc, and Mac offers Apple silicon and Intel. The files include Node.js, the local server and the web app. The launch scripts are unsigned. If system policy blocks them, use the browser app or the source setup below.

Open [ComfyUI Desktop](https://github.com/Comfy-Org/desktop) or a manual ComfyUI install for local AI images. The studio looks for a running copy on this computer and checks the Desktop model directory. Keep the launcher window open. When you close the server the session ends. A downloaded studio and the public website have separate browser storage. Open the same local address to return to saved work.

### How the launcher works

[launch.mjs](launch.mjs) serves the built site on loopback with [sirv](https://github.com/lukeed/sirv), opens the browser with [open](https://github.com/sindresorhus/open) and routes supported local ComfyUI requests through [http-proxy-3](https://github.com/sagemathinc/http-proxy-3). It checks ports 8188 and 8000. On Mac and Linux it can use [pid-port](https://github.com/sindresorhus/pid-port) to find a manually launched copy owned by the current user. Explicit COMFYUI_URL and COMFYUI_DIR settings have priority. A temporary pairing secret is provided only to a same-origin script. Browser tools and online providers have their own requirements. No provider credentials, ComfyUI installation or large model weights ship in the ZIP.

For source checkouts, build the web app first. Then from the repository root run `npm ci --prefix runtime --ignore-scripts` and `npm run launch --prefix runtime`. Set `STUDIO_NO_OPEN=1` to print the address without opening a browser.

To reproduce the portable archives on macOS or Linux, put the trusted OpenKrea-source.zip and OpenKrea-pages.zip from the same release into a directory named `release`. From the repository root run `python3 runtime/portable.py release --cache /tmp/open-studio-node` with npm 10 and Python 3.10+. The packager verifies [Node.js distribution hashes](https://nodejs.org/dist/v22.24.0/SHASUMS256.txt), installs dependencies from the runtime lockfile and checks each ZIP.

## Manual pairing and provider settings

The [web studio](https://imagine-art.github.io/OpenKrea/) works without a local runner. For local image generation or private provider keys, run this helper on your own computer. One copy can serve image and shared media requests from all four studios. Use the OpenFal runner when also using its console or hosted catalog.

## Pair once per session

1. For local inference, start [ComfyUI](https://github.com/Comfy-Org/ComfyUI) on this computer. Check that it opens at http://127.0.0.1:8188. For provider-only use you can skip this step.
2. With Node.js 22.23 or newer, run the following from the repository root.

```sh
npm ci --prefix runtime
node runtime/server.mjs
```

3. Leave the terminal open. Paste its private token into the studio's image runner control. Anyone with the token and access to the runner can request downloads or spend your API credits. Ctrl+C stops it. Restarting generates a new token.
4. Review the suggested checkpoint, size and licence. If you agree, confirm the download. Wait for verification, then select the installed checkpoint. If it is missing, refresh ComfyUI and reconnect.

The helper searches for a ComfyUI installation in your home folder, Documents, the current folder and runtime/.local. For portable installs or multiple copies, specify the folder containing **models/checkpoints** before starting the helper. On macOS or Linux run `export COMFYUI_DIR="/path/to/ComfyUI"`. In PowerShell run `$env:COMFYUI_DIR="C:\path\to\ComfyUI"`. Set `COMFYUI_URL` if the local HTTP port differs.

## Shared adapter routes

The four projects can use a single instance on port 8789. Each local preview pairs separately. The token stays in memory. Restarting the runner revokes it. The OpenFal runtime also supports deployment management, MCP, pricing and schema-driven requests. Each project can pin its own copies of the adapters.

| Paired route | Source | Behavior |
|---|---|---|
| `/agent` | [Ollama](https://github.com/ollama/ollama) | List locally installed models and request an image prompt on port 11434 |
| `/media` | [ImagineArt SDK](https://www.npmjs.com/package/@imagineartofficial/sdk) | Select `provider: "imagineart"` to submit an image or video, check its status and retrieve its result. |
| `/media` | [fal JS SDK](https://github.com/fal-ai/fal-js) | Confirm a paid request, check status or cancel by ID. Supports video synthesis, lip sync, recasting, TTS, background removal, mesh generation, LoRA training and style inference. |
| `/score` | [ACE-Step API](https://github.com/ACE-Music/ACE-Step-1.5/blob/main/docs/en/API.md) | Optional user-operated server on port 8001, with ACESTEP_API_KEY in the runner environment when required. Only original text prompts and lyrics supplied by the user are accepted by the client. |

The helper accepts JSON up to 16 MiB including base64 encoding. Configure the selected service's key on a trusted local machine. For sensitive images or voices obtain informed permission before uploading. A cancelled job may still finish and incur a fee. These adapters do not install the Ollama or ACE-Step services.

## How it chooses

**Use the best model for my computer** checks whether [Z-Image Turbo](workflows/README.md) fits. This Apache-2.0 model is the automatic choice for local pictures. An existing installation takes priority. A new installation needs 14 GB of free space for the three files and working room. Review the size before starting. On smaller devices, try a browser tool or choose a model manually.

| Image model | Download | Dedicated GPU + system memory | Apple unified memory | Start at |
| --- | ---: | ---: | ---: | ---: |
| [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo) | 12.2 GB | 8 GiB + 16 GiB | 24 GiB | 512 px |
| [SDXL Base 1.0](https://huggingface.co/stabilityai/stable-diffusion-xl-base-1.0) · manual, restricted | 7 GB | 8 GiB + 8 GiB | 24 GiB | 1024 px |
| [SD 1.5](https://huggingface.co/stable-diffusion-v1-5/stable-diffusion-v1-5) · manual, restricted | 4.3 GB | 4 GiB + 8 GiB | 16 GiB | 512 px |

These estimates assume one image at a time. The runner reads the first device in ComfyUI or checks for Apple Silicon and NVIDIA hardware locally. If memory runs out, close other GPU apps and try a smaller image. Review the separate OpenRAIL use restrictions before choosing either Stable Diffusion model.

The [installer](pack-install.mjs) uses [Hugging Face Hub](https://github.com/huggingface/huggingface.js) to download files from pinned revisions. It checks the byte count and SHA-256 before making each new file available. A name match alone cannot verify files you added yourself.

For local video see [Wan setup and downloads](workflows/VIDEO.md). The compact pack needs the optional ComfyUI-GGUF extension. A successful image check does not verify video support.

## Provider keys and static hosting

**Use your own account.** Open **Start with provider** from your extracted download (`.command` on Mac, `.cmd` on Windows or `.sh` on Linux). Close a previous local studio window first. Pick fal, Replicate or ImagineArt with the arrow keys and press Enter. Paste your API key into the masked launcher prompt. Escape cancels before the app starts. Leave that window open, then choose the matching provider in the app. Starting the app does not check credits, verify a key or submit a job. Provider fees apply when you run a model.

The launcher uses [Clack](https://github.com/bombshell-dev/clack) (MIT). The key goes to the local runner for this session. The launcher does not write it to a settings file, a URL or the browser. Quit the launcher to end this session. The ordinary Start shortcut still works without a key. If **Start with provider** is missing, [connect your key through the runner](../docs/api-keys.md#pair-a-standalone-runner). From a built checkout you can also run `node runtime/launch.mjs --with-provider`.

### Advanced setup

Set the desired environment variable in the runner terminal before startup. For ImagineArt, [get your API key](https://platform.imagine.art/) and set **IMAGINEART_API_KEY**. The runner also accepts **IMAGINE_API_KEY** from the official SDK when **IMAGINEART_API_KEY** is unset. Use **FAL_KEY** for fal, **REPLICATE_API_TOKEN** for Replicate or **ODYSSEY_API_KEY** for Odyssey. Keep keys out of frontend builds, Git commits and the pairing field. There is no automatic paid fallback.

The helper listens on 127.0.0.1:8789. For another trusted Pages host, set **STUDIO_ORIGIN** to the exact HTTPS origin without a path. If your browser blocks local network access from Pages, launch the app locally using its main README. Keep both services on loopback.

## Google GPU

Upload [Studio-Colab.ipynb](Studio-Colab.ipynb) to [Colab](https://colab.research.google.com/). Pick a GPU runtime. Step 1 checks available memory before any weights download. Review the estimates and licences, then run the setup and render cells interactively. The default is Z-Image Turbo (Apache-2.0, 12.17 GB of files, 768 × 768). SDXL is a manual choice with use restrictions. Run `python3 runtime/tests/colab_test.py` for offline checks. Download the output and import it where supported. Stop and delete the runtime. This workflow requires no public tunnel. GPU availability varies. Follow the [Colab walkthrough](../docs/local-models.md#use-a-private-colab-notebook) to transfer an image job.

Run `npm test --prefix runtime` for offline tests with simulated providers and small download fixtures.

See [runner modules](../docs/runner-modules.md) to replace or roll back one execution adapter and check its contract.

## Additional paired operations

Use `POST /agent` for Ollama model discovery and chat on the runner's loopback interface. Use `POST /media` for ImagineArt jobs and the fal operations documented in the [creative tools guide](../docs/creative-tools.md). Requests that omit the provider use fal. A fal submission may upload selected images or a training ZIP after payment confirmation. Keep the pairing token private and revoke access by stopping the helper.

For ImagineArt, stopping a request interrupts local polling or transfer. If ImagineArt already accepted the job, check the provider's history before sending it again to avoid a second charge.

### Opening ComfyUI from the local studio

With a standard installation of [Comfy Desktop](https://www.comfy.org/download), choose **Start image service** in the downloaded studio. If Desktop asks how to run, select local processing. Finish its setup and return to the studio. After installing Desktop for the first time, reopen the studio to locate the new model folder. For an installation in another folder or on another port, open ComfyUI yourself before launching the studio.

[The Desktop adapter](desktop.mjs) checks known installation paths. Startup uses [open](https://github.com/sindresorhus/open) on macOS and a direct application launch on Windows or Linux. The local studio origin and its temporary session are both required. The request accepts no paths or launch options. The public site and a standalone paired runner cannot open applications. ComfyUI remains a separate program.
