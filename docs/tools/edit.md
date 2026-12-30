# Edit

Crop a photo for a portrait post and add a warm highlight without changing the original.

Photo Editor accepts standard local .cube 3D LUT files. The selected grade is interpolated in the browser with adjustable intensity, and the source image is never uploaded.

1. Choose **Upload** or **Select asset**, or use the example. In **Layers**, add text or edit individual layers. Choose **Finishing** to adjust the whole picture and set **Crop** to **4:5**.
2. Open **Crop and extend**. Use **Zoom**, **Horizontal focus** and **Vertical focus** to position the subject.
3. In **Lights**, choose **Place key on image** and drag over one side of the subject. Pick a warm color, then adjust **Key intensity** and **Spread**.
4. Drag **Compare** to see the cropped original. Use **Undo** or the reset arrow beside a slider to try a different look.
5. Choose **Save edits** to keep an editable project in this browser. **Resume edits** opens it later, or lists every saved picture when there are several. Use **Download PNG** or **Save to Files** for a flat copy up to 4096 pixels on the long edge.

## Add space around the photo

In **Crop and extend**, raise **Top** to make room for a headline. The browser mirrors the edge into the extra space. To replace that reflection, [connect ComfyUI](../local-models.md), open **Redraw locally**, describe the background and choose **Generate border**. The inner crop stays protected.

Without an extension, **Redraw picture** can change the entire image. Changing the framing clears the generated layer. **Undo** restores it while the editor is open. For a smaller change, try [Change region](retouch.md).

[Open Edit](https://imagine-art.github.io/OpenKrea/#edit) · [All tools](README.md)
