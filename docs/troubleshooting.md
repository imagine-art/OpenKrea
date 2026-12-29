# Troubleshooting

[Manual](README.md) · [Tool guides](tools/README.md) · [Get support](../SUPPORT.md)

## My files or drawing disappeared

Reopen the browser profile and address you originally used. Check the protocol, host and port. The website, development server, Docker studio and local launcher each have separate storage. Even `localhost` and `127.0.0.1` are different sites to the browser.

- Look in **Files → Trash** for deleted items. Rendered clips have their own video shelf. Try **Ctrl+K** or **⌘K** to search by name.
- Realtime keeps one current drawing. If you just loaded an example, try **Undo**. For a backup, choose **Project → Open project file** and select your editable JSON.
- If you see **Export to save**, download the editable project now. The browser could not save it locally. Export important media before freeing space or clearing any site data.

There is no cloud copy of your browser library. [Save editable and shareable copies](getting-started.md#keep-your-work) before moving to a different address or computer.

## My download is missing a launcher

Check the extracted folder and the [release notes](https://github.com/imagine-art/OpenKrea/releases/latest). Platform archives include a launcher. Source archives require the [source setup](getting-started.md#run-from-source). Older platform archives may only include **Start OpenKrea** or lack automatic model setup.

For a missing **Start with provider** shortcut, [use the private prompt from source](api-keys.md#use-the-private-launcher-prompt) or [pair a standalone runner](api-keys.md#pair-a-standalone-runner). The scripts are unsigned. If your system blocks them, use the browser studio or the source setup.

## The studio cannot connect

| Symptom | What to do |
| --- | --- |
| **Browser ready** in the local app | Keep the launcher terminal open. Use the exact `http://127.0.0.1:4932/` tab it opened. The public studio cannot share that session. |
| The launcher says OpenKrea may already be running | Check for the previous launcher window on port 4932. Stop your previous session with **Ctrl+C** before starting another. |
| Port 8789 is in use | A standalone runner may already be open. Pair with that trusted runner or stop it before starting a new one. |
| Token rejected or forgotten | Paste the current runner token into **Model setup → Advanced → Runner token**. A manual connection is lost on reload. A runner restart issues a new token. Never paste a provider key there. |
| A hosted page cannot reach the runner | Check the [trusted origin](self-hosting.md#runner-settings) and the browser's local network permission. If access is blocked, open the studio locally. |
| **Build the web app first** | Run `npm ci` and `npm run build` in the repository root before [launching from source](getting-started.md#run-from-source). Extract a downloaded platform archive in full. |

## ComfyUI or my model is missing

1. Check that ComfyUI is running on this computer. The launcher searches ports 8188 and 8000. The standalone runner defaults to 8188. For another port, set [`COMFYUI_URL`](self-hosting.md#runner-settings) and restart the runner.
2. In the launcher, choose **Start image service** once if offered. The studio checks every two seconds for up to a minute. Finish any prompts in ComfyUI Desktop and choose **Check again**. A newly installed Desktop app may require restarting the launcher.
3. If free space is unknown, point `COMFYUI_DIR` at the parent of `models/checkpoints`. Make sure that directory exists and is writable. Check the [memory and storage requirements](local-models.md#check-memory-and-storage).
4. After a download, refresh ComfyUI and select **Advanced → Refresh** in the studio. For Z-Image Turbo, verify all [three model files](../runtime/workflows/z-image.files.json) and use a ComfyUI version with the required loaders. A custom checkpoint may need a different workflow.

If a download stops, check the connection and available space before choosing **Download** again. For a version conflict, back up the conflicting file before moving it aside. The installer rejects files with the wrong size or checksum.

## A generation timed out or failed

- For a **local image**, inspect the ComfyUI queue and outputs before retrying. Close other GPU applications and try one draft at 512 px. For a mask error, reselect the region on the current picture.
- For **local video**, wait for the ComfyUI queue to empty. Check [Wan requirements](../runtime/workflows/VIDEO.md) separately. Keep the same runner session open to recover a clip using **Check again**. If **Stop** fails, use the ComfyUI queue. Retrieve MP4s over 48 MiB directly from ComfyUI.
- For a **paid request**, check provider history before sending another job. Closing a tab, timing out or requesting cancellation may leave a billable job running. For fal media, choose **Recent jobs → Check status**. A configured key does not guarantee sufficient credit.
- If you see **Request exceeds 16 MiB**, resize images or shorten media before retrying. The limit includes base64 encoding and the rest of the JSON.

## The preview or export looks wrong

| Symptom | Try this |
| --- | --- |
| I only see print effects in Realtime | Browser filters transform existing pixels. Choose [Mini Pixel Art](local-models.md#browser-models), [ComfyUI](local-models.md#connect-comfyui) or [a provider](api-keys.md) to generate from text. |
| A PNG is square or missing the effect | In Realtime choose **Export → Preview**. **Original canvas** is always square. A larger export resizes raster images and generated previews. For more native detail, change the model's output size before generating. |
| Camera or screen capture is unavailable | Use a local or HTTPS page, check device and browser permissions, and choose **Browser filters** or **ComfyUI**. Hosted image generation takes text only. |
| Video export says a codec is unavailable | Use a browser with WebCodecs, such as a current Chrome version. If offered, switch MP4 to WebM or vice versa. If only the audio codec fails, try a silent export and keep the sound separately. |

## What has been verified

The repository includes [saved outputs and their sources](media-sources.md) for Z-Image Turbo text generation, Mini Pixel Art, a pixel workflow, subject removal and Kokoro speech. These examples do not predict speed or compatibility on your device.

The local Wan setup reached the download offer. End-to-end Wan rendering, local reference redraw, SmolLM2 inference, private Colab jobs and live paid submissions remain unverified. Browser checks use simulated service responses and synthetic capture inputs. Real cameras, microphones and screen sharing can behave differently.

If you're still stuck, [report the issue](../SUPPORT.md) with the tool name, installation method, browser, version and exact error. Remove tokens, keys, private media and personal details first. Use [private reporting](../SECURITY.md) for security concerns.
