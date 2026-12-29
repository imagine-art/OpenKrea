# Text to video

Describe a scene and use Wan 2.1 VACE on your computer to make an MP4 lasting 3–5 seconds.

1. [Set up local video](../local-models.md#make-a-short-local-video). In **Text to video**, enter a short prompt such as `A paper lantern sways on a porch, steady camera, warm evening light.`
2. Choose **Local video**. OpenKrea checks the computer and model files. If it offers a download, review the size before starting it. Use **Check again** after fixing any setup problems.
3. Choose **Shape** and **Seconds**. Try **16:9** and **3** for a first pass. Leave **Seed** blank for a random starting value. Keep the resulting number to compare prompt changes.
4. Choose **Generate**. You can close the panel and return to **Local video** in the same session to check progress. Use **Stop** to request cancellation.
5. Play the result, then select **Save to Files**, **Download MP4** or **Edit video** to open [Video Editor](video-editor.md).

**Choose image** adds an optional reference. For a specific opening shot, select **Use the picture as the first frame** when available. You can also add **Middle** and **End** pictures on supported setups. Check the crop and set **Middle picture time (s)** before generating.

If you see **Sound**, open **Soundtrack** and choose **Audio from this device** or **Read my script aloud**. Leave it on **Silent** for a picture-only export.

## Other ways to make a clip

**Paid Wan draft** opens a separate Wan 2.2 form. [Connect a fal key](../api-keys.md), review the prompt and select **Review request**. Confirming sends the request to fal and may incur charges. Use **Check status** to retrieve the result.

For a camera move across a still without a model, choose **Animate stills** to open [Video](video.md).

[Open Text to video](https://imagine-art.github.io/OpenKrea/#film) · [All tools](README.md)
