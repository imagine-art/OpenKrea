# Contributing to OpenKrea

Small fixes are welcome, including clearer instructions and examples that make a tool easier to learn. If you're considering a new tool or model, [sharing a proposal](https://github.com/imagine-art/OpenKrea/issues/new/choose) gives others a chance to weigh in on the workflow, dependencies and licensing.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). [Report security issues privately](SECURITY.md).

## Run the studio

Use Node.js 22.23 or newer with npm. Fork the repository, clone your fork and create a branch from `main`. From the repository root, run these commands.

```sh
npm ci --ignore-scripts
npm run dev
```

Open the local URL that Vite prints. Try **Realtime** with a blank canvas. Drawing works without a GPU service or provider key.

For changes that need the local runner, use the paired launcher. It serves the built studio, so rebuild after browser changes.

```sh
npm ci --prefix runtime --ignore-scripts
npm run build
npm run launch --prefix runtime
```

The [runner guide](runtime/README.md) covers ComfyUI and provider setup. The launcher and Vite use separate browser storage. Export a project before switching between them.

## Find the code

| Area | Start here |
| --- | --- |
| Canvas, navigation and files | [Browser entry](src/main.js) and [studio shell](src/shell.js) |
| Editors and browser models | [Tools](src/tools/) and [local workers](src/local/) |
| Paired requests | [Browser client](src/runner.js) and [runner server](runtime/server.mjs) |
| Checks | [Studio tests](tests/) and [runner tests](runtime/tests/) |

## Add a tool or model

**Studio tool.** Put the view in [src/tools/](src/tools/) and register a lowercase route in [builtinTools](src/tools/index.js). Supply `contract: 1`, a version such as `1.0.0`, a label, icon, color and `mount(context)`. Render into `context.screen`. Stop timers, streams and listeners when `context.signal` aborts. The [tool guide](docs/tool-modules.md) shows how to try a replacement without changing other routes.

**Local image model.** Review the model card and weights licence before adding a download.

1. For a single checkpoint, add its ID, filename, repository, pinned revision, byte count, SHA-256, licence and hardware requirements to the [runner catalog](runtime/models.mjs).
2. Match the ID, file and memory limits in the [browser choices](src/tools/model-choice.js). Add the ID to the `friendlyModel` selector in [index.html](index.html).
3. If the model needs a different graph or several files, follow the [Z-Image workflow](runtime/workflows/z-image.mjs) and connect it in the [ComfyUI adapter](runtime/adapters/comfyui.mjs). Keep downloads explicit and leave weights out of Git.

**Runner module.** Implement an [adapter](runtime/adapters/) with an ID, contract, version and the [required methods](docs/runner-modules.md). Register its static import and contract in [runtime/modules.mjs](runtime/modules.mjs). For a hosted image provider, keep credential handling and allowed origins in the [runner](runtime/providers.mjs) and expose only the [public model choice](src/tools/hosted-images.js) to workflows. Preserve the confirmation before each paid request.

## Send a pull request

Run the checks relevant to your change from the repository root.

| Change | Commands |
| --- | --- |
| Tool registry | `node --test tests/tool-modules.unit.mjs` |
| Browser studio | `npx playwright install chromium` once, then `npm test` |
| Runner | `npm ci --prefix runtime --ignore-scripts`, then `npm test --prefix runtime` |

Describe the user-visible change, how to reproduce it and what you checked. Mention anything you could not verify, especially live model runs. For editor changes, try reopening an existing project and exporting it. For new dependencies, pin the version, update the matching lockfile and include the required [notices](THIRD_PARTY_NOTICES.md).
