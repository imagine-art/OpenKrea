# Video

Turn a set of still pictures into a short film with camera moves, captions and sound in your browser.

1. Choose **Try example** to open the three shots in *Across the valley*. Use **Replace image** on any shot to bring in your own picture.
2. Select the first thumbnail. Set **Camera** to **Push in**, **Duration** to 4 seconds and **Transition** to **Dissolve**. Type `Into the valley` in **Caption**. The transition leads into the next shot.
3. Choose **End** and adjust **Zoom**, **Horizontal** and **Vertical** to finish on a detail. Use **Start** to check the opening crop. Press **Play** to see the move.
4. Use **+ Add shot** or **Upload** to add pictures, then **Earlier** or **Later** to reorder them. Expand **Sound** to add up to two tracks. Check **Include audio in video** if you want to hear the mix in the export.
5. Choose a frame ratio, resolution and format. Try **16:9**, **720p** and **WebM**. Select **Render video**, then **Download**, **Save video** for a copy in [Files](files.md) or **Edit clip** to trim it in [Video Editor](video-editor.md).

## Timed captions with SRT

Expand **Captions** under the shots to add timed lines that can cross a cut. Choose **Add caption** to start a line at the playhead, or choose **Import SRT** to load a UTF-8 SRT file up to 1 MB. Each line lists its start time, end time and text. Edit the times or text in the list. Changes use the same **Undo** and **Redo** buttons as other sequence edits, and **Save project** keeps them with the sequence.

**Download SRT** saves the current lines as an SRT file. A line can stay on screen across a cut or over a dissolve. The preview and exported video draw the same active lines at the same times. If the current per-shot **Caption** field is set and a timed line is active, the timed line is shown instead for that moment.

Import and timing edits check every line. A line must end after it starts, have text and stay inside the movie. If a file has a bad cue, the message names the cue to check and the current captions do not change. If a later shot change makes a line fall outside the movie, fix the line before rendering or downloading the SRT.

## Keep the sequence editable

**Save project** stores each sequence in this browser. Use **Open saved project** on the Video start screen to return to one or delete it. **Continue draft** returns to the sequence in the current tab.

To start fresh, choose **Create sequence** and pick a starting image. A sequence holds up to 16 shots of 1–10 seconds each. Keep the total at 90 seconds or less to render. MP4 and WebM export at 24 frames per second and require browser support for the chosen format.

For motion within the scene, see [Animate a photo](animate.md). **Draft AI video** opens a separate paid form for the selected shot.

[Open Video](https://imagine-art.github.io/OpenKrea/#video) · [All tools](README.md)
