# C05 Keep folders created in another tab

**Problem.** New folder wrote one tab's list over the stored list.

**Implementation.** Update the stored list in one transaction (`src/tools/library.js`).

**Tests.** `tests/folders-tabs.spec.js`, fails without the fix.

**Originality.** No existing fix found.

**PR title.** Keep folders created in another tab

**PR description.** New folder now adds to the stored list instead of replacing it.
