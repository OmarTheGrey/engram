---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tui/runner.ts
  - packages/cli/test/tui/beside.test.ts
supersedes: none
---

**What.** The first build of the command thread never let `engram tui` end: after ctrl+c the process stayed.

**Why.** Listening for a Node worker's messages takes hold of the process again, and the thread was let go of before the listeners were added. After a command that had written to its stderr it was held once more.

**Result.** It is let go of after the listeners, and a quit ends the thread: at once when idle, after the last answer when not. Found by running the built interface under a pseudoconsole; the unit tests had passed.

**Consequence.** A test holds the order, and the end-to-end test of the terminal the exit.
