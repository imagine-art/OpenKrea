# Connect a local model

[Manual](README.md) · [Getting started](getting-started.md) · [Troubleshooting](troubleshooting.md)

## Browser models

Start here if you have no separate model service. These tools run inference in the browser. The first run can fetch model files over the network. Clearing browser storage may mean downloading them again.

| Task | Choose | Possible first download |
| --- | --- | ---: |
| Draw a 16 × 16 icon | [Image](tools/image.md) → **Choose model** and select **Mini Pixel Art** manually | 36 MB |
| Find a foreground subject | [Remove background](tools/remove.md) → **Find subject** | 4.6 MB |
| Read an English script aloud | [Text to speech](tools/speech.md) → **Voiceover** with Kokoro | Up to 124 MB |
| Write a short English prompt | [Creative agent](tools/agent.md) → **Local · 367 MB** and confirm **Use local writer** | 367 MB |

[Enhancer](tools/enhancer.md) also includes a neural 2× upscaler. Realtime's **Browser filters** apply print effects to your drawing without generating an image from text.

## Local redraw and style training

Use the [local app](getting-started.md#use-the-local-app) or [run it from source](getting-started.md#run-from-source) for either tool. Each setup shows the memory and storage it needs before you install anything. You can keep using the other browser tools without these downloads.

- In [Realtime](tools/realtime.md), choose **Local redraw · Setup**. Install Python 3.10, 3.11 or 3.12 with `venv` first. **Install and start live redraw** sets up StreamDiffusion and its model in a separate environment.
- In [Style training](tools/train.md), choose **Train on this computer**. Install Python 3 and Git, select a model and review the hardware check. **Install trainer and model** prepares AI Toolkit and the selected weights. Leave the local app open while training.

Setup fetches a pinned source archive from GitHub. The installer verifies the selected files against the [StreamDiffusion](../vendor/StreamDiffusion/sources.json) or [AI Toolkit](../vendor/ai-toolkit/sources.json) manifest before using them. Tools live under `~/.openkrea`. If the app cannot find Python, set `OPENKREA_PYTHON` to the executable path before starting the launcher.

## Connect ComfyUI

The runner lets OpenKrea send a job to [ComfyUI](https://github.com/Comfy-Org/ComfyUI) on the same computer. ComfyUI and the large model files are separate from the studio download.

1. [Start the local app](getting-started.md#use-the-local-app) or [run the launcher from source](getting-started.md#run-from-source). In the tab it opens, select **Model setup**. Look for **Local app connected**.
2. Select **Use the best model for my computer**. If you see **Start image service**, click it once. If prompted, [install ComfyUI Desktop](https://www.comfy.org/download), finish its local setup and reopen the launcher. For a manual installation, start ComfyUI yourself.
3. Select **Check again**. The automatic choice checks whether Z-Image Turbo fits. If the files are missing, review the size and choose **Download 12.2 GB**. Keep the launcher running during download and verification.
4. Select **Use Z-Image Turbo**. In [Image](tools/image.md), describe a scene and press Enter. Try `a small paper boat on a blue pond, overhead view`. Find the result in **Files**.
5. For a larger image, open the sliders next to the prompt. Under **Detail**, choose **Full · 768 px** or **Full · 1024 px**. Draft uses 512 px on the long edge. Keep the same **Seed** when comparing settings.

To redraw a picture, choose **Image prompt**, add a reference and adjust **Redraw**. In [Realtime](tools/realtime.md), **Generate** sends a canvas or capture frame with the prompt. **Auto redraw** can send repeated frames to ComfyUI. Turn it off before sharing sensitive material. ComfyUI can keep inputs and outputs on disk.

### Check memory and storage

These are the runner's estimates for one image at a time. The two memory columns are alternatives. Available memory also depends on drivers and other applications.

| Model | Dedicated GPU + system RAM | Apple unified memory | Download | Free disk for setup |
| --- | ---: | ---: | ---: | ---: |
| Z-Image Turbo | 8 + 16 GiB | 24 GiB | 12.2 GB | 14 GB |
| SDXL Base | 8 + 8 GiB | 24 GiB | 6.94 GB | 8 GB |
| Stable Diffusion 1.5 | 4 + 8 GiB | 16 GiB | 4.27 GB | 6 GB |

Only Z-Image Turbo is selected automatically. For SDXL Base or Stable Diffusion 1.5, use **Choose a model → Review download**. Read the OpenRAIL terms and proceed only if you accept them. The runner checks each new file's size and SHA-256 against a pinned revision. It cannot verify an existing installation by filename alone.

For a custom `.safetensors` checkpoint, open **Advanced**, select **ComfyUI** under **Run with**, choose **Checkpoint** and click **Use these settings**. The supplied workflow expects a compatible checkpoint. Z-Image Turbo has its own [three-file layout](../runtime/workflows/z-image.files.json).

### Pair manually

Use this path with Vite, Docker or a trusted copy of the website. Start ComfyUI on the computer running your browser. In a separate terminal at the repository root, run the following with Node.js 22.23 or newer.

```sh
npm ci --prefix runtime --ignore-scripts
npm run runner
```

1. Select **Model setup → Advanced** and choose **ComfyUI** under **Run with**.
2. Paste the runner's temporary token into **Runner token** and choose **Connect**.
3. Check the hardware report. Choose an installed checkpoint and **Use these settings**, or follow the download steps above.

The standalone runner defaults to `http://127.0.0.1:8188` for ComfyUI. The launcher checks ports 8188 and 8000. For a custom installation, set `COMFYUI_URL` to its local HTTP address and `COMFYUI_DIR` to the folder **containing** `models/checkpoints` before starting either process. See [runner configuration](self-hosting.md#runner-settings).

The tab forgets a manually entered token on reload or **Disconnect**. Stop the runner with **Ctrl+C** to revoke it for all clients.

## Make a short local video

Open [Video](tools/video.md) and choose **Local video**. Wan 2.1 VACE checks ComfyUI separately. It needs 24 GiB of unified memory or 12 GiB of dedicated VRAM and 16 GiB of system RAM.

- The standard pack downloads 11.3 GB and requires 13 GB free.
- The compact pack downloads about 4.5 GB and requires 6 GB free. It needs the separate ComfyUI-GGUF extension with Wan support. An installed standard pack takes priority.

Review the [Wan setup](../runtime/workflows/VIDEO.md) before downloading. Start with three seconds and at most one reference picture. It guides the scene and may differ from the first frame. Keep the session open until you can **Download MP4** or **Save to Files**. A successful setup check does not guarantee a completed render.

## Connect Ollama

Run [Ollama](https://github.com/ollama/ollama) with an installed local chat model at `http://127.0.0.1:11434`. Start the OpenKrea launcher, then open **Creative agent → Connect Ollama** and choose a model. With a separate runner, [pair manually](#pair-manually) first. A ComfyUI checkpoint is unnecessary for chat. Use a vision model if you attach a picture.

## Use a private Colab notebook

This optional route sends a job to a Google GPU. Network access, GPU availability and possible charges depend on your Colab account.

1. In **Image → Colab**, choose **Download notebook** and **Export image job**. Keep the JSON private. It includes the styled prompt, size, seed, redraw strength and any blended reference.
2. Upload the [notebook](../runtime/Studio-Colab.ipynb) to a private [Colab](https://colab.research.google.com/) runtime with a GPU. Run step 1 to check resources. Review the model terms and download size before step 2.
3. In step 3, enable `import_openkrea_job` and upload your job JSON. Download the PNG, run the cleanup step and disconnect and delete the runtime.
4. Return to **Image → Colab → Import result to Files** and choose the PNG.

The transfer is manual, one image per run. Files records the import source but cannot verify which model created the picture.
