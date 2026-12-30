# Contribution registry

Check every new idea against this list first. "Not found" means not found in this
repository, its upstream branches, pull request heads, history and docs. It is not a
claim of worldwide originality. Upstream issues could not be read by the agent.

| ID | Candidate | Found | Originality check | Priority | Status |
| --- | --- | --- | --- | --- | --- |
| C01 | Stale tab overwrites the Realtime drawing | 2026-12-30 | Safe merge exists for Files, boards, chats; not the canvas | Correctness | Done, `fix/canvas-tab-overwrite`, 0d5b020, upstream PR 38 |
| C02 | Back up and restore the whole studio | 2026-12-30 | Only per-project exports found | High | Done, `feat/studio-backup`, 1a1c9c3, upstream PR 37 |
| C03 | Run an exported app over a folder | 2026-12-30 | Browser and team publishing only | High | Done, `feat/batch-workflows`, 17f3ea1, upstream PR 35 |
| C04 | Opt-in offline copy | 2026-12-30 | No service worker found | High | Done, `feat/offline-copy`, f3bc683, upstream PR 39 |
| C05 | Folders made in another tab are dropped | 2026-12-30 | No existing fix found | Minor correctness | Done, `fix/folders-across-tabs`, 1431071, upstream PR 36 |
| C06 | Diagnostics command for the local runner | 2026-12-30 | Not found | Low | Deferred: lower value |
| C07 | Accessibility pass | 2026-12-30 | axe scan of 38 screens: 10 violations | Low | Rejected |
| C08 | Import prompts from PNG metadata | 2026-12-30 | Project deliberately distrusts file metadata | - | Rejected |
| C09 | Team sign-in rate limiting | 2026-12-30 | Already exists (`team_attempts`) | - | Rejected, exists |
| C10 | Dependency version bumps | 2026-12-30 | Dependabot already opens them (upstream PRs 19-25) | - | Rejected, covered |
| C11 | i18next advisory GHSA-6jcc-5g8w-32mx (vendored splat editor) | 2026-12-30 | npm audit; fix needs a major bump from 25 to 27 | Security | Checked: not reachable. The affected merge runs only from `addResourceBundle(..., deep)`, which the splat editor never calls. No change |
| C12 | Firefox and WebKit compatibility | 2026-12-30 | No cross-browser test setup found | Correctness | Done for Chromium parity of new features; remaining upstream failures listed in NEXT_TASKS |
| C13 | Team server permission review | 2026-12-30 | Scoping, roles and origin checks reviewed | - | No finding |
| C14 | Local runner request review | 2026-12-30 | Host, origin, token and proxy allow-list reviewed | - | No finding |
| C15 | HTML injection through imported records | 2026-12-30 | Import paths create new ids and re-encode pictures | - | No finding |
| C16 | Initial load size | 2026-12-30 | About 0.67 MB of script uncompressed | Low | Rejected |
| C17 | Canvas filters do nothing in Safari | 2026-12-30 | No feature check or fallback on any upstream ref | Correctness, high | Done, `fix/safari-canvas-filters`, 2c3bad7 |
| C18 | Same filter gap in the vendored layered editor | 2026-12-30 | `vendor/minipaint/src` assigns a canvas filter in several places | Correctness | Done, `fix/safari-editor-filters`, d9010f9 (stacked on C17) |
| C19 | Open in Image (Image to 3D) does nothing on first press in Safari | 2026-12-30 | No existing fix found in the code | Correctness, high | Done, `fix/safari-3d-open-image`, 58c2dfd |
| C20 | Motion Studio timeline loses the first press after typing a value | 2026-12-30 | No existing fix found on upstream branches or PR heads | Correctness | Done, `fix/motion-timeline-click`, 0a71bab (also track tabs, Play, zoom) |
| C21 | Photo editor redraw button loses the first press in Safari | 2026-12-30 | No existing fix found on upstream branches or PR heads | Correctness, high | Done, `fix/safari-redraw-button`, d0bb1cb (also enhancer AI buttons) |
| C22 | Mood board and ad builder lose the first press after typing | 2026-12-30 | No existing fix found on upstream branches or PR heads | Correctness | Done, `fix/form-field-clicks`, 1f39ebd |
| C23 | Video and audio editors lose the first press after typing | 2026-12-30 | No existing fix found on upstream branches or PR heads | Correctness | Done, `fix/editor-field-clicks`, e4c0a4f |
