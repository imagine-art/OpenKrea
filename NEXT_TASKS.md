# Next tasks

1. **Untriaged WebKit failures.** `agent-plan` (result picture is empty), `screen-layout` agent composer 8px taller, `realtime` screen share (all fail on untouched upstream too). `relief` was a real bug, fixed as C19. Decide product bug or test limit.
2. **Firefox.** `images` seed order after reload and `audio-room` mix position: probably timing and no audio device, not confirmed.
3. **C11 i18next advisory.** Check reachability in the splat editor.
4. **Owner feedback** on upstream PRs 35-39, if readable.
5. **Lost clicks deeper in the UI.** The WebKit scan (C20, C21) only covered fields visible when each screen opens. Scan panels, dialogs and states after adding media.

**For the owner:** upstream PR 42 offers this tracker branch (internal notes, and repeats PRs 35-39). Consider closing it; every push here updates it.
