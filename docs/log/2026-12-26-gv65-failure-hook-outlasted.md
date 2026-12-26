---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV65
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass/computed.ts
  - packages/core/test/unit/no-bypass-budget.test.ts
  - docs/decisions/0014-no-bypass.md
supersedes: none
---

**What.** A command could outlast the hook that checks it, and so run unchecked. One of 1,224 characters took 74 seconds; the hook has 60.

**Why.** Card HOOK2's budget counts words once they are known. Following variables through each other, and patterns that start again at every word, came before it, since that card (2026-12-04, #239).

**Result.** By HOOK2's record a timed-out hook lets the call through on Claude Code before v2.1.295, and on any entry without `onFailure: block`, which `engram hook install` has written since that card; under it the call is blocked. Inside pi the check runs in the session's own process, so there it was a stall. No use of it is known.

**Consequence.** Operators run `engram hook install` again on a current harness, and update.
