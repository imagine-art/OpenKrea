# C19: Open in Image does nothing in Safari

**Problem.** In Image to 3D, typing words for the picture and pressing **Open in Image** did nothing on the first press in WebKit, at desktop and phone widths. Present on untouched upstream (aa7f9ce). Chromium and Firefox were fine.

**Cause.** Pressing the button leaves the words field, whose change handler re-syncs the panel. The sync rewrote the button's text with the same words, and WebKit then never fires the click.

**Fix.** `src/tools/mesh-studio.js` writes the label only when it changes. The two other buttons written by the same sync get the same guard.

**Verified.** New test `tests/mesh-words.spec.js` fails without the fix and passes with it. In WebKit the press now opens Image, and all 4 relief tests pass. In Chromium the 3D tests (11) pass, typecheck passes. Not tried on an Apple device.

**Branch.** `fix/safari-3d-open-image`, 58c2dfd, from `upstream/main`.

**Suggested PR title.** Keep Open in Image clickable in Safari after typing words

**Suggested PR description.** In Safari, the first press on Open in Image after typing did nothing, because leaving the field rewrote the button's text under the pointer. Labels are now written only when they change. Includes a regression test.
