---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV70
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/no-bypass.ts
  - packages/core/test/unit/no-bypass-budget.test.ts
supersedes: none
---

**What.** The check had a step card GV65's budget did not count: `cat /a/a/.../a/*` of 60,000 characters took 43 seconds and spent a quarter of the budget.

**Why.** A word with a glob is listed on the disk name by name, and each name was joined to the path so far, which reads that path again from its start. That test's shapes had many stars and never a long path before one.

**Result.** The names between two globs are put on at once, and charged; the same command takes about 0.2 seconds. The shape is in the budget test, with fifteen others for what this card adds. Two of the card's own rules were bounded by those shapes before they were committed: a value added to again and again filled the memory.

**Consequence.** Inside the hook the watching process refuses such a call in time. In pi the session waited.
