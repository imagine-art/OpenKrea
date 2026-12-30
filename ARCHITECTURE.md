# OpenKrea architecture

The studio is a static web app built with Vite. A browser can draw, edit, save projects and export media on its own. An optional Node.js process called the **runner** connects the studio to software on your computer and to providers you choose.

```mermaid
flowchart TD
    Shell[Studio in the browser] --> Tools[Editors and workflows]
    Tools <--> DB[(IndexedDB)]
    Tools --> Workers[Browser model workers]
    Tools --> Export[File downloads]
    Tools --> Client[Runner client]
    Client -->|Paired HTTP on loopback| Runner[Local Node.js runner]
    Runner --> Local[ComfyUI, Ollama or ACE-Step]
    Runner -->|Approved model download| Hub[Hugging Face Hub]
    Workers -->|Missing model files| Hub
    Runner -->|Reviewed jobs| Hosted[fal, Replicate or ImagineArt]
```

## How a tool opens

1. [`src/main.js`](src/main.js) initializes the Konva canvas, restores the current drawing and starts the [shell](src/shell.js).
2. The shell reads the URL fragment. For example, `#nodes?tab=apps` opens the Node Editor with `tab=apps`. The [registry](src/tools/registry.js) looks up the route in the [built-in tools](src/tools/index.js) and falls back to Home for an unknown route.
3. The registry calls `mount(context)` with the screen element, route state, shared helpers and an `AbortSignal`. Changing or remounting a tool aborts the previous signal. A tool should stop listeners, streams and previews when it receives that signal.

Use `openAsset` to pass an image, `openVideo` to send a clip to Video Editor, or `openTool` to pass a draft to another tool. These handoffs stay in memory. The [tool contract](docs/tool-modules.md) lists the available helpers and how to register an implementation.

## Where work is stored

| Data | Location | What to expect |
| --- | --- | --- |
| Current Realtime drawing | IndexedDB, `openkrea-studio` | The canvas restores the current document on startup. Export a project JSON file to take the editable drawing elsewhere. |
| Files, saved graphs, app versions and editor drafts | IndexedDB, `openkrea-library` | These belong to the browser profile and origin. The public site and local launcher have separate libraries. Files keeps its list under `data` and [each picture in its own record](src/tools/record-pictures.js), because browsers limit the size of a single value. |
| Browser model files | Cache Storage when available, or files supplied by the launcher | Workers check file size and SHA-256 before use. Missing files can trigger a download on first use. |
| Local model packs | The separate ComfyUI installation | The [installer](runtime/pack-install.mjs) checks each component against its pinned manifest. ComfyUI can also retain copies of references, masks and results. |

Saving to Files writes to browser storage. Download a copy of any work you want to keep before clearing site data. For movies, the [browser encoder](src/tools/media-export.js) checks WebCodecs support before writing WebM or MP4.

## How a workflow runs

The [graph editor](src/tools/graph.js) uses Drawflow for the cards and wires. Both the editor and [Apps](src/tools/apps.js) use the same [pipeline](src/tools/pipeline.js).

- `portableGraph` keeps the supported fields for each node. `order` checks connections, rejects cycles and places inputs ahead of the steps that use them.
- `renderGraph` checks the required media and reuses matching cached results. A preview can recompute browser effects. Starting a new generation requires a run action, with a separate review for each paid image request.
- **Save graph** stores the layout and input media locally. **Save as app** creates a version with a [form](src/tools/app-schema.js) and workflow settings. Exported app JSON omits private input media but includes prompts and field defaults, even for hidden controls.

## How model requests travel

**Browser workers.** [Pixel art](src/local/pixel/worker.js), [subject selection](src/local/subject-worker.js), [speech](src/local/voice/worker.ts) and [writing](src/local/writer/worker.js) run in the browser. The workers can fetch model files from Hugging Face without sending the artwork or script there.

**Pairing.** The [desktop launcher](runtime/launch.mjs) serves the studio at `http://127.0.0.1:4932` by default and starts the runner on a separate, dynamically assigned port. It passes a temporary token to the [browser client](src/runner.js) through a same-origin script. The [standalone runner](runtime/server.mjs) listens on `127.0.0.1:8789` and prints a token for manual pairing. Treat the token like a secret. It can authorize paid requests. Stopping the runner ends the session.

**Local jobs.** For a masked edit, the client sends a prompt, reference image and mask to `/generate`. The [ComfyUI adapter](runtime/adapters/comfyui.mjs) uploads the inputs to local ComfyUI and builds the [masked workflow](runtime/workflows/masked-edit.mjs). The [transport](runtime/transport.mjs) checks the returned image's origin, type and size before handing it back. The [Wan workflow](runtime/workflows/wan.mjs) uses `/local-video` to submit a clip to ComfyUI, check progress or request cancellation.

**Hosted jobs.** The runner keeps [provider keys](runtime/providers.mjs) outside the browser. Hosted `/generate` requests accept text prompts. The separate [fal media adapter](runtime/adapters/media.mjs) can upload selected media or a training archive after confirmation. A failed local render never switches to a paid provider automatically.

**Colab.** The [notebook](runtime/Studio-Colab.ipynb) uses a manual file exchange. The exported [image job](src/tools/colab.js) contains the prompt, settings and any reference image. Uploading it sends that data to the notebook runtime. Import the resulting PNG back into Files.

Two other browser actions can reach external services. [Brand kit](src/tools/brand-source.js) requests the website or logo URL you supply. [Agent dictation](src/tools/agent-inputs.js) asks for confirmation because the browser may send audio to its speech service.

## Extend the runner

The [module registry](runtime/modules.mjs) checks each adapter's ID, contract, version and required methods at startup. Only trusted server code selects implementations. See the [local API](docs/api.md) for request formats and the [runner module guide](docs/runner-modules.md) for adapter contracts.
