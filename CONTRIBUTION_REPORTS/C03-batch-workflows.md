# C03 Run an exported app over a folder of pictures

**Problem.** Applying an app to many pictures meant repeating it by hand.

**Implementation.** `npm run batch --prefix workspace` (`workspace/batch.mjs`), local image steps only, never overwrites.

**Tests.** `workspace/batch.test.mjs` (4). Browser comparison: identical, or 0.14% of pixels with captions.

**Originality.** Apps ran in the browser and through team publishing only.

**PR title.** Run an exported app over a folder of pictures

**PR description.** Adds a command-line batch runner for local image apps, using the studio renderer.
