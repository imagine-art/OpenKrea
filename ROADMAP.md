# Roadmap

The [changelog](CHANGELOG.md) covers published versions and changes on `main`. The work below is on the [development branch](https://github.com/imagine-art/OpenKrea/tree/next). Scope can change before release.

## Coming in the next version

| Area | Work in progress |
| --- | --- |
| Realtime | Add [StreamDiffusion](https://github.com/imagine-art/OpenKrea/blob/next/src/tools/live-stream.js) as an optional local model that redraws a picture as you paint. |
| Node Editor | Undo and redo graph edits. Reopen an unfinished graph from a [project ZIP](https://github.com/imagine-art/OpenKrea/blob/next/src/tools/graph-history-file.js) with its media and layout intact. |
| Motion Studio | Mix up to [four audio tracks](https://github.com/imagine-art/OpenKrea/blob/next/src/tools/motion-soundtrack.js) and return to the saved layer, playhead and export settings. |
| Local video | Place [reference pictures at specific times](https://github.com/imagine-art/OpenKrea/blob/next/runtime/workflows/VIDEO.md) and add a recording or narration to a Wan clip on supported ComfyUI setups. |
| Agent | Turn a brief or an attached image into an [editable workflow](https://github.com/imagine-art/OpenKrea/blob/next/src/tools/agent-plan.js). Review the steps before running them locally. |
| Teams | Share [project revisions and comments](https://github.com/imagine-art/OpenKrea/blob/next/workspace/projects.mjs) in a workspace and decide which [trained style versions](https://github.com/imagine-art/OpenKrea/blob/next/src/tools/styles.js) teammates can use. |

## Suggest a change

[Search existing issues](https://github.com/imagine-art/OpenKrea/issues) before opening a [feature or model request](https://github.com/imagine-art/OpenKrea/issues/new/choose). Describe what you want to make, where you get stuck and whether the work needs to stay on your device.
