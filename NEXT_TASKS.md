# Next tasks

1. **WebKit failures: triaged.** `agent-plan` is the test's request filter blocking `blob:` addresses (passes without it). `realtime` screen and camera tests cannot play a canvas stream in headless WebKit. `screen-layout` composer is 8px taller; cosmetic, cause not traced. No product fix needed for the first two.
2. **Firefox.** `images` seed order after reload and `audio-room` mix position: probably timing and no audio device, not confirmed.
3. **C11 i18next advisory.** Check reachability in the splat editor.
4. **Owner feedback** on upstream PRs 35-39, if readable.
5. **Lost clicks deeper in the UI.** The WebKit scan (C20, C21) only covered fields visible when each screen opens. Screens with media loaded and panels open are now scanned. Dialogs and later workflow steps are not.

**For the owner:** upstream PR 42 offers this tracker branch (internal notes, and repeats PRs 35-39). Consider closing it; every push here updates it.
