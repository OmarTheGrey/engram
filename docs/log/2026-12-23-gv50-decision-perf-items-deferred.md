---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV50.md
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** Items 6 (the indexed guard's work under the lock grows with changed items) and 7 (ranking from the index's hit counts) are not built on this branch; they go to a follow-on card with proposals 2 and 3.

**Why.** Both change the guard's hot path under a bit-for-bit bar whose value only `make perf-budget CHECK` shows, which is backlogged; item 6 meets proposal 2's snapshot carry-forward, which waits for GV6's read-snapshot primitive. This session ran without subagent lanes, so the eight items that close safety and audit gaps were built first.

**Result.** The card lists them as left undone.

**Consequence.** A follow-on card after GV6.
