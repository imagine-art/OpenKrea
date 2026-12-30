# C22 and C23: more lost first presses

Found by running the whole browser suite with a detector for buttons replaced or rewritten when a text field is left.

## C22, `fix/form-field-clicks`
- Mood boards: after renaming a board, the first press on a picture's button was lost (all engines). Renaming now updates only the list entry.
- Ad builder: unchanged button labels were rewritten (WebKit). Written only when they change.
- Tests: `tests/form-field-clicks.spec.js` (2) fails without the fix. With brand campaign and image tests: all pass. Typecheck passes. Real click on Create batch checked in WebKit.
- PR title: Keep mood board and ad builder buttons clickable after typing

## C23, `fix/editor-field-clicks`
- 3D camera: after typing a key time, pressing another key was lost (all engines). Key buttons are now reused.
- Play, audio and sound summary labels were rewritten unchanged (WebKit).
- Tests: `tests/editor-field-clicks.spec.js` (2) fails without the fix. Sequence, motion, movie and audio tests: 51 passed, 1 skipped. Typecheck and unit tests pass. The test WebKit could not load the audio fixture, so the sound controls were not clicked in WebKit.
- PR title: Keep video and audio editor buttons clickable after typing
