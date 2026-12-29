# Local runner API

[Manual](README.md) · [Local models](local-models.md) · [Provider keys](api-keys.md) · [Server source](../runtime/server.mjs)

Use the standalone runner to call OpenKrea from a script on your computer. It listens at `http://127.0.0.1:8789`. The downloaded launcher runs a separate API on a temporary port and pairs its own tab automatically. Port 4932 serves the launcher interface.

## Read the status

With Node.js 22.23 or newer, run these commands at the repository root. Leave the terminal open.

```sh
npm ci --prefix runtime --ignore-scripts
npm run runner
```

The runner prints a private, temporary token. In a second Bash or Zsh terminal, run the following and paste the token at the prompt. This only inspects the runner. It does not submit a job or install a model.

```sh
(
  printf 'Runner token: '
  read -rs RUNNER_TOKEN
  printf '\n'
  printf 'Authorization: Bearer %s\n' "$RUNNER_TOKEN" |
    curl -sS --header @- http://127.0.0.1:8789/status
)
```

**GET `/status`** returns a JSON object. Check these fields before requesting work.

| Field | Meaning |
| --- | --- |
| `comfy`, `models` | Whether ComfyUI is reachable and the exact image model names it reports. |
| `providers` | Configured provider IDs. Includes `comfyui` when reachable. A configured key may still be invalid. |
| `gpu`, `vramGB`, `memoryGB`, `unified`, `diskGB` | Hardware report. A null `diskGB` means the runner could not check free space in the model folder. |
| `recommendation`, `reason`, `manualOptions` | Automatic image model recommendation, explanation and optional manual choices. A recommendation can be null. |
| `installing`, `progress`, `error` | Shared installation state, percentage and any download error. A status response can have HTTP 200 and still report an installation error. |

## Request rules

- Send `Authorization: Bearer <runner-token>` with each API call. POST requests need `Content-Type: application/json`. The entire body, including base64 data, must fit in **16 MiB**.
- Keep the runner on loopback. Use the [trusted origin setting](self-hosting.md#runner-settings) for your own browser deployment. Stop the runner with **Ctrl+C** to revoke its token.
- The API does not provide browser Files or project storage. Save returned data yourself.
- **A direct hosted image call can spend credits immediately.** The studio's review dialog runs in the browser. Obtain explicit approval in your own client before each paid request. Never retry one automatically after a timeout.

## Generate an image

**POST `/generate`** waits for one image. This example body uses local ComfyUI and requires `Z-Image Turbo` in `models`.

```json
{
  "provider": "comfyui",
  "model": "Z-Image Turbo",
  "prompt": "A small paper boat on a blue pond, overhead view",
  "width": 512,
  "height": 512,
  "seed": 42
}
```

The response has an `image` field containing a base64 data URL for PNG, JPEG or WebP. The image reader limits the file to 32 MiB.

| Input | Accepted values |
| --- | --- |
| `provider`, `prompt` | Use `comfyui`, `fal`, `replicate` or `imagineart`. Supply 1–2,000 characters with some non-whitespace text. |
| `model` | For ComfyUI, use an exact name from `models`. An installed automatic recommendation can supply the default. |
| `width`, `height`, `quality`, `seed` | Local settings. Z-Image Turbo caps drafts at 512 px. Send `"quality": "full"` and larger dimensions for up to 1024 px. The workflow rounds dimensions to valid steps. Omit the seed for a random one. |
| `image`, `strength` | Optional local PNG, JPEG or WebP data URL and redraw strength from 0.01 to 1. Default strength is 0.65. |
| `mask` | Optional local grayscale PNG data URL up to 4 MiB decoded. Supply a matching `image` and keep each within 24 megapixels. White marks pixels to change. |

For [hosted images](api-keys.md), send only `provider` and `prompt`. The runner selects the model and key. References and masks require ComfyUI.

## Install a model

**POST `/install`** starts a large download. Review the [storage requirements and terms](local-models.md#check-memory-and-storage) first. Use `{"id":"z-image"}` only when the recommendation is available and uninstalled. For a permitted manual option, send its `id` (`sdxl` or `sd15`) with `manual: true` and `acceptLicense: true` after the user accepts the terms.

HTTP 202 means installation started. Poll **GET `/status`** until `installing` is false. Check `error` and refresh the model inventory before generating.

**POST `/start-comfy`** accepts only `{}` from the launcher's own paired origin. A standalone runner cannot open desktop applications.

## Queue a local video

For **POST `/local-video`**, include `"model": "wan-t2v"` and an `action` in every request. The [Wan workflow](../runtime/workflows/wan.mjs) keeps job IDs in the running process.

| Action | Other fields | Result |
| --- | --- | --- |
| `inspect` | None | Check `ready`, `canInstall`, `gb` and `reason`. |
| `install` | None | HTTP 202. Follow progress on `/status`. |
| `submit` | `prompt`, `ratio` (`16:9`, `9:16` or `1:1`), `seconds` (3, 4 or 5), integer `seed` from 0 to 2147483647. Optional `images` array with one PNG, JPEG or WebP data URL up to 4 MiB decoded. | Returns an `id` if the ComfyUI queue was free and accepted the job. |
| `status` | `id` | `state` is `pending`, `failed` with a reason, or `completed` with a `video` MP4 data URL up to 48 MiB decoded. |
| `cancel` | `id` | Returns `{"state":"cancelled"}` on success. Some running jobs require stopping in ComfyUI. |

## Other adapters

**POST `/agent`** with `{}` lists local Ollama models in `models`. Send one of those names in `model` and up to 16 `messages`, each with `role` of `user` or `assistant` and `content` up to 6,000 characters. The [chat adapter](../runtime/adapters/agent.mjs) requests an image prompt and returns `text`.

**POST `/media`** uses the fal account for every action. Include a `kind` from the [media adapter](../runtime/adapters/media.mjs) and one of these actions.

- `submit` requires `confirmed: true` after charge approval and the task's input fields. Preserve the returned `requestId`.
- `status` takes the same `kind` and `requestId`. It returns `status` and, on completion, an HTTPS result `url`.
- `cancel` takes the same `kind` and `requestId`. A cancellation request cannot guarantee a refund.

| Kind | Main submission fields |
| --- | --- |
| `film`, `animate` | `prompt`, `ratio` and, for `animate`, a `source` image data URL. Optional `frames` and `resolution`. |
| `remove`, `mesh` | `source` image data URL. |
| `speech` | `prompt` and a supported `voice`. |
| `train`, `style` | Training uses a ZIP data URL in `source`, `trigger`, `steps` and explicit dataset rights. Inference uses `prompt` and the returned fal.media weights `path`. |
| `lipsync`, `recast` | `video` and explicit permission for faces and voices. Lip sync adds `audio`. Recast adds `prompt` and `people` with an authorized portrait and target description per person. |

**POST `/score`** is a [runner adapter](../runtime/adapters/score.mjs) for a separate local ACE-Step API on port 8001. For original material, `submit` takes `original: true`, `prompt`, `lyrics` (empty for an instrumental), `seconds` (10–300) and `tempo` (60–180 or null). Use the returned `requestId` with `action: "status"` for a running status or an MP3 data URL in `data`.

## Handle errors

Failures return an `error` string. Use the message with the HTTP status.

| Status | Next step |
| --- | --- |
| 400 | Check the JSON, body size, model inputs and upstream service. Adapter failures also use this status. |
| 401 | Use the current runner token. |
| 403 | Check the loopback host and exact browser origin. Desktop startup requires the launcher. |
| 404 | Check the method and path, including trailing slashes. |
| 409 | Refresh status and check for an active job, a missing model or a changed download offer. |

See [troubleshooting](troubleshooting.md) for connection and recovery steps.
