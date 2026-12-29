# Changing one runner backend

The [registry](../runtime/modules.mjs) selects nine adapters at startup. Each adapter exports a plain object with a stable `id`, an interface name and major version in `contract`, a numeric `version` such as `1.0.0` for the implementation, and the methods below. A new implementation can keep the same contract. An incompatible contract, wrong ID, malformed version or missing method stops startup before the runner listens.

| Adapter | Contract | Methods and results |
| --- | --- | --- |
| [comfyui](../runtime/adapters/comfyui.mjs) | `local-image/1` | `inventory()` returns availability, device info and checkpoint names. `generate(input, pause)` returns a local ComfyUI image URL. |
| [fal](../runtime/adapters/fal.mjs) | `hosted-image/1` | `generate(prompt, api, pause)` returns a hosted image URL from fal. |
| [replicate](../runtime/adapters/replicate.mjs) | `hosted-image/1` | The same method submits and polls a Replicate prediction. |
| [imagineart](../runtime/adapters/imagineart.mjs) | `imagineart/1` | `generate(input, env, pause, signal)` returns an image data URL. `run(input, env, signal)` handles ImagineArt requests on `/media`. |
| [hardware](../runtime/adapters/hardware.mjs) | `hardware/1` | `detect(devices, directory)` reports the GPU, dedicated or shared memory, system memory and available disk space. |
| [huggingface](../runtime/adapters/huggingface.mjs) | `checkpoint/1` | `download(model)` streams the pinned checkpoint from [Hugging Face Hub](https://github.com/huggingface/huggingface.js). |
| [media](../runtime/adapters/media.mjs) | `fal-media/1` | `run(input, env)` submits a confirmed media job, checks a request ID or requests cancellation with the fal JS SDK. |
| [agent](../runtime/adapters/agent.mjs) | `local-chat/1` | `run(input)` lists installed Ollama models or sends a prompt to the loopback service. |
| [score](../runtime/adapters/score.mjs) | `local-score/1` | `run(input, env)` submits an original track description to a local ACE-Step instance or polls for an MP3. |

The [server](../runtime/server.mjs) authenticates `GET /status` and the POST routes `/generate`, `/install`, `/media`, `/agent` and `/score`. Two further routes use separate modules outside the registry.

- `POST /local-video` calls [the Wan workflow](../runtime/workflows/wan.mjs) for `inspect`, `install`, `submit`, `status` and `cancel`. Read installation progress from `GET /status`.
- `POST /start-comfy` accepts an empty JSON object only from the paired launcher's own browser origin. Offer this action when status reports `desktop: "start"`. The [desktop helper](../runtime/desktop.mjs) checks availability again before opening ComfyUI Desktop.

The [source launcher](getting-started.md#run-from-source) opens the studio on `http://127.0.0.1:4932` by default and pairs it automatically with a runner on a dynamically assigned loopback port. For manual pairing, `npm run runner` starts a standalone listener on port 8789 and prints a temporary token. Only one process can use that port at a time.

The image adapters use milliseconds for `pause`. The fal and Replicate image adapters get an authenticated `api(path, body?)` function that accepts paths on one provider origin. Omitting the body performs a GET. The runner fetches the resulting image without API credentials and checks its host, MIME type and size. The installer verifies bytes and SHA-256 before publishing a file.

Choose ImagineArt in the local launcher or set `IMAGINEART_API_KEY` in the runner environment. The runner also accepts the SDK's `IMAGINE_API_KEY`. If both are set, the launcher's key takes priority. Only the runner uses the key. The browser sends `provider: "imagineart"` to select the adapter on `/generate` for text prompts or `/media` for model-specific jobs. Closing the connection signals the adapter to stop waiting. A job ImagineArt already accepted may still finish and incur a charge. Check the provider's history before resubmitting.

For ImagineArt downloads, send `action: "result"` and `binary: true` with the job details on `/media`. The adapter returns a validated, size-limited `Response`. The runner streams its body directly to the paired browser, which can read the result with `response.blob()`. Errors before streaming starts use the usual JSON error response.

## Upgrade or roll back

1. Use a clean working tree. Replace only the selected adapter with its reviewed version, or change its static import in `runtime/modules.mjs` to a second local implementation. Keep the existing ID and contract. The ComfyUI deployment stays separate from its HTTP adapter.
2. For an SDK change, pin just that package. For example, `npm install --prefix runtime --save-exact --ignore-scripts @huggingface/hub@2.19.0` selects the original download SDK. Review the changes to both package files.
3. Run the checks below from the repository root in a separate checkout. For a rollback, restore the individual adapter from a known good revision and pin the previous SDK version if it changed. Run the checks again.
4. When outstanding jobs are done, restart the launcher or restart the standalone runner and pair with its new token. A running process retains its selected modules.

```sh
npm ci --prefix runtime --ignore-scripts
npm test --prefix runtime
```

The tests use local fixtures, mock requests and a temporary loopback port. They exercise the Hub SDK interface without spending credits or downloading a model.

## Override one module in an embedding application

Pass a reviewed adapter directly when constructing a server. This example assumes a custom entry point in `runtime/` that already holds a private pairing token.

```js
import { runner } from './server.mjs'
import replicate from './adapters/replicate.mjs'

const server = runner(token, { modules: { replicate } })
server.listen(8789, '127.0.0.1')
```

Only trusted local code should supply modules. They run with the runner's process permissions. HTTP input cannot select files, install code or set module versions. See [the runner guide](../runtime/README.md) for pairing, keys and local model setup.
