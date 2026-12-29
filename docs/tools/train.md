# Train LoRA

Prepare examples of a visual style in your browser and optionally train a reusable FLUX style model through fal.

## Prepare the images

1. Choose **Train new LoRA**. Select 3–30 PNG, JPEG or WebP images totaling up to 10 MB. Use pictures you have permission to train on.
2. Pick examples with varied subjects and consistent treatment. For a block print style, try your own prints of a pear, a kettle and a bicycle.
3. Choose **Export dataset ZIP** to download the selected pictures as `training.zip`. This step runs in the browser and needs no key.

## Submit a paid training job

1. [Connect a fal key](../api-keys.md) using **Set up fal**. Choose a distinctive **Trigger word**, such as `INK_BLOCK`. Use 2–32 letters, digits or underscores.
2. Choose 500, 1,000 or 1,500 **Training steps**. Confirm your rights to the selected images. Changing the selection clears this confirmation.
3. Choose **Review request**. Confirm only when ready to upload the dataset and settings to fal and pay for training.
4. Under **Recent jobs**, use **Check status**. When the weights are ready, choose **Generate with this LoRA** to [try the style](style.md). Generation is a separate paid request.

Keep the request ID and save the weights from **Open provider result** while the link works. Job history stays in the current browser.

[Open Train LoRA](https://imagine-art.github.io/OpenKrea/#train) · [All tools](README.md)
