# OpenKrea manual

[Open the studio](https://imagine-art.github.io/OpenKrea/) · [Download the local app](https://github.com/imagine-art/OpenKrea/releases/latest) · [Browse examples](../examples/README.md)

Start with [your first drawing](getting-started.md). You can edit a canvas, preview print effects and download a PNG without an account or a model. For a particular control, open the [guide to every tool](tools/README.md).

## Make something

| I want to… | Start here | Then try |
| --- | --- | --- |
| Turn a sketch into a print | [Realtime](tools/realtime.md) | [Vectorize](tools/vectorize.md) for an SVG |
| Make an image from a prompt | [Image](tools/image.md) | [Change region](tools/retouch.md) to rework a detail |
| Prepare a campaign | [Photo boards](tools/moodboards.md) | [Brand kit](tools/ad-studio.md) and [Ad layouts](tools/ads.md) |
| Animate a photo | [Video](tools/video.md) | [Motion Studio](tools/motion-studio.md) for keyframes |
| Add narration | [Text to speech](tools/speech.md) | [Audio](tools/audio.md) to trim and mix |
| Reuse a series of edits | [Workflows](tools/nodes.md) | [Workflow editor](tools/graph.md) and [Apps](tools/apps.md) |
| Review work with a team | [Workspace](tools/workspace.md) | [Share a workflow](tools/graph.md#save-or-recover-a-run) or copy it to a [paired device](tools/hosts.md#copy-a-shared-workflow-to-another-device) |
| Find or move my work | [Files](tools/files.md) | [Save an editable copy](getting-started.md#keep-your-work) |

## Choose where a model runs

| Option | What you need |
| --- | --- |
| [In this browser](local-models.md#browser-models) | Small models for pixel art, subject masks, English speech and short drafts may download files on first use. |
| [On your computer](local-models.md#connect-comfyui) | The OpenKrea runner connects to a separate ComfyUI installation for images and short video. [Creative agent](tools/agent.md) can also use Ollama. |
| [In a private notebook](local-models.md#use-a-private-colab-notebook) | Transfer one image job to a GPU runtime and bring back the PNG. |
| [With a provider key](api-keys.md) | [Compare rates](tools/rates.md), then connect fal, Replicate or [ImagineArt](tools/imagineart.md) through your runner. Providers may charge for each job. |

## Run or extend OpenKrea

- [Run from source](getting-started.md#run-from-source) or [host the studio](self-hosting.md) with Docker Compose, a static server or GitHub Pages.
- [Call the local API](api.md) to inspect installed models, generate an image or follow a queued job.
- Read the [architecture](../ARCHITECTURE.md) and [contributing guide](../CONTRIBUTING.md) to work on the code.

For missing files, connection errors or failed exports, see [troubleshooting](troubleshooting.md) and [support](../SUPPORT.md).
