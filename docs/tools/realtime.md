# Realtime

Draw on a square canvas and watch a print effect update as you paint.

1. With **Browser filters** selected, choose **Examples → Poppies**. This replaces the current drawing. Use **Undo** to bring it back.
2. Press **B** to paint a stem or **C** to draw a circle. Press **V** to select a shape, drag it into position and use the handles to resize it. Open **Layers** to select a shape behind another one.
3. Try **Cyanotype** and move **Mix** to bring back some of the original colors. Select **2:3** for a portrait crop in the preview. The canvas stays square.
4. Choose **Save to Files** to keep the preview. To download a PNG, choose **Export**, select **Preview** or **Original canvas**, pick a size and choose **Download PNG**.

**Project → Download editable project** saves the canvas layers as JSON. Use **Project → Open project file** to continue later. The browser keeps one current drawing. To include a generated preview as a movable layer, choose **Use on canvas** before saving the project.

## Redraw as you paint

In the [local app](../getting-started.md#use-the-local-app), choose **Local redraw · Setup** for StreamDiffusion. Check the space and memory requirements before installing the drawing tools and model. Enter a prompt and choose **Install and start live redraw** on first use. Each new input needs **Auto redraw** turned back on. Choose **End local redraw** to stop.

## Capture a still

Choose **Camera** or **Share screen** and grant access. The preview uses a center crop and captures no audio. **Add frame** places the unfiltered still on your drawing and stops capture. **Use on canvas** places the visible result instead.

With [ComfyUI connected](../local-models.md), enter a prompt and choose **Generate** to send one frame to the local model. **Auto redraw** sends another frame after each result. Changing the input turns it off. ComfyUI may retain submitted frames. Use **Stop** to end capture.

[Paid image providers](../api-keys.md) accept text only in Realtime. Each request asks for confirmation before sending your prompt.

[Open Realtime](https://imagine-art.github.io/OpenKrea/#realtime) · [All tools](README.md)
