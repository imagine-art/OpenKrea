# C18 Layered editor effects in Safari

**Problem.** In WebKit, applying Black and White (and other effects) in the layered editor changed nothing.

**Implementation.** `src/tools/canvas-filter-polyfill.js`, installed from the editor's local `globals.js`, only when the property is missing. Vendored source is unchanged. Adds sepia and drop-shadow to the C17 helper.

**Tests.** `tests/canvas-filter-polyfill.spec.js`, two unit cases. Manual check through the Effects menu in WebKit: upstream stays red, fixed turns grey, as in Chromium. Unit tests 266 passed. Related browser tests 34 passed, 1 known baseline failure.

**Limits.** Text and shapes drawn with an effect stay unfiltered in Safari. Not tested on an Apple device.

**Depends on** `fix/safari-canvas-filters` (C17). Open that pull request first.

**PR title.** Make layered editor effects work in Safari

**PR description.** Safari's canvas has no `filter`, so editor effects did nothing. Provides it for drawImage on the editor page only.
