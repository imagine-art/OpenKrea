# Desktop apps

Move a texture, frame or selection between another editor and OpenKrea as a PNG. Each app has its own setup instructions under **Desktop apps**.

## Edit a Photoshop selection

1. Select **Photoshop → Get plug-in** and extract the archive. Open Photoshop 24 or later and the UXP Developer Tool. Choose **Add Plugin**, select `manifest.json`, then choose **Load**.
2. In Photoshop, open **Plugins → OpenKrea**. Select layers and choose **Export PNG**. The picture keeps the document dimensions.
3. Back in OpenKrea, choose **Choose PNG**. This saves a copy in [Files](files.md) and opens [Edit](edit.md). Try changing the lights and choose **Download PNG**. To return an existing picture instead, use **Choose saved image** in Desktop apps.
4. Activate the original Photoshop document and select **Bring back a PNG** in the panel. Pick the edited file to add it as a new layer.

## Copy a shared workflow to another device

In a [native build](../../src-tauri/README.md), open **My devices**, enter your team's secure [workspace](workspace.md) address and select **Get a code**. Within five minutes, sign in to that workspace in a browser, open **Files → My devices** and enter the code. Approve only a request you started.

**Allow for one hour** lets the device read and copy shared workflows and their media. **Disconnect** stops new downloads. Saved copies remain on the device.

[Open Desktop apps](https://imagine-art.github.io/OpenKrea/#hosts) · [All tools](README.md)
