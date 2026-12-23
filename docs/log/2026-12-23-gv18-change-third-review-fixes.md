---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/core/src/plane/read-reason.ts
  - packages/server/src/disclosure.ts
  - packages/cli/src/log.ts
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** The third review's fixes. A reader is shown a rolled-up read's stub without its chain leaf (`shownStubReason`); `rolled_up.sha256` declared in GV31's list; the cut writer's removal note and `leftoverCuts`' wording. Rebased over GV4 (f95960d08): GV4 took migration 15, so GV18's cuts table migration is now 16, and AGENTS.md, CLAUDE.md and the Makefile's invariant lines merged.

**Why.** The leaf let a reader recover the out-of-reach count; the rest are the review's smaller points.

**Result.** New tests: `rollup-leaf.test.ts` (core), `rollup-disclosure.test.ts` (server, both backends, both modes), two cut writer cases. Registered bytes: a read never rolled up is shown its reason as before; no preset decision moves.

**Consequence.** The erasure-residue rows and their migration pin (now 16) wait for the merge step, as before.
