# Creative agent

Write a brief in English, revise it in a chat and turn the reply into an image or video draft.

1. Choose **+ New chat**. Select **Film → Camera moves** or try `Describe one slow camera move from reeds to a mountain lake at sunrise. Keep it to two sentences.`
2. Select **Local · 367 MB**. Use **+** to change the draft length or add a picture. SmolLM2 uses the picture’s colors and orientation. Describe any objects you want to include.
3. Choose **Send** and, when prompted, **Use local writer**. The first use can download 367 MB. The writer processes your typed request in the browser. If you use dictation, your browser may send audio to its speech service.
4. Check the reply and ask for a revision, such as `Start closer to the water.` Choose **Use in Image** to open an [image draft](image.md) or **Use in Video** to open the [paid Wan draft](film.md). Review the text before generating.

## Review a workflow

Open **Assistant tools and context → Plan** and choose **Try a pixel icon**. Change the brief, select **Quick · match words to tools** and choose **Review plan**. Check the proposed actions and any model downloads. Approve the steps you want, then select **Run approved steps**. To start from an account preview, see [Connections](connections.md).

## Use a local vision model

After [setting up Ollama and the runner](../local-models.md#connect-ollama), select **Connect Ollama**, choose an installed vision model and attach a picture. Ollama receives up to 15 recent messages and the current picture as a JPEG up to 640 px on the long side. Attach the picture again if you want a later request to inspect it.

The sidebar lists chats saved in this browser. **Clear chat** removes the current conversation.

[Open Creative agent](https://imagine-art.github.io/OpenKrea/#agent) · [All tools](README.md)
