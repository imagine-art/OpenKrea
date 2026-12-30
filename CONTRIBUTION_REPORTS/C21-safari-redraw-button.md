# C21: redraw button loses a press in Safari

**Problem.** In the photo editor, the first press on the redraw button after typing an instruction did nothing in WebKit.

**Cause and fix.** Same as C19: the button's text was rewritten while pressed. `src/tools/photo-editor.js` now writes it only when it changes.

**Verified.** `tests/redraw-label.spec.js` fails without the fix and passes with it. Image tests and the new test: 20 passed. Typecheck passes. A real click now registers in WebKit. Not tried on an Apple device.

**Branch.** `fix/safari-redraw-button`, from `upstream/main`.

**PR title.** Keep the redraw button clickable in Safari after typing

**PR description.** Safari dropped the first press after typing an instruction because leaving the field rewrote the button's text. Includes a regression test.
