---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/scripts/tui-screens.ts
  - packages/cli/test/tui/screens.test.ts
  - docs/design/screens/serve.ansi
supersedes: none
---

**What.** `make tui-screens` exited 0 and wrote an empty picture of the serve screen. It was found by opening the picture.

**Why.** The script checked the frame's text while the session was open and drew the frame after it had closed. Quitting clears the terminal. Most sessions close before the clearing is processed; the serve screen has a server to stop, and with card GV21's lease under it that takes longer.

**Result.** The picture is made from the frame that was checked, before the session closes. A test drives the serve screen and looks for its words in what was drawn: it failed first on an empty frame. The screenshots are retaken on the stacked base; the serve screen now shows the lease.

**Consequence.** An empty picture can no longer pass the script's own check.
