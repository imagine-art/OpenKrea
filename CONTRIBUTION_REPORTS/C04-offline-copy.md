# C04 Opt-in offline copy

**Problem.** The website needed a connection to open.

**Implementation.** Sidebar button; network first; a release replaces the copy only when every file arrives and matches its hash. `public/sw.js`, `src/tools/offline*.js`, `vite.config.js`.

**Tests.** `tests/offline.spec.js` (1), `tests/offline.unit.mjs` (2), manual check with the server off.

**Originality.** No service worker or saved-copy feature found.

**PR title.** Add an opt-in offline copy

**PR description.** Saves the built studio in the browser. Network first; updates apply only when complete. Adds `sw.js` and a generated file list.
