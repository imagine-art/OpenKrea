# C02 Back up and restore the whole studio

**Problem.** Clearing site data or changing browser loses all work.

**Implementation.** Files, Back up studio: one file with SHA-256 checks; restore only adds. `src/tools/studio-backup*.js`.

**Tests.** `tests/studio-backup.unit.mjs` (7), `tests/studio-backup.spec.js` (3).

**Originality.** Only per-project and per-tool exports found.

**PR title.** Back up and restore all browser work

**PR description.** Adds Files, Back up studio: one checksummed file, with a restore that adds without replacing.
