# Image

Generate a pixel icon from a short description or use a reference picture to guide a larger image.

## Make a pixel icon in your browser

1. Open **Choose model**, select **Choose a model** and pick **Mini Pixel Art**. Select **Use Mini Pixel Art**.
2. Enter `a red apple with a green leaf` and press **Enter**. This model uses the first 12 English words. The first run may download up to 36 MB. Your prompt stays in the browser.
3. Find the 16 × 16 PNG in the session and in [Files](files.md). Use the download icon on the picture to keep a copy.

## Start from a sketch

1. [Connect a local image model](../local-models.md). Choose **Image prompt** and select your [Realtime](realtime.md) canvas, a saved picture or an example.
2. Set the aspect ratio. If you add a second picture, use **Blend** to adjust how much of it appears in the center crop. Click the mixed thumbnail to download the reference or choose **Edit mix**.
3. Enter `a red apple on a kitchen windowsill` and try **Watercolor**. The words added by the style appear below the prompt. Increase **Redraw** to allow larger changes to the sketch.
4. Open **Seed and variations** with the sliders button. Choose up to four variations. Leave **Seed** blank for a random start. With Z-Image Turbo, **Detail** lets you choose 512, 768 or 1024 pixels on the long edge. Select the up arrow to generate.

**New session** groups related prompts together. **Reuse prompt** restores a draft for editing. **Retry** runs one image again with the matching model and original inputs. **Share settings** downloads a JSON file containing your prompt and controls. After **Load settings**, choose the model and add any references again.

## Other ways to generate

- For a paid text prompt, [connect a provider](../api-keys.md). Remove references first. Each paid request, including a retry, asks for confirmation.
- For paid image guidance, open **Style & regions · paid fal**. In **Guide with**, choose a style and portrait, mix up to ten style pictures or mark regions. Adjust **Influence** where available and choose **Save draft** to return later. Confirm permission for the pictures and anyone shown before **Review paid request**. Follow results under **Guided images**.
- In **Colab**, choose **Download notebook** and **Export image job**. The job includes your prompt and any blended reference. Follow the [private notebook guide](../local-models.md#use-a-private-colab-notebook) to run the job, download the PNG and stop the runtime. Then choose **Import result to Files** in OpenKrea.

[Open Image](https://imagine-art.github.io/OpenKrea/#image) · [All tools](README.md)
