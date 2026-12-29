# Enhancer

Enlarge a still image and compare two ways of bringing out detail in the browser.

1. Choose **Upload** or **Select asset**. Try an 800 × 600 product photo with lettering you can inspect. Uploads support PNG, JPEG and WebP up to 25 MB.
2. Set **Scale** to **2×** for a 1600 × 1200 result. Adjust **Sharpness**, then drag **Compare** across the lettering to check the edges.
3. Choose **AI upscale 2×** to try the bundled neural model. It runs in your browser on images up to 2048 pixels per side and discards transparency. Choose **Use conventional resize** to return to the scale controls.
4. Check the dimensions below the sliders. Choose **Download PNG** or **Save to Files**. Output is capped at 4096 pixels on the long edge, even at **4×**.

## Generate new detail

With [ComfyUI connected](../local-models.md), open **Creative details · ComfyUI**, enter a description such as `fine woven linen texture` and choose **Generate details**. Check small features carefully because the model can change them.

Increase **Resemblance** to show more of the original or choose **Clear details** to remove the generated layer. **Match color** adjusts the layer toward the source colors. **AI strength** applies to the next generation.

[Open Enhancer](https://imagine-art.github.io/OpenKrea/#enhancer) · [All tools](README.md)
