---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW43
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/tui/twin-ask.test.ts
supersedes: none
---

**What.** Two expectations of the terminal test, written before the screen, were wrong about the code they test: a grant's expiry is shown as stored (`2026-12-31T00:00:00Z`, not `.000Z`), and the confirmation names the command as the shell would type it (`"dentist appointment"` quoted).

**Why.** The literals were guessed before the screen existed.

**Result.** The two literals corrected; nothing in the screen changed for them.

**Consequence.** None.
