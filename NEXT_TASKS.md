# Next tasks

1. **WebKit failures: triaged.** `agent-plan` is the test's request filter blocking `blob:` addresses (passes without it). `realtime` screen and camera tests cannot play a canvas stream in headless WebKit. `screen-layout` composer is 8px taller; cosmetic, cause not traced. No product fix needed for the first two.
2. **Firefox: checked, no product fault found.** `images`: the test reloads before the last pictures finish saving; with a 1.5s wait it passes 3 of 3. `audio-room`: the test machine has no sound device, and even a bare `AudioContext` stays suspended.
3. **C11 i18next advisory: checked, not reachable.** i18next 25.3.2 runs the affected merge only from `addResourceBundle` with deep merge. `vendor/supersplat/src` passes fixed text to `init` and never calls it. Re-check if translations are ever loaded at run time.
4. **Owner feedback** on upstream PRs 35-39, if readable.
5. **Lost clicks deeper in the UI.** The WebKit scan (C20, C21) only covered fields visible when each screen opens. Screens with media loaded and panels open are now scanned. Later workflow steps are covered as far as the test suite reaches (C22, C23). Left alone: the ad builder redraws its results when claims change, and a product tile is redrawn when its own name changes.

**For the owner:** upstream PR 42 offers this tracker branch (internal notes, and repeats PRs 35-39). Consider closing it; every push here updates it.
