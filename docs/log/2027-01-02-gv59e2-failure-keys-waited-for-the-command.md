---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/app.ts
  - packages/cli/test/tui/meanwhile.test.ts
  - docs/log/2027-01-02-gv59e2-change-a-command-beside-the-keys.md
supersedes: none
---

**What.** The command had its own thread, and the keys still waited for it: each was queued behind the action that had asked. Only a write's preview let a key through. The design, the card and a log entry said otherwise; the review found it.

**Why.** The test called the screen's check itself, so no key had begun the command.

**Result.** A key that begins a command is done with once it has begun. Typing, tab, the arrows, the help and the palette act at once; a second command is turned away in words; another screen leaves the first, as esc does. An answer moves no focus and empties no field the person went on with.

**Consequence.** Each screen's steps after an answer were read for what they took away. 14 tests begin commands with keys.
