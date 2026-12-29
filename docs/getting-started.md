# Getting started

[Manual](README.md) · [Tool guides](tools/README.md) · [Example projects](../examples/README.md)

## Make a print

1. [Open Realtime](https://imagine-art.github.io/OpenKrea/#realtime). If a model chooser opens, select **Use browser filters**. You can do the whole exercise without a key or model download.
2. Choose **Examples → Poppies**, or **Project → Start blank canvas** to draw your own. An example replaces the current drawing. Use **Undo** to bring it back.
3. Press **B** and paint on the canvas. Press **X** to erase. For a circle, press **C** and drag. Press **V** to select the circle and move it or change its color.
4. Switch between **Riso** and **Cyanotype**. Move **Mix** to see how much of the effect to keep. The preview updates as you draw.
5. Choose **Export → Preview**, select a size and click **Download PNG**. Choose **Original canvas** instead to keep the square drawing without the preview effect.

![The Poppies drawing and its print preview in Realtime](screens/preview/realtime-1440.jpg)

## Keep your work

| To keep… | Use | Reopen it with |
| --- | --- | --- |
| The editable drawing, layers and filter settings | **Project → Download editable project** | **Project → Open project file** and choose the JSON |
| A flat picture in this browser | **Save to Files** | [Files](tools/files.md) |
| A picture you can share or move to another device | **Export → Download PNG** | An image viewer or **I** to add it as a layer |

Realtime remembers **one current canvas** in this browser. Look for **Saved locally**. If you draw in a second tab that is behind, the studio stops saving there and asks which drawing to keep, so one tab cannot silently replace the other. Download the JSON before starting another drawing, clearing site data or changing devices. To include a generated preview in that project, choose **Use on canvas** first. This adds the result as a movable image layer.

Work is tied to your browser profile and the exact site address, including its port. The public studio, a development copy and the local launcher have separate storage. OpenKrea does not sync Files across them. To move everything, use [a studio backup](tools/files.md#take-your-work-with-you).

## Use it without a connection

On the website or a self-hosted copy, choose **Offline copy → Save for offline use** in the sidebar. The panel shows the download size first. Afterwards the studio opens and reloads without a connection, including tools you have not visited yet. Online, you still get the newest version and the saved copy updates itself.

Browser models that download their own weights need to have run once while online. Provider jobs always need a connection. The local launcher and desktop apps do not show this option because they already run from your computer. **Remove the copy** frees the space and leaves your work alone.

## Try another tool

Use **Ctrl+K** or **⌘K** to search for a tool or file. On a phone, use **More** to browse tools.

- [Make a pixel icon](https://imagine-art.github.io/OpenKrea/#image?setup=manual) by choosing **Mini Pixel Art → Use Mini Pixel Art**. Type `yellow rain boot` and press Enter. The first run may download 36 MB. Look in Files for a 16 × 16 PNG.
- Open [Video](tools/video.md) and choose **Try example**. Change a camera move or caption, then choose **Render video**. The browser animates still pictures without a video model.
- Try a [Node Editor](tools/nodes.md) example. To import a ready-made workflow, [download Lake postcard](../examples/README.md#workflows), open **Apps → Import app**, select the JSON and choose **Run app**.

## Use the local app

[Choose the archive for your computer](https://github.com/imagine-art/OpenKrea/releases/latest) and extract the entire folder. Open **Start OpenKrea.command** on macOS, **Start OpenKrea.cmd** on Windows or **Start OpenKrea.sh** on Linux. Keep the launcher window open. Stop it with **Ctrl+C** when finished.

The archive includes Node.js, the studio and the runner. The scripts are unsigned. If your system blocks them, use the web studio or run from source. For local image generation, [connect ComfyUI](local-models.md#connect-comfyui) separately. To use a paid service, follow the [provider setup](api-keys.md).

## Run from source

Use Git, Node.js 22.23 or newer and npm. Run these commands in a terminal.

```sh
git clone https://github.com/imagine-art/OpenKrea.git
cd OpenKrea
npm ci
npm run dev
```

Open the address Vite prints. This starts the browser studio. To use the automatically paired launcher instead, stop Vite with **Ctrl+C**, then run the following in the same folder.

```sh
npm run build
npm ci --prefix runtime --ignore-scripts
npm run launch --prefix runtime
```

The launcher opens [the local studio](http://127.0.0.1:4932/). Rebuild after changing the browser code. For other setups, see [self-hosting](self-hosting.md) or [troubleshooting](troubleshooting.md).
