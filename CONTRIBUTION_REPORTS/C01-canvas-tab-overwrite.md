# C01 Keep a tab that is behind from overwriting the Realtime drawing

**Problem.** With two tabs open, one stroke in the older tab erased newer strokes while both said "Saved locally".

**Implementation.** `src/tools/canvas-store.js` compares and writes a revision in one transaction. A bar offers download, load newer, or replace.

**Tests.** `tests/canvas-tabs.spec.js` (3). Bug reproduced before the fix.

**Originality.** Safe merging found for Files, boards and chats, not for the canvas.

**PR title.** Keep an older tab from overwriting the Realtime drawing

**PR description.** With two tabs open, the older one could erase newer strokes. The canvas now saves only over the revision it knows and asks which drawing to keep.
