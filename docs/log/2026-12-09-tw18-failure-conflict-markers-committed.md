---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/test/property/delegation.test.ts
supersedes: none
---

**What.** The rebase onto card TW62 committed the squashed card with conflict markers left in `approvals.ts` (two hunks) and a half-merged `delegation.test.ts` (TW62's version of fourteen hunks beside the card's other lines, so names it no longer defined).

**Why.** A marker scan ran over the files resolved by script, not over the ones the rebase left; `tsc` found them after the commit.

**Result.** `approvals.ts` resolved by hand, `delegation.test.ts` taken whole from the base (the card's hold generator rewritten on TW62's mechanism as generator 9), and the rebased commit amended before anything else was built on it.

**Consequence.** After a rebase, scan every file for markers and run `tsc` before committing.
