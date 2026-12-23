---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/rollup-disclosure.test.ts
supersedes: none
---

**What.** The third fix pass removed the stub's leaf from what a reader is shown but kept the rollup number, and declared only `rolled_up.sha256` on explain; the fourth review found the number counts other actors' reads.

**Why.** The pair written for the leaf rolled up one read of the asker's own in a single rollup, so the number was 1 in both logs. No pair put another actor's read in an earlier rollup, the only way the number can differ; the earlier rule (check new shown text against a pair of logs) was applied to the leaf alone.

**Result.** A second served pair now rolls another actor's read up first, on both backends, with and without the option; it failed with three undeclared differences before the fix.

**Consequence.** A disclosure pair varies what other actors did before the asker's act, not only how much they hold.