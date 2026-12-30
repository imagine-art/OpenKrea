# C20: Motion Studio timeline loses a press

**Problem.** After typing a value such as **Pivot X**, the first press on a timeline layer did nothing, in Chromium and WebKit.

**Cause.** Leaving the field redraws the timeline, which replaced all its buttons while one was being pressed.

**Fix.** `src/tools/motion-studio.js` reuses the rows and key buttons.

**Verified.** `tests/motion-timeline.spec.js` fails without the fix and passes with it. Motion tests: 21 passed, 1 skipped (the new test was fixed and run separately). Typecheck passes. Real clicks checked in Chromium and WebKit.

**Branch.** `fix/motion-timeline-click`, 0f7d780, from `upstream/main`.

**PR title.** Keep the motion timeline clickable after typing a value

**PR description.** Typing a pivot and then pressing a timeline layer needed two presses, because the redraw on leaving the field replaced the button. Rows and keys are now reused. Includes a regression test.

## Follow-up (0a71bab)
A deeper scan found the track tabs losing the first press in both engines, and Play and the zoom button in WebKit. Tabs are now reused and the labels written only when they change. `tests/motion-timeline.spec.js`: 2 tests; the new one fails without the change. Motion tests: 23 passed, 1 skipped. Typecheck passes. Real clicks checked in WebKit and Chromium.
