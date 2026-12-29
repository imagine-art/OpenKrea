# C17 Apply canvas filters in Safari

**Problem.** WebKit has no `CanvasRenderingContext2D.filter`. Black and white, blur, brightness, contrast, saturation, hue and invert were silently missing from saved pictures and video. The first-project tutorial saved a colour picture.

**Implementation.** `src/tools/canvas-filter.js`: the native filter where present, otherwise the CSS Filter Effects formulas on the pixels. Used by the node pipeline, region retouch, cutout feather, enhancer, photo adjustments, video frames and frame detail.

**Tests.** `tests/canvas-filter.unit.mjs` (3), `tests/canvas-filter.spec.js` (removes the property in Chromium; fails without the fix). First-project and filter specs: 6 passed in WebKit. Full Chromium suite: 350 passed, 2 skipped, 1 known baseline failure.

**Accuracy against Chromium.** Colour functions within 1 of 255 (3 when four are chained). Blur within 2 up to 6px; 20px differs more (mean 2.6, max 19).

**Limits.** In Safari, blur costs about 250 ms per 1080p frame and 1 s per 4K frame in Node on this machine, so video export with softness or sharpness is slower than in Chrome. Before this change those settings did nothing there. Not tested on a real Apple device.

**Originality.** No feature check or fallback found on upstream branches or pull request heads. Upstream issues not read.

**PR title.** Apply canvas filters in Safari

**PR description.** Safari's canvas ignores `filter`, so several tools saved unfiltered pictures and video. This draws through a small helper that keeps the native path elsewhere and applies the specification's formulas in Safari.
