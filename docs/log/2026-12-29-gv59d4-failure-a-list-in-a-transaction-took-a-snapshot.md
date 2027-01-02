---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/timeline-table.ts
  - packages/server/test/after-commit.test.ts
  - packages/server/test/leakage.test.ts
supersedes: none
---

**What.** Marking a notice seen answered 500.

**Why.** It lists the person's opt-outs inside its own transaction. That list names whose act each was, which now takes a snapshot, and a snapshot is refused inside a transaction.

**Result.** Found by the after-commit, leakage and noninterference suites: 26 tests, one cause. The tests of the timeline called it only from outside. A caller in a transaction already has one view of the log and is answered in it (`oneView`).

**Consequence.** The noninterference kit also asks for every item's events by its id, held or not, which no call of it did.
