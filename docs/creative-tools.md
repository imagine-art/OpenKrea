# OpenKrea creative tools

[Manual](README.md) · [Individual tool guides](tools/README.md) · [Examples](../examples/README.md)

Use **More** or search by tool name. The [screen registry](../src/tools/index.js) selects each view by hash. The [tool contract](tool-modules.md) describes replacements. The lockfiles pin upstream packages. [Third-party notices](../public/third-party-notices.txt) include licenses and the local model attribution.

## On this device

| Screen | Implementation and behavior |
| --- | --- |
| Realtime | Camera and Share screen replace the drawing temporarily and feed the main preview. Browser print filters process frames on your device. **Add frame** stops capture and inserts the unfiltered still on the [Konva](https://github.com/konvajs/konva) canvas. **Use on canvas** places the output instead. No microphone is requested. |
| Enhancer | **AI upscale 2×** loads the [UpscalerJS](https://github.com/thekevinscott/upscaler) RDN model and [TensorFlow.js](https://github.com/tensorflow/tfjs) only when used. The model works on RGB inputs up to 2048 px per side in overlapping tiles. Transparent pixels lose alpha. CPU fallback may take time. |
| Freeform nodes | [Drawflow](https://github.com/jerosoler/Drawflow) supports dragging, connecting, zooming and deleting. Use the right port of one card and the left port of another. Select a wire and press Delete to disconnect. Mix two inputs with Blend. Each branch caches unchanged intermediate images. Save named graphs with their 1024 px inputs to IndexedDB. Projects, Apps, Examples and Templates are available on the Nodes overview. |
| 3D relief | [Three.js](https://github.com/mrdoob/three.js) creates an open surface from image brightness. Orbit in WebGL, adjust depth and material, then save a still or export GLB, FBX, OBJ, PLY or STL. Without WebGL, use mesh export and the source preview. The surface has no closed back. |
| Vectorize | [ImageTracer](https://github.com/jankovicsandras/imagetracerjs) quantizes and traces an image with a working edge up to 768 px. Download editable SVG or save a raster preview. |
| Audio | [WaveSurfer](https://github.com/katspaugh/wavesurfer.js) decodes supported files up to 40 MB. Choose a time interval, level and optional short fades. Preview and export 44.1 kHz WAV with up to two channels. |
| Files | Name collections, filter by title or favorites and export the visible selection. [fflate](https://github.com/101arrowz/fflate) bundles media and index.json locally. Review the index and files before sharing. |

## Make a 3D relief

Open **3D relief**, upload a PNG, JPEG or WebP, or choose a picture from Files. The comparison starts with your current drawing. Drag the divider or choose **3D relief ↻** to orbit the surface with a finger or mouse. Pinch or scroll to zoom. The controls below the preview change material and depth. A negative depth raises darker areas.

The geometry contains 32,768 triangles sampled from brightness. It is an open surface, so it needs a back and sides before a watertight print. Thin details can disappear at the 129 × 129 sample grid. **Save view to Files** captures the current camera view as a PNG when WebGL is available. Without WebGL, the original picture and file exports remain available.

Choose GLB to keep the texture, or use the binary [FBX exporter](https://github.com/Comfy-Org/fbx-exporter-three). STL, PLY and OBJ here carry geometry. Wireframe is a display setting. You can also connect an image to **+ Media → 3D relief** in a workflow and choose a file format there.

A text description opens Image as a draft. After generating, go to Files and select **3D** on the picture. **TRELLIS** is a separate paid service for reconstructing a full mesh from a picture. Open **Image to 3D** and choose a picture to compare the local relief. **Review TRELLIS · Paid** opens the form with your picture. **Compare local relief** takes it back. Only confirming the paid request sends the picture. Use **Review recent TRELLIS jobs** on the mesh page to check a saved request ID or open its result.

## Trace an image

Open **Vectorize**, drag the example slider, then upload a PNG, JPEG or WebP up to 25 MB or choose from Files. The current drawing is the starting example. **Show original** lets you compare the result against your picture. Tracing runs in a separate browser worker on an image scaled to at most 768 px along its longest edge. A small logo or drawing with clear edges works best.

- **Color** simplifies a design to a palette of 4–32 colors. **Smooth curves** filters small edges and rounds corners.
- **Black and white** turns a drawing into ink. Raise the threshold to include lighter marks, or turn on **Remove white paper** for a transparent background. **Detail** controls which small shapes to retain.
- **Download SVG** saves scalable paths with the traced dimensions and a viewBox. **Save PNG to Files** and **Open PNG in Edit** use the latest completed trace at 1×, 2× or 4×. These controls stay disabled during a new trace. PNG exports are raster copies. Keep the SVG for future vector edits.

## Cut out a subject

In **Subject cutout**, try the example, upload a PNG, JPEG or WebP (up to 25 MB), or choose an image from Files. For best results, use a plain backdrop with room around your subject. [Magic Wand](https://github.com/Tamersoul/magic-wand-js) finds areas of similar color connected to the edges. A white detail completely enclosed by a darker object stays in the picture. If nearly the entire picture matches, the tool keeps it intact.

Change tolerance to select a wider or narrower range of colors. Use **Erase** and **Restore** to brush over the mask. Undo and redo keep the last ten steps. Soften the edge, leave it transparent or try a solid color or another photo behind it. Download a PNG or save a separate copy in Files. The longest edge is limited to 2048 px. This work stays in the browser. The optional paid model opens a separate form.

For busier backgrounds, choose **Find subject**. [U²-NetP](https://huggingface.co/nfa04/u2netp-onnx) looks for a main subject at 320 × 320 px, then applies the soft selection at the current edit size. It can miss thin edges or parts of a group. Use the correction brush to refine them. **Stop** leaves the previous mask intact, and **Undo** reverses a completed selection.

The [worker](../src/local/subject-worker.js) runs ONNX Runtime Web on the CPU. It checks the size and SHA-256 of the 4.6 MB model. If a verified browser copy or a local launcher file is unavailable, the first explicit use can fetch the pinned model from Hugging Face. Your photo stays on your device. The local launcher can read the same file at `models/u2net/u2netp.onnx` under the ComfyUI folder. The Apache-2.0 [U²-Net](https://github.com/xuebinqin/U-2-Net) and MIT [rembg](https://github.com/danielgatis/rembg) credits ship with the app.

On the workflow canvas, **Media → Find subject** has a trim control. Positive values tighten the boundary. Negative values retain more of the edge. The model waits for **Run graph** or **Run app**.

In the [Poppies example](runs/subject/output.png), a little light background remains between the stems. Select those gaps with the wand to make them transparent.

For a model-free workflow, choose **Media → Cutout**, connect an image and adjust tolerance. The card uses the same edge selection and produces a transparent image.

## Organize a workflow

Open **Workflows → Edit this graph**. Drag between matching ports or use a card’s arrow to connect an available input or add a compatible step. Blue ports carry images. Purple ports carry text. Each input takes one wire and each output feeds up to eight inputs. For a captioned picture, connect **Image input** and **Text** to **Caption**, choose the caption position and connect **Image output**. The text is limited to 180 characters.

Use **Pan** to drag the canvas. Zoom with the wheel or the plus and minus buttons. With **Select** active, tap cards or drag a rectangle across them. Shift-click or drag with Control or Command to start selecting from Pan mode. Hold Space to pan while selecting. **Group** makes cards move together. Drag a card into a group to join. Alt-drag a member out to release it. Select a member and choose **Ungroup** to release them all. A **Section** outlines a set of steps and **Note** attaches a reminder. To replace a label, select its cards and enter the new text. **Clear labels** removes the selected notes and sections. **Done selecting** or Escape returns to editing.

**Save graph** retains the arrangement in this browser. **Save as app** leaves out notes, groups and source images. Text cards and generation prompts are part of the app. Review them before sharing. Drag selection uses [Viselect](https://github.com/simonwep/viselect), and [Drawflow](https://github.com/jerosoler/Drawflow) manages the cards and wires.

### Design an app form

1. In a connected graph, open **App form**. Rename each field, add instructions and choose its default. Turn off **Show in app** to fix a control at its default. Hidden settings still appear in the app’s JSON file.
2. Mark fields as required. Empty optional fields use their defaults. For an optional or hidden upload, choose a sample from the built-in gallery. The designer has no access to private project pictures as defaults.
3. Reorder inputs and outputs with the grip or arrow buttons. The grip uses [SortableJS](https://github.com/SortableJS/Sortable). Hide unwanted results while leaving at least one visible. Hidden outputs still run, including any paid steps on those branches.
4. Choose **Apply form**, then **Save graph** to keep the editable project. **Save as app** creates a locked version. Without a custom form the app shows its standard image and prompt inputs.

In **Apps**, choose a version, change the values and select **Run app**. The saved version keeps its original values. **Edit a copy** opens a new project. To create the next version of an existing app, open its original project from Workflows and choose **Save as app** again. Deleting a version retires its number.

**Export app** saves the workflow, prompts and form definitions. **Import app** checks the graph, field names, permitted controls and defaults before opening a separate copy. It does not run the app. Keep app JSON files under 64,000 bytes. Check exported prompts and descriptions for private information before sharing.

Click **Sort apps** to cycle through creation date, name and version. Open **Run history** for the selected version’s last 30 attempts in this browser. Each entry records the time, duration, outcome and number of results. Sort by time or duration. **Clear history** keeps saved media in Files.

## Choosing a model or creative brief

In **Image**, open **Choose model**. **Use the best model for my computer** checks for [Z-Image Turbo](https://huggingface.co/Comfy-Org/Z-Image-Turbo). The local app selects this free model when it is installed and fits the computer. Otherwise it can offer a 12.2 GB download. Choose **Download** to start and leave the app open for verification. The web studio starts with free browser filters for drawing and preview. These do not generate images from a prompt. **Open Colab options** starts the notebook handoff. **Get the local app** opens [the release downloads](https://github.com/imagine-art/OpenKrea/releases/latest). [Connect ComfyUI](local-models.md#connect-comfyui).

Select **Choose a model** to pick a specific image model. **Check again** refreshes the local app after starting ComfyUI. For the restricted manual choices SDXL Base and Stable Diffusion 1.5, **Review download** shows the size and terms. Choosing a different model clears consent. Downloading a checkpoint and sending a paid generation both require explicit approval. **Advanced** holds the manual pairing controls, device information, checkpoint files and provider details.

For a paid provider, [connect your key](api-keys.md) through the launcher or the standalone runner. Open **Choose a model** and review the selected service and cost warning. Selecting a model only changes the draft. Keep credentials out of the browser.

Open **Home** and filter the 16 model choices by name, use or provider. Cards lead to the matching setup panel or tool. SDXL and Stable Diffusion 1.5 select the requested checkpoint when it is installed. Check the displayed selection before applying it. A card never starts a download or a provider job. The pictures are bundled examples. In **Video**, the model button offers local camera motion, local Wan and four paid video forms. All paid submissions require review.

On a phone, open the upper-left menu for **Model setup**. Use the bottom bar to switch among Home, Video, Image, Agent and More. Pick one of ten **Briefs for your next shoot** templates or enter a desktop Home brief. Review the brief in Agent and choose a local writer. **Use in Image** and **Use in Video** transfer up to 2,000 characters of the last reply as editable drafts.

## Writing with Agent

Open **Agent**, choose a template or type a request. From **Image**, open the sliders and choose **Draft with Agent** to bring your current prompt. Review it and press the arrow. **Use local writer** runs [SmolLM2-360M-Instruct Q8](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct/tree/a10cc1512eabd3dde888204e902eca88bddb4951). First use can download 367 MB from Hugging Face. The launcher uses already installed files when available. File checks cover size and SHA-256. The brief stays on your device. **Stop** cancels the worker and keeps your request for retry.

Use **+** for a picture or a draft length. The small English writer sees image dimensions as a framing hint and a sampled color palette. It cannot identify objects. Check the output for invented details. **Use in Image** sends the last reply and attached reference into the composer. Review the draft there. A separate click is needed to generate. **Use in Video** sends the text to the video form.

The microphone button asks before starting browser dictation. Your browser may send audio to its own recognition service. Decline and type instead to keep the brief local.

**New chat** starts an independent thread. The sidebar lists saved conversations. **Clear chat** deletes the current thread from browser storage. Uploaded originals also appear in Files. SmolLM2 sees up to 15 recent messages with a short history capped at 2,200 characters and a 6,000-byte total input budget. The [worker](../src/local/writer/worker.js) uses the SHA-checked browser distribution of [Transformers.js 4.3.2](https://github.com/huggingface/transformers.js), the existing ONNX Runtime Web and the model’s Apache-2.0 export.

## Motion Studio

Open **Motion → Open Motion Studio** or the [direct link](https://imagine-art.github.io/OpenKrea/#motion-studio). **Motion** on a picture in Files opens that picture as a background. In the quick Motion editor, **Edit keyframes** carries the source picture, headline, headline color, tagline and duration into the layered editor. The quick editor’s crop, camera move and color filters stay behind.

1. Choose **High country**, **Studio drop** or **Orbit**. The templates are independent local designs. Picking one replaces the working timeline. Use **Undo** to go back.
2. Select an object on the canvas or its row below the preview. Add a title, circle, bar, saved asset or uploaded picture. **Raise** moves the selection toward the front. **Lower** moves it behind another layer. Change text, fill and photo content for the entire layer.
3. Drag the playhead or click a track. Drag a visible layer on the canvas, or change horizontal position, vertical position, scale, rotation or opacity. Each edit adds a key at the current time or updates an existing one. **+ Key** captures the current values. Click a diamond to jump there. **Remove key** leaves at least one per layer. The selected easing curve applies from the current key to the next.
4. **Play** previews the timeline. Zoom ranges from 50% to 200%. Click the percentage to fit the canvas. Zoom changes only the workspace. Choose a landscape, portrait or square aspect and a duration of 1–12 seconds. Changing duration stretches the entire timeline. On a phone, scroll below the timeline for layer and canvas settings.
5. **Save project** updates the open Motion Studio project in this browser. A template or imported file becomes a separate project. **Open saved** restores the only one or lists all of them. To move a version elsewhere, use **Export → Export keyframes (JSON)** and **Import**. The `openkrea-motion/1` file includes uploaded pictures, text and the whole audio recording, including parts trimmed out of the video. Review it before sharing. Bundled pictures use local asset paths. Imported projects accept these paths and embedded PNG, JPEG or WebP data. Remote image addresses are rejected.
6. **Save frame to Files** keeps a still at the current time. **Export** can also download this PNG or a ZIP containing a composite PNG for every distinct key time. For video, choose 360, 720 or 1080 pixels on the short edge, select MP4 or WebM and press **Render video**. You can cancel, download the clip, save it in **Files → Videos** or pass it to **Video Editor**.

Limits are eight layers, 24 keys per layer, 24 undo snapshots and 16 MB per imported or exported project. Uploaded images are sampled to at most 1,440 px on their long edge. The ZIP supports up to 30 distinct times and 100 MB of PNGs. Video exports run at 24 fps. WebCodecs support for H.264, VP9, AAC and Opus varies by browser and hardware. The editor animates flat layers. It has no physics simulation, rigging, generative interpolation, Claude integration, shared template service or server render queue.

The [engine](../src/tools/motion-engine.js) uses [Tween.js](https://github.com/tweenjs/tween.js) for position and appearance between keys. [The export module](../src/tools/media-export.js) writes video and [fflate](https://github.com/101arrowz/fflate) packages PNGs locally. See [module replacement](tool-modules.md#motion-studio).

### Motion templates and assistant handoff

In **Motion**, move the pointer over a template to scrub a preview. Choose the template to open it in Motion Studio. **Templates → Save as template** stores a reusable copy under the current project name. Saved templates appear on the Motion screen and in the searchable library. The library holds up to 40 templates in this browser. **Download** saves one template as JSON. **Export library** saves the complete collection for **Import templates** on another device.

**Edit with another assistant** prepares an editable JSON file for a tool of your choice. Enter the change you want and choose **Download handoff**. Review the file before sharing it. It contains the project name, visible layer text, timing, colors, keyframes and your request. Photo and audio data stay local. Ask your assistant for the revised JSON. Open **Review edited file**, inspect the proposed titles and duration, then **Apply edits**. Undo restores the previous version.

An edited file cannot supply images, links as picture sources, audio or scripts. It reuses your current photos in layer order. New photo slots use a bundled example. A project with audio must keep its current duration. The local interchange has no account, hosted library or automatic assistant connection.

### Recording and syncing audio

1. **Add audio** imports a browser-decodable recording of 0.01–45 seconds, up to 40 MB. To trim a longer source, first select a range in **Audio**, then choose **Use in Motion Studio**. **Record** asks for microphone access only when clicked. Stop and use a take, discard it or wait for the automatic stop at 30 seconds. A new track replaces the previous one. Undo can restore it.
2. **In** and **Out** select seconds in the source recording. **Offset** sets when the sound starts in the video. The waveform shows the video timeline, including silence. Clips extending beyond the video end are cut there. Shortening the video resets an out-of-range offset to zero. Set volume between 0% and 200%. High levels may clip.
3. Click the waveform to seek and choose **Play** to check sound against the animation. **Mix WAV** exports the timed audio alone. Video export defaults to **Include audio** for an attached track. WebM uses Opus and MP4 uses AAC. If a browser lacks the selected encoder, switch format or explicitly uncheck **Include audio**. The project retains the original track.
4. The editor uses one mono or stereo PCM track at 48 kHz. Projects without sound remain compatible. Audio stays on this device. JSON contains the full attached recording, even for a muted video. To share a project without it, use **Remove audio** before exporting JSON.

[WaveSurfer.js](https://github.com/katspaugh/wavesurfer.js) displays the mix. Web Audio drives live playback. WebCodecs encodes the track as Opus or AAC.

## Local video

1. Open **Video** or **Text to video** in the local app. Enter a movement prompt and choose **Local video**. The model menu also offers [Wan 2.1 VACE 1.3B](https://huggingface.co/Wan-AI/Wan2.1-VACE-1.3B) under Apache 2.0.
2. The app checks the local video service, memory and disk. A compatible computer offers **Download 4.5 GB** for the compact pack when the service supports it or **Download 11.3 GB** for the standard pack. An installed standard pack stays selected. Keep the app open during the download. Choose **Check again** if setup stops.
3. Choose 3, 4 or 5 seconds. Landscape produces 512 × 288, portrait 288 × 512 and square 384 × 384. A blank seed picks a random value. Describe the subject’s action. Under **Advanced**, adjust sampling steps, prompt guidance and details to avoid.
4. When supported, choose pictures for the start, middle or end. Position the middle picture in quarter-second increments. Each timed picture is cropped to the selected shape. A single reference can also guide a scene without locking its first frame on the standard pack.
5. Open **Sound** to select a recording or make a local English voiceover with Kokoro. Play the preview to check where a long recording cuts off. Leave **Silent** selected to omit audio.
6. **Generate** sends the clip to the local service. **Stop** targets that clip. Reopen the panel in the same tab and launcher session to resume checking a job after a reload. The tab remembers only the active job identifier across reloads. Save completed clips in **Files** before leaving the session.
7. Preview the result, download the MP4, choose **Save to Files** or open **Edit video**. The separate **Paid Wan draft** button opens a hosted form with its own review.

Compare the setup on [desktop](runs/local-video/inspect-1440.png) and [phone](runs/local-video/inspect-390.png). For model files, hardware requirements and the optional compact pack, see [Wan setup](../runtime/workflows/VIDEO.md).

**Text to video** starts with the local model. **Paid Wan draft** copies your current text into a separate review form and shows recent fal jobs. **Local video draft** brings the edited text back without sending it. A model chosen explicitly in the paid catalog opens its own form.

### Start from a picture

Open **Animate a photo** to compare a still with a browser camera move. Drop a picture onto the preview, select an upload or choose a picture from Files. Drag the divider, pause the preview and try a direction. The preview moves across a crop of your picture.

- **Camera · Browser** opens the chosen move in an editable sequence. You can change the timing and add a soundtrack before export.
- **Wan 2.1 · Local** opens local video with a copy of the selected picture as a reference. Review the movement prompt, size and duration before choosing Generate.
- **Wan 2.2 · Paid** opens the separate fal review form. To return with the current image and prompt, choose **Try local video**. **Review saved fal jobs** reopens the request history in this browser.

## Video sequences

1. Choose **Video → Create sequence**, **Try example**, or **Photo boards → Make video**. The sequence takes the first 16 available images in board order. **Start sequence** in Video Editor captures the current graded frame. **Build sequence** in Motion and Video starts from the original still.
2. Add, upload, duplicate, replace or reorder up to 16 pictures. A shot lasts 1–10 seconds. Choose a camera preset, or adjust **Start** and **End** zoom and crop position. Pan controls move only when the image extends past the crop. Add an optional caption. A cut, half-second wipe or dissolve leads into the next shot.
3. Play or scrub the preview. Choose 16:9, 9:16 or 1:1 and a short edge of 360, 720 or 1080 px. **Save project** stores an editable project in this browser. Saving again updates that project, and every new sequence gets its own. **Continue draft** resumes edits within the current tab. **Open saved project** restores persisted shots after a reload.
4. Open **Sound** to add up to two tracks on [desktop](screens/preview/sequence-1440.jpg) or [phone](screens/preview/sequence-390.jpg). Each accepts up to 45 seconds and 40 MB. **Record** requests microphone access for a take of up to 30 seconds. Adjust the start, end, offset in the sequence and volume separately. Audio beyond the last frame is cut. Lower both volumes if you hear distortion. Click the waveform to seek. **Download mix WAV** saves both tracks together. **Save project** includes the recordings.
5. **Render video** encodes up to 90 seconds at 24 fps using browser WebCodecs. Choose WebM or MP4 according to codec availability. **Include audio in video** controls playback and the video soundtrack. Uncheck it for a silent export. Cancel, download, save to Files or open the result in Video Editor.
6. For a generative alternative, **Draft AI video** opens one selected picture in the Wan form with the caption, camera preset, aspect ratio and nearest supported duration. Review these before any paid request. Custom coordinates, transitions and other shots stay in the browser. Local playback moves a crop across still images. It cannot generate subject motion or continue motion from a clip.

## Edit and compare video frames

Open **Video Editor** or **Video Enhancer**. Drag a clip onto the page or choose **Upload**. **Select asset** lists videos you saved on this device and the last draft for this tool. The source menu also links to Video and the other editor.

1. Play the clip. Use the arrows to step by 1/24 second. Set the in and out points on the timeline, or type times in the Clip panel. You can crop, resize, change brightness, contrast and saturation, add a title and mute the track.
2. **Video Enhancer → Frame filters** offers softening, sharpening and grain. These are local frame filters. **Apply filters** bypasses all three when unchecked. Playback can slow down on large frames.
3. Choose **Compare** and drag the divider. The left side shows the original within your chosen crop. The right side includes the edits. **Save frame**, **Edit frame** and **Start sequence** take the whole edited frame, without the divider. Exported video always uses the full edits.
4. **Undo** and **Redo** cover up to 50 changes for the current clip. **Reset** returns to the starting settings. **Save draft** keeps one project per tool in your browser, including the original clip, current position and settings. **Open saved draft** restores it after reload. Replacing a saved draft from another clip asks for confirmation. Deleting the draft leaves previously saved renders in Files.
5. Choose **Render video**, then download or save to Files. Export codec support depends on the browser.

## Creative detail enhancement

In **Enhancer**, choose the **Creative details** model or open the details section after selecting a picture. Write a prompt and set **AI strength** before choosing **Generate details**. This sends a padded, checkpoint-sized image and prompt to local ComfyUI. Apply a checkpoint and click again if prompted. **Resemblance** blends with the original or upscaled source, while **Match color** combines source hue and saturation with generated luminosity. **Clear details** removes this layer. The generated layer may change content and is resized to the editor output. The 4096 px maximum output edge still applies. The separate browser RDN model works without ComfyUI.

## Files

Open **Files** and choose **Upload**, **Upload folder** or drag files into the library. Select up to 200 at a time. Uploads go into IndexedDB in the current browser profile. Available space depends on your browser and disk. **Pause** interrupts processing after staging. Reopen Files and press **Resume** to finish the remaining entries after a reload. Discarding the queue keeps completed imports. Closing before the initial staging transaction finishes may require selecting the original files again.

- PNG, JPEG and WebP images up to 25 MB are available to the image tools. Larger images and other file types stay as attachments. Audio and video previews depend on browser codecs. Unrecognized documents are download-only. If an attachment has lost its bytes, open its preview and choose **Reconnect file**.
- Choose **New folder** and type a folder name. Use a slash for nested folders. Open folders from their cards, navigate back with breadcrumbs and drag files onto a folder. Search includes titles, folders, image settings and tags. The filter menu combines file type and creation date. List or grid selection persists on reload.
- Use Cmd/Ctrl + K to find a file. Select a search result, open its thumbnail or press Space on a focused thumbnail to preview it. The preview includes rename, tags and download. Renaming generated images keeps their original prompt for reuse.
- Check individual items or press Cmd/Ctrl + A inside Files for up to 200 visible items. **Move**, **Share** and **Move to Trash** act on the selection. Open Trash to restore an item. Permanent deletion needs a second confirmation. Rendered clips have a separate video shelf with its own restore controls.
- **Share** opens the operating system share sheet when available. Other browsers download a ZIP containing the selected original file bytes. Any metadata embedded in the original files remains intact. **Export selection ZIP** includes an additional `index.json` with names, tags, folders and saved generation settings. It uses checked items or the current filtered set when none are checked. The ZIP limit is 75 MB.

Your files stay in this browser. Export a copy before clearing site data or changing devices.

<a id="node-editor"></a>

## Workflows

**Edit this graph** opens the freeform graph editor at `#graph`. The three cards in the banner come from your current canvas, the Cyanotype filter and its output. They use the same starter graph and local rendering code as the editor. Change the input or print effect and choose **Save image** on the output to keep the result in Files.

Use the tab addresses below to return directly to a collection. Each tab has a search field, a sort order and filters for the available model types. Reloading or using browser Back restores the tab. A link shares the view, while projects and app versions stay in this browser.

| View | Address | What opens |
| --- | --- | --- |
| My graphs | `#nodes` or `#nodes?tab=projects` | Named local graphs, **New graph** and **Quick filters** |
| Run apps | `#nodes?tab=apps` | Nine starters, saved app versions and a link to the full library at `#apps` |
| Demos | `#nodes?tab=examples` | Two editable graphs with their original bundled photographs. The cards preview the actual filters. |
| Starters | `#nodes?tab=templates` | A blank graph and eleven starting points with labels for free pixel art, ComfyUI and paid image nodes. Image input nodes start with your current canvas. |
| Quick filters | `#nodes?tab=filters` | The linear filter editor. Add or remove effects and select a look for each step. **Save workflow** stores the filter list. **Reset filters** restores the default pair in the editor. **Workflow library** returns to My graphs. |

**Quick filters** reopens the last saved list and starts with the current canvas. Each card previews its effect on the previous image. Use the arrows to move a filter earlier or later. **Save workflow** remembers the order and strength. Older lists reopen at their original 72% strength. Save the processed picture separately with **Save output to Files**.

Choose **Edit in Graph** to carry your input and up to 22 filters into a connected graph. **Save graph** stores that project with its input. **Save as app** packages the filter settings and leaves the input for the next person to choose.

## Pocket icons

1. In **Workflows → Starters**, select **Pocket icons**. The preview is the output of the [recorded local run](runs/workflow/receipt.json). Choose **Prompts** to change the object and seed.
2. Name the project, choose **Save graph** and reopen it in **My graphs**. Press **Run graph**. The first step uses the browser model [Mini Pixel Art](https://huggingface.co/AnticPan/mini-pixel-art) under MIT. It may load 36 MB the first time. It reads the first 12 English words. Use a short description of one object.
3. The graph scales the 16 × 16 output to its square 1024 × 1024 workspace with sharp edges. The next step increases saturation. **Save image** on the output keeps that processed canvas in Files. Use **Image → Choose model → Mini Pixel Art** for the original 16 × 16 PNG.

Open a [16 × 16 bottle](runs/sprite/output.png) or a [1024 × 1024 apple](runs/workflow/output.png) to see the difference in export size. The [worker](../src/local/pixel/worker.js) lists file sizes and checksums. See the [model notice](../public/licenses/mini-pixel-art-notice.txt) for credits.

### Run a starter app

Choose **Workflows → Run apps**, open **Filter workflows**, then choose **Browser effects**. Pick **Cool blue print**, select an asset and choose **Run app**. Save the result in Files or continue in Image or Enhancer. For a reusable version, choose **Edit a copy**, adjust the graph and choose **Save as app**. The version appears under **My apps** on this device. The built-in starters remain available under **Starter apps**.

Starter links such as `#apps?starter=cool-blue-print` open a fresh form. Sharing this address keeps your pictures private. Pocket icons downloads its model only on request. The three ComfyUI starters require a working local image model. The starter list excludes paid providers.

## Make a clip with narration in a graph

In **Workflows**, start a blank graph. Select a card’s arrow to see steps that accept its output. **+ Media** adds a separate branch. Only **Run graph** or **Run app** starts generation.

1. Start with **Image input** or **Text to image**. Add **Resize** and choose 512 × 288. Resize crops from the center. Connect **Print filter** and choose a look. Use **AI upscale** for a 2× RGB result from a source up to 1024 px per side. It discards transparency.
2. Connect **Camera clip** for three seconds of browser camera motion in WebM, up to 1280 px on the long side. For model-generated motion choose **Wan clip** after setting up [local video](#local-video). Connect a **Text** card to its second input. It uses one reference, a movement prompt, a seed and 3–5 seconds. Wide, tall and square inputs give 16∶9, 9∶16 and square outputs.
3. Connect the clip to **Set soundtrack**. Start a separate **Text** card, add **Speech** for [English narration](#free-english-speech) and connect its audio output to the second port of **Set soundtrack**. First use may download 124 MB. For an existing recording choose **+ Media → Audio input** and supply a playable sound up to 40 MB and 45 seconds long.
4. Select WebM or MP4 on **Set soundtrack**. It replaces existing audio, cuts long tracks and pads short ones with silence. Attach **Video output**. Add **Audio output** to the sound branch for a separate WAV.
5. Choose **Run graph**, then preview, download, save to Files or open the output in the matching editor. Encoding depends on browser codecs. Try desktop Chrome and WebM if MP4 fails.

**Save graph** keeps uploaded inputs in this browser. **Save as app** and **Export app** include prompts and settings but exclude uploaded image, video and sound bytes. Anyone using the app supplies fresh media.

## Combine text and image layers

Choose **+ Media** in a workflow or use the arrow on a card to connect a matching input.

- **Split text** extracts a nonempty line or the first or last sentence from a **Text** card. Connect the same text to multiple split cards for separate results. **Join text** combines two inputs in order with a space, comma, dash or new line.
- **Text output** lets you inspect the result as plain text, download a TXT file or transfer it to the Image prompt. You still decide when to generate. The app form exposes these controls even when imported without a custom form.
- **Local writer** turns text into a short English draft with SmolLM2. Review the text before allowing a run. First use can fetch 367 MB of verified model files.
- **Image mask** takes an image first and a mask second. White or black can control which pixels survive, or you can keep or remove the area covered by the second picture’s alpha channel. A mask is resized to the base image. Choose **Alpha keeps** to use a local subject selection.
- **Overlay** draws its second input on top of the first. Fit uses the largest size that fits the picture, Center uses half that size and the four corner settings use 30%. Transparent parts show the underlying image.

## Edit clips in a workflow

Choose **+ Media** on the workflow canvas. Connect a clip from **Video input**, **Camera clip** or **Wan clip**. Video input accepts a playable MP4 or WebM up to 40 MB, 45 seconds and 1920 px on the long side.

- **Trim clip** uses start and end percentages. To keep the last quarter, use 75 and 100. Keep at least one frame.
- **Stitch clips** places the upper input first and lower input second. The first clip sets the aspect ratio. The tool centers the next clip and adds black bars if needed. The combined duration can be up to 45 seconds.
- **Extract frame** takes a still at the start, 25%, 50%, 75% or the end. Connect it to **Image output**, **Cutout** or another image step.
- **Video output** previews, downloads or saves the result in Files. Both editing cards re-encode at 24 fps up to 1280 px on the long side and preserve mono or stereo sound where the browser can decode it. Silent clips remain silent. Use WebM if your browser cannot write an MP4 with sound.

A saved project keeps the private recordings in this browser. An exported app includes the wiring, trim range and controls. It asks for fresh recordings.

## Track and resume a workflow

Choose **Run graph** or **Run app**. Expand the step count to see which steps ran, reused previous work or failed. The panel keeps the last six run summaries while this project or app stays open. Independent branches can finish even if another step fails. Editing a prompt, image or filter recomputes that step and the steps that depend on it.

If one branch fails in a local run, separate branches can still finish. Their numbered outputs stay available in Apps. Save a completed output to Files before retrying or editing the inputs. Retry reuses unchanged steps. A failed branch never displays the image from an earlier run as a new result. A cancelled or failed paid request halts further charges.

**Stop** interrupts the browser request and prevents the next step from starting. An external service may finish a job it already received. Choose **Resume** after stopping or **Retry failed step** after an error. Both reuse unchanged results. Each new paid request needs its own approval.

## Hosted images in workflows

1. Configure your own [provider keys on the local runner](api-keys.md). For a single fal image, open **Node Editor → Templates → Hosted print**. For two independent outputs, choose **Provider comparison**. The comparison starts with Replicate and ImagineArt. Look for the **Paid images** label.
2. Choose **Prompts** to edit all generation settings, including on phones. Each **Hosted image** node accepts a text prompt up to 1,200 characters. Choose FLUX.1 Schnell on fal or Replicate, or ImagineArt 1.5. You can connect the result to filters, blending, a local **AI redraw** or any number of image outputs. For a mixed workflow, select a local ComfyUI checkpoint in Engines.
3. Choose **Run graph**. If setup opens, pair your runner, apply the settings and run again. The studio checks the graph, image inputs and available providers before asking you to pay. The runner reports configured providers. Only a real submission can verify key validity and provider availability.
4. Read the model, provider, request number and prompt in each review. **Send paid request** approves one image. The exact fee is unknown. Only the prompt is sent to the provider. Cancel or press Escape to stop before sending that request. Previous approvals still apply to jobs already submitted.
5. Files receives each successful original and its prompt. Use **Save image** on an output to keep the processed 1024 × 1024 version. If you switch tools, the current request may still complete and reach Files while the page stays open. Later nodes stop. If a request fails or times out, check the provider’s history before retrying.
6. An unchanged provider and prompt reuse the last image for that node while the graph or app stays open. Changing a filter costs no additional request. **New image on next run** clears that node’s cache and requires another review when you run. Reopening the graph or switching app versions also clears the cache.
7. **Save as app** creates a local version. In **Apps**, edit prompts and providers for one run, choose **Run app**, then save, enhance or use its outputs in Image. The exported JSON includes saved prompts and provider identifiers. It excludes input images, cached results, credentials and previous approvals. Review prompt text before sharing.

These nodes support the three listed text-to-image adapters. Paid image references, custom model URLs, per-provider price estimates and automatic retries are unavailable.

## Local generation in workflows

1. Open **Workflows → Starters → Local prompt study** or **Sketch variations**. The first graph sends text through a local checkpoint and applies a browser print effect. The second redraws the current canvas or a chosen asset. **New project** opens a freeform editor with browser nodes.
2. Set the prompt and seed. For **AI redraw**, choose a strength from 5 to 100 percent. Connect every generation node to an output. Choose **Run graph**. Pair ComfyUI and apply a checkpoint if prompted, then run again. There is no provider fallback.
3. Change a downstream filter to reuse cached generated pixels. A changed source, seed, prompt, strength or checkpoint requires another run. The graph workspace uses square 1024 px images. Local inference uses the selected checkpoint budget of 512 or 1024 px. Saving and reopening a project preserves image inputs and settings. Generated pixels must be saved separately via **Save image**.
4. Choose **Save as app**. In Apps, select fresh input pictures and optionally edit prompts and seeds for a single run. Choose **Run app**, then **Save to Files**, **Enhance** or **Use in Image**. Exported app JSON includes prompts and parameters. Review these before sharing. It excludes image inputs, provider credentials and checkpoint files.

Only the two Run actions can initiate generation. Imports, wiring, project saves and app versioning stay local to the browser. Leaving the tool prevents subsequent nodes from running. An already submitted ComfyUI job may finish and retain files.

## Website and HTML brand import

1. In **Ad layouts** (`#ads`) or **Brand kit** (`#ad-studio`), select **Import from website**. Use only a site and brand assets you have permission to use.
2. Enter the final HTTPS URL and click **Read website**. This contacts the destination directly. It can see your network address, browser origin and requested path. OpenKrea omits credentials and referrer, blocks redirects and uses no proxy. Use a public hostname and the standard HTTPS port. The initial HTML response must allow CORS. The hostname check cannot verify DNS resolution.
3. If access fails, save the page as HTML and choose **Import HTML file**. The file stays on your device. Both methods accept up to 2 MB of UTF-8 HTML. A [parse5](https://github.com/inikulin/parse5) worker reads the markup as data. It never runs page scripts or loads linked stylesheets, frames, fonts or images.
4. Review the suggested name, headline, call to action and description. The importer reads HTML metadata, the first heading, common action links and buttons, theme colors and inline hex or RGB styles. Choose an accent from up to six swatches. Dynamic content, external styles, product catalogs and brand analysis are outside this importer.
5. If a logo, icon or social preview is available, inspect the candidate. **Fetch this logo** separately contacts the displayed address, which may belong to a different site. CORS and a 4 MB limit apply. **Use embedded logo** works offline. PNG, JPEG and WebP images are re-encoded as PNG with a maximum edge of 1024 pixels. For local relative paths without a site address or unavailable images, use **Upload logo** instead.
6. Choose **Apply to campaign** to review your editable draft. **Save brand kit** persists the logo, palette, font, text, colors and notes in this browser. The website field records the site origin. Review the description, audience, voice and approved claims yourself. These notes stay out of the single image editor and the campaign ZIP. Choose **Campaign** to see the previews or **Brand details** to return. The product photo is separate. **Single image editor** transfers the current product, brand and copy to `#ads`. Use **Save all to Files** or **Download campaign ZIP** for the three campaign formats.

See a [brand kit imported from the OpenKrea website](runs/brand/website.png).

## Realtime inputs and output

**Draw** keeps the editable project square. Pick a brush with B or an eraser with X. R, C and T draw rectangles, circles and triangles. V selects a layer. Use the folder beside the image button to insert a saved image. Drag objects to move them or use the handles to scale and rotate. The Layers button lets you select obscured objects and reorder them one step at a time.

**Opacity** sets the transparency of a selection or the next stroke or shape. Project downloads preserve each layer, its opacity and its transform. A PNG combines them. The time beside **Live filter** measures from the first queued change until the browser draws the updated canvas, including the animation frame wait. Hardware, filter and scene size affect this reading. **Animate** carries the current preview into an image-to-video draft. Rendering that draft requires a separate provider confirmation.

**Preview only** hides the input and drawing tools. Choose 1:1, 3:2 or 2:3 for the output. The live image uses a center crop. Captured frames start with a 640 × 640 center crop of the camera or shared display. Use **Save to Files**, **Enhance** or PNG export for a still. The output aspect follows the actual preview. Local ComfyUI rounds its dimensions to multiples of eight. Exporting at a larger size resizes an existing generated or captured image.

With paired ComfyUI, **Text only** omits the image and redraw strength. **New seed** changes the seed for the next render. For camera or shared screen input, **Generate** sends one current frame and the prompt to local ComfyUI. **Auto redraw** requests a new frame about 650 ms after the previous job ends. This produces individual images at a rate limited by the GPU. It does not generate continuous video. A source change disables Auto redraw. Stopping, leaving Realtime or changing engines ends capture. ComfyUI may retain input and output files even after stopping. OpenKrea saves live capture results to Files only when requested. Paid image providers remain text-only and require per-request confirmation.

## Image creation and retouching

| Screen | Controls and limits |
| --- | --- |
| Home and Photo boards (`#moodboards`) | Search by title, or choose **Match colors** to compare an 8 × 8 grid of sampled colors. This ranks local Files and 16 bundled examples. It cannot identify objects or search the web. Start from one of six editable collections or choose **Start a board**. Add up to 250 items and reorder them with Earlier or Later. **Add visible images** uses the filtered set until the board is full. **Find colors** samples the board locally. **Use palette in Image** opens a draft with the colors and reference collage. Moving an image into Trash preserves its position until you restore it. Export a PNG sheet, save it to Files or send it to Image. The sheet uses square center crops. Boards in IndexedDB store identifiers, so deleting a source file removes it from board views. |
| Image (`#image`) | Choose a canvas, Files item, example, upload or dropped image as a reference. The optional second image is blended into the first after center cropping to the selected ratio. Click the composite preview to save it or edit it in the browser. Seven style presets add visible words to the prompt. Before you generate, the composer draft stays in the current tab. |
| Change region (`#retouch`) | Paint a selection, draw a rectangle, erase or select all. With **Wand**, hover for a preview and tap to add connected pixels of similar color. A lower tolerance limits the selection. This tool does not identify objects. Use Undo for the last eight selection changes. Apply Blur, Pixelate, Tint or Monochrome. Heal interpolates nearby colors across a marked area and works best on small details against a simple background. It cannot reconstruct missing texture. The working edge is capped at 1536 px. The original and up to seven applied revisions remain available until you change the source or leave. Saving and downloading use the chosen revision without its pink mask. |

### Organize generations

In **Image**, select **New session** to group a project under a name. Each submission adds a row with its prompt and variations. Use the session menu to switch projects and **Rename** to update the current name. A request that finishes while you are in another session stays in the session where you started it.

**Remove row** hides a batch from the session and leaves the originals in Files. Select **Removed rows**, choose **Restore row**, then clear **Removed rows** to see the batch again. The wastebasket on an individual picture moves that file to Trash instead. Sessions, Files and favorites live in this browser profile. Download work before clearing site storage or switching devices.

For images created with this version, **Retry** runs one variation with the same seed, settings and original inputs. Choose the matching model first. A hosted retry always asks before sending the prompt. Hosted services choose their own seeds and results can vary. **Reuse prompt** puts the text and controls back in the composer for editing. Use the heart to favorite an image.

The studio links existing references to their entries in Files. Restore a missing reference from Trash before retrying. Unsaved canvas references are kept with the result in browser storage. New local image jobs also keep the submitted crop in that private record so Retry can send identical PNG bytes even if the browser changes how it scales a picture. Permanently deleting a linked source clears that crop from dependent results. Older jobs rebuild their crop from the original inputs. **Download ZIP** saves only the images in one row. **Share settings** downloads a separate JSON document containing your prompt, model label and controls. Check the text before sharing. The file omits reference pictures, local model filenames and credentials. **Load settings** replaces the current draft and clears attached images. Choose the model, add any references and review the prompt before pressing Generate.

### Edit a picture

In **Edit**, upload an image, choose an asset or work on the example. The original stays intact. **Compare** reveals the cropped source over the preview. Each slider has a reset button. **Undo** and **Redo** keep up to 16 recent control states while this editor is open. **Save edits** stores a project for each picture in this browser, including the source, controls, palette, prompt and current local redraw. **Resume edits** reopens the only one or lists all of them. **Save to Files** or **Download PNG** flattens the preview. The maximum edge is 4096 pixels.

- **Adjustments** changes brightness, contrast, saturation, temperature and hue.
- **Crop and extend** zooms and repositions the crop. Add space on each edge independently. The browser mirrors the edge until you request a generated border.
- **Lights** lets you place two lights by dragging on the picture, or set positions using the horizontal and vertical sliders. Radius, intensity and color control the local gradients. These are overlays without scene depth or automatic shadows.
- **Camera framing** uses a [Three.js](https://github.com/mrdoob/three.js) perspective camera over a flat image. Turn, tilt and roll can leave transparent corners. These controls cannot reconstruct hidden surfaces.
- **Color palette** samples a photo and lets you apply a swatch as a tint. Adjust the mix or choose a custom color.
- **Redraw locally** requires a configured ComfyUI model. If you extended an edge, this sends a border mask and composites the original crop back at working resolution. Without an extension, it sends the current preview as a reference and may change every pixel. Change framing to clear a generated layer. Undo restores the earlier state. **Stop** ends the browser request, although a submitted local job may finish.

### Generating with local ComfyUI

Use the suggested model in **Model setup** or pick your checkpoint in **Advanced**. Image renders one to four variations sequentially through the existing local image adapter. Choose one of seven aspect ratios and optionally enter a seed. A blank seed picks a random starting point. Consecutive variations increment it. Z-Image Turbo starts at **Draft · 512 px**. For larger output, open the sliders and choose **Full · 768 px** or **Full · 1024 px**. The setting controls the longest side on compatible local runners. A square produces equal sides. The shorter side rounds to a multiple of 16. The SDXL catalog model uses 1024 px and other checkpoints use 512 px, with the short side rounded to a multiple of eight. Larger images need more time and memory. More redraw strength permits greater changes to the reference. **Reuse prompt** restores the text, style, seed and ratio from local generations. **Variations** uses a result as the next reference. Leaving stops the remaining batch after saving the pending result. The runner may still finish a submitted render if the tab closes.

Choose **Add selection to list** to queue up to six edits, each with a separate selection, effect and settings. Tap a queued item to edit it, or remove it with the adjacent button. **Apply list** works in order, adding a revision after each edit. If an edit fails, fix the issue and apply the list again. Completed revisions stay intact and only the remaining selections run.

**AI redraw** sends the prompt, resized picture and a matching grayscale PNG to the local runner. White marks the region to redraw. Black protects the rest. The current runner applies the mask during sampling and composites the output over the reference. Older runners may ignore the mask. The browser always composites at the working resolution to preserve the unselected pixels. Edges can still show seams. Cloud providers remain text-only for Image, with individual charge confirmation. Reference prompts cannot trigger cloud submissions.

### Interactive Colab handoff

Choose **Image → Colab** to download the [notebook](../runtime/Studio-Colab.ipynb) and export a single `openkrea-image/1` JSON job. It may contain a sensitive PNG reference. Step 3 optionally imports the prompt, dimensions, seed and reference for Z-Image Turbo or the optional restricted SDXL Base 1.0. The notebook uses its own workflow and rejects incompatible models, oversize jobs and invalid settings. It cannot reproduce identical local pixels because the sampler and model settings differ. Download the result in Colab and use **Import result to Files** in the same dialog. Search for **Colab** in Files and open the result to see its import path and decoded dimensions. This records how you brought the file into OpenKrea. It cannot verify the generating model or associate the pixels with the exported prompt. No automatic transfers, tunneling or background polling occur. Follow the [Colab walkthrough](local-models.md#use-a-private-colab-notebook) for setup.

## Projects and media

- In **Freeform nodes** (`#graph`), name a project and select **Save graph**. Reopen named projects in `#nodes`. **Save as app** freezes the graph settings as a new version in `#apps`. Supply fresh images to run it. Edit a copy to start an independent graph. Export and import `openkrea-app/1` JSON to move settings between browsers. App exports strip input images and accept only supported nodes and bounded values. These are local versions with manual file sharing.
- **Video Editor** (`#video-editor`) and **Video Enhancer** (`#video-enhancer`) use the [browser video reader](../src/tools/movie-reader.js) and [MP4 and WebM export module](tool-modules.md#video-containers). Select a local MP4, MOV or WebM file up to 250 MB. Trim up to 90 seconds, change crop, brightness, contrast, saturation or title, and render WebM or MP4. Export samples the source at 24 fps. The browser decodes the full audio track before trimming to the selected interval. Large files can require significant memory. Choose Mute to skip audio or when the source codec is unsupported. Codec availability depends on browser and OS support for WebCodecs. Save a still to Files or save the output under Files → Videos. Video scaling uses interpolation, with a maximum edge of 2160 px. The neural enhancer works on still images.
- **GIF Maker** (`#gif`) turns up to 30 seconds of a clip or up to 60 pictures into an animated GIF. A worker runs the [encoder](../src/tools/gif-encoder.js). One palette of up to 255 colors serves the whole animation, and every frame stores only the area that changed. Drawings with few colors keep them exactly. Differences of up to 6 of 255 levels per channel in a video count as camera noise and are not stored again. With a largest file, the tool lowers the width until the GIF fits. See [GIF Maker](tools/gif.md).
- **Brand kit** (`#ad-studio`) samples colors from a logo or product image you select. Save one kit with logo, colors and typeface locally. Download square, story and landscape PNGs together with a settings manifest or save the set to Files. Use `#ads` for a single image with independent crop and text controls.

## Paired runner

Start the local app, or install dependencies with `npm ci --prefix runtime` and start `npm run runner` for manual setup. Use the manual pairing token in **Model setup → Advanced**. A successful connection remains active until disconnect or reload. Close the settings dialog after pairing if you do not need an image engine.

**Creative agent** also supports [Ollama](https://github.com/ollama/ollama) at 127.0.0.1 port 11434 on the runner machine. Install a local chat model, pair the runner, then click **Connect Ollama** to list models. Choose one and send a brief. The runner receives the last fifteen messages. Use a vision model for a picture. The selected picture goes with the current request as a JPEG up to 640 px across. Later requests retain only its palette and framing description. Stopping cancels the browser request, although Ollama may finish in the background. **Use in Image** transfers the response as a draft. Generation is a separate user action.

**Hosted media** requires `FAL_KEY` in the runner environment. The nine forms share a [versioned adapter](../runtime/adapters/media.mjs) and the [fal JavaScript SDK](https://github.com/fal-ai/fal-js). Each submission asks before uploading inputs or incurring provider charges. Save request IDs separately when needed. **Check status** fetches the result without resubmission. Cancellation can still incur charges. Result links can expire.

- [Wan text to video](https://fal.ai/models/fal-ai/wan/v2.2-a14b/text-to-video/api) and [image to video](https://fal.ai/models/fal-ai/wan/v2.2-5b/image-to-video/api) accept a prompt and aspect ratio.
- [Kokoro](https://fal.ai/models/fal-ai/kokoro/american-english/api) takes English text and a voice.
- [TRELLIS](https://fal.ai/models/fal-ai/trellis/api) takes a picture and returns a mesh link. [BiRefNet](https://fal.ai/models/fal-ai/birefnet/v2/api) returns a cutout.
- [FLUX style training](https://fal.ai/models/fal-ai/flux-lora-fast-training/api) accepts a ZIP of 3–30 images. OpenKrea limits the selection to 10 MB before encoding. Verify rights and provider terms. Use **Check status** and then **Generate with this LoRA** to prefill the [FLUX LoRA](https://fal.ai/models/fal-ai/flux-lora/api) form with the weights URL and trigger. You can revisit completed weights from the LoRAs sidebar. Changing the training dataset resets the rights checkbox. Exporting a training archive alone stays local.

- **Video Lipsync** (`#lipsync`) sends an authorized clip and speech track to [Sync Lipsync v2](https://fal.ai/models/fal-ai/sync-lipsync/v2/api). **Video Recast** (`#recast`) uses [Kling O1 video editing](https://fal.ai/models/fal-ai/kling-video/o1/video-to-video/edit/api) with one reference portrait, a target description and optional extra directions. Choose an MP4 or MOV of 3–10 seconds at 720–2160 pixels per side for Recast. Both forms limit combined uploads to 11 MB and require permission plus a separate charge confirmation. Changing a file resets permission.

## Free English speech

Open [Audio](screens/preview/audio-390.jpg) or [Text to speech](screens/preview/speech-1440.jpg). Both links share the local script in this tab. **Use script** copies one example and its voice into the composer. The play icon generates that example locally and keeps your current draft and output. A preview may start a download. Press the square on the card to stop.

Enter up to 1,200 English characters, choose one of four voices and set the pace. Press **↑ Generate speech** in the composer. **Stop** or leaving Narration during generation cancels the worker. Preview, download a 24 kHz mono WAV, save it in Files or choose **Edit audio**. Trim clips over 45 seconds before sending them to Motion Studio.

### Trim, apply effects and mix

- **Trim audio** opens a recording or a video soundtrack up to 40 MB. Set start, end, volume and optional fades. The waveform player plays the source. **Preview selection** plays the marked section with edits.
- **Effects** keeps the same recording and selection. Try echo, a small radio sound, a low-pass filter or rumble reduction. The browser processes up to three minutes at once. Returning to **Trim audio** bypasses the effect. Preview, export, save to Files or add this selection to a mix.
- **Mix** combines two recordings on a timeline of 1–90 seconds. Upload each track, request a microphone take or use **Add to mix** from the voice result or editor. Adjust trim, offset and gain on each track and play them together. The mix is temporary. Save the WAV to Files or download before closing the tab.

The [Kokoro ONNX model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) and English pronunciation dictionary use pinned files. A complete first load is about 124 MB including the bundled ONNX runtime. A local app with the model, dictionary and Heart voice installed reuses them. Otherwise the worker downloads needed files when you generate. It verifies SHA-256 before use. Your text stays in the browser. Pronunciations of uncommon names and abbreviations can vary. The separate **Use fal · Paid** form begins with its own script and requests confirmation before uploading.

### Speech example

Listen to the [Heart voice sample](runs/speech/output.wav) or [read the script](runs/speech/receipt.json). The worker rejects silent or invalid audio before writing the WAV.
