# Apps

Run a saved workflow from a form or share the settings with another OpenKrea user.

## Make a print

1. In the **App version** menu, select **Cool blue print · Starter**.
2. Choose **Use example** to try the included portrait, **Select asset** for a saved picture or **Upload** for your own file.
3. Choose **Run app**. Under **Results**, select **Download PNG** or **Save to Files**. Try another picture with the same form.

Each version has its own **Run history**. It records the outcome, timing and output count for the last 30 runs. Save any media you want to keep separately.

## Make your own form

1. Choose **Edit a copy** to open an independent project in [Workflow editor](graph.md). Change the print filter, give your project a name and choose **App form**.
2. Give the image field a label such as `Portrait` and mark it **Required**. Reorder fields with the arrows. Leave at least one output visible.
3. Choose **Apply form → Save graph** to keep the editable project. Then choose **Save as app**. This locks a version for repeat use. To create the next version, reopen the original project in [Workflows](nodes.md), make your changes and choose **Save as app** again.

**Export app** downloads an `openkrea-app/1` JSON file. Open it elsewhere with **Import app** and supply fresh media. Exported settings include text, prompts and hidden defaults. Review them before sharing. Hidden outputs still run, including any [paid steps](../api-keys.md), which require confirmation.

## Run an app over a folder of photos

An exported app can also run on your computer, over as many pictures as you like, with no server, model or provider key. It needs Node.js 22.23 or newer and a copy of this repository.

```sh
npm ci --prefix workspace --ignore-scripts
npm run batch --prefix workspace -- examples/lake-postcard.json photos --out postcards
```

Pictures and `--out` are relative to the folder where you run the command. Add `--list` to see the settings, `--set 3.value="HELLO"` to change one, `--use 2=logo.png` to keep one picture on a second image input, and `--input 1` to say which input takes each photo.

Batch runs image inputs, print and adjustment filters, blends and captions. Apps with model, video or audio steps are refused before anything runs. Results are 1024 px square PNG files, cropped as in Apps, and existing files are never replaced. Caption fonts come from your computer, so letter edges can differ slightly from the browser.

[Open Apps](https://imagine-art.github.io/OpenKrea/#apps) · [All tools](README.md)
