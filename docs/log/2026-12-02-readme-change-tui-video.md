---
date: 2026-12-02
author: claude-agent
type: change
card: README
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/scripts/tui-video.ts
  - docs/design/tui-video.svg
  - packages/cli/test/tui/video.test.ts
  - make tui-video
supersedes: none
---

**What.** `make tui-video` records a session of the real TUI as `docs/design/tui-video.svg`, and `packages/cli/test/tui/video.test.ts` checks it.

**Why.** The README shows the terminal interface moving.

**Result.** The session runs on the screenshot workspace through the FakeTerminal at 120x36: Home, a read and its explanation, the item page, the palette, a policy test, log verify, and quit's summary. It makes 34 frames, lasts 41.59 s and is 166,468 bytes. Two runs in a row give sha256 `4c1bf68d5f610b5f7263372301308a702dafd9864bd034a444db8173d981677c` both times. The test makes the recording again, compares it byte for byte (2 tests passed; the recording test takes 1.2 s, the file 9 s with imports). `tui-screens.ts` now exports its session driver (`openSession`), and its screens test is unchanged.

**Consequence.** A TUI change that moves a recorded frame fails the cli suite until `make tui-video` is rerun.
