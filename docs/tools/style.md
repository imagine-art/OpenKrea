# Generate with LoRA

Use the weights from a completed FLUX training job to apply its style to a new prompt.

1. [Connect fal](../api-keys.md). In [Train LoRA](train.md), choose **Generate with this LoRA** on a completed job. The form fills in the weights link and starts the prompt with the trigger word.
2. Keep your trigger word and describe a new subject. For a model trained with `INK_BLOCK`, try `INK_BLOCK a rowboat beside tall reeds, two dark ink colors on cream paper`.
3. Choose **Review request**. Confirm the paid request to send the prompt and weights link to fal.
4. In **Recent jobs**, select **Check status**. When the image appears, choose **Save to Files**. If your browser cannot save the image directly, use **Open provider result** and download it there.

You can also start with **Create new** and enter an HTTPS link from `fal.media` or one of its subdomains under **LoRA weights**. Use the weights link from the training result. The training ZIP contains the source images.

[Open Generate with LoRA](https://imagine-art.github.io/OpenKrea/#style) · [All tools](README.md)
