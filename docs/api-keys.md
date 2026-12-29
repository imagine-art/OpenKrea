# Connect a provider key

[Manual](README.md) · [Local models](local-models.md) · [Runner API](api.md)

OpenKrea uses your own provider account for hosted jobs. The local runner holds the API key. The browser uses a temporary pairing token. **Keep both private.** Anyone who can reach the runner and has its token can spend credits on configured accounts.

| Provider | Image model | Runner environment variable |
| --- | --- | --- |
| fal | FLUX.1 Schnell | `FAL_KEY` |
| Replicate | FLUX.1 Schnell | `REPLICATE_API_TOKEN` |
| ImagineArt | ImagineArt 1.5 | `IMAGINEART_API_KEY` |

ComfyUI is optional for hosted generation. The automatic model choice never switches to a paid service.

## Use the private launcher prompt

1. Stop any running local launcher with **Ctrl+C**. In the [extracted app](getting-started.md#use-the-local-app), open **Start with provider**. The extension is `.command` on macOS, `.cmd` on Windows or `.sh` on Linux.
2. Choose a provider with the arrow keys and press Enter. Paste your key at the masked terminal prompt and press Enter. Escape cancels setup. Keep the terminal open.
3. In the new tab, open the model menu in **Image** and select **Choose a model**. Check the provider and select **Use** for that model. The launcher pairs automatically, so you can leave the **Runner token** field empty.
4. Enter a text prompt and press Enter. Review the provider and exact prompt, including any style text. Choose **Send prompt** only if you accept the charge. **Cancel** exits before submission.

The launcher keeps the entered key for this session. Quit the launcher with **Ctrl+C** to end the session. Closing a tab alone leaves the launcher running.

If your archive only has **Start OpenKrea**, [build from source](getting-started.md#run-from-source) through the runtime dependency step. For the final launch command, use an interactive terminal at the repository root.

```sh
node runtime/launch.mjs --with-provider
```

## Pair a standalone runner

Use this setup for a trusted website, Vite or Docker, or to configure more than one provider at a time.

1. Install the runner dependencies once from the repository root with `npm ci --prefix runtime --ignore-scripts`.
2. Set the variables from the table above in the runner's terminal environment and run `npm run runner`. For file-based configuration, see [runner settings](self-hosting.md#runner-settings).
3. Open **Model setup → Advanced** in the studio. Choose the provider under **Run with**. Paste only the temporary token printed by the runner into **Runner token**. Click **Connect**, then **Use these settings**.
4. If you change a key, restart the runner and reconnect with the new token. Stopping the runner revokes the token. Separately remove any saved key from its environment or private file when you no longer need it.

**Provider key configured** means the runner found a value. Setup does not verify the account, available credits or price. Keep keys out of the frontend, screenshots, project files and Git.

## Review each submission

| Tool | What goes to the provider |
| --- | --- |
| [Image](tools/image.md) and [Realtime](tools/realtime.md) | The reviewed text prompt. The canvas stays local. Use [ComfyUI](local-models.md#connect-comfyui) for reference images and masks. |
| [Node Editor](tools/nodes.md) | Each new hosted image step sends its own prompt after review. **Hosted print** and **Provider comparison** are examples. A graph can contain several chargeable steps, including steps behind hidden outputs. |
| Hosted fal media forms | Depending on the task, selected images, video, audio, a training ZIP or text can leave your computer. Confirm permission for any faces, voices or training material before uploading. |

For fal media jobs, use **Recent jobs → Check status** or **Request cancellation**. Cancellation may arrive after processing begins. If a request times out or a tab closes, check the provider's job history before retrying to avoid a second charge.

If a key was exposed, revoke it with the provider and replace it in the runner. For a leaked pairing token, stop the runner immediately. Follow the [security reporting guide](../SECURITY.md) for a suspected vulnerability.
