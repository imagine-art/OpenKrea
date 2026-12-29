# Workflow editor

Connect cards to turn an image and a line of text into a reusable captioned picture.

## Build a captioned postcard

1. Open **[Workflows](nodes.md) → Starters → Blank graph**. Add **+ Image input**. Keep the current drawing or select **Choose asset** to pick a picture.
2. Select the **↗** on **Image input**, then **Add Caption**. This connects the picture to the first input on the new card.
3. Choose **+ Text** and type `A morning above the clouds`. From that card’s **↗** menu, choose the available **Caption** input. Set **Position** to **Bottom**.
4. Use the **Caption** arrow to **Add Image output**. Choose **Fit** to see all four cards, then **Run graph**.
5. Name the project and choose **Save graph**. Choose **Save image** on the output to keep the finished postcard in [Files](files.md).

You can also drag from a card’s right port to a matching left port. Each input takes one wire. Each output can feed up to eight inputs. Select a wire and press **Delete** to disconnect it. Use **Select** to group cards or attach a note.

## Add another output

Reopen the saved graph from **Workflows → My graphs**. Use the arrow on **Image input** to add a second branch with **Camera clip**, then **Video output**. **Run graph** now makes a picture and a short moving shot.

For narration, insert **Set soundtrack** before **Video output** and connect **Text → Speech** to its audio input. The [speech model](speech.md) may download 124 MB on first use.

## Save or recover a run

**Stop** interrupts a run. Choose **Resume** or **Retry failed step** after fixing a problem. Unchanged steps can reuse results while the graph stays open. A submitted model request can still finish. Each new [hosted image](../api-keys.md) requires separate approval.

**Save graph** keeps the editable layout and inputs in this browser. **Restore** opens the last saved graph. To make a form for fresh inputs, choose **App form**, then [save an app version](apps.md).

Select **Keep undo history** before saving to retain earlier edits and removed media in this browser. **Project file → Download ZIP** packages the steps, input media, settings and notes without that history. Save edits before **Open ZIP** replaces the current graph.

In a team [Workspace](workspace.md), **Share with team** lets you post a revision and review comments. Check the inputs and notes before sharing.

[Open Workflow editor](https://imagine-art.github.io/OpenKrea/#graph) · [All tools](README.md)
