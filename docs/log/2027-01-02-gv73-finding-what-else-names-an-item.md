---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV73
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/adopt.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/commit.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Every use of a lineage, a source, a supersession or an id in core was read for an act that changes what its actor cannot read. One more was found, in adoption.

**Why.** Findings, supersession plans, twin slots, grants, erasures and the stored links of confirmations all act on allowed events of the item itself or on what the actor may read.

**Result.** Two that change nothing but tell something are left open in the backlog: a refused grant says that a named item held model content, and a write's cost differs with whether a named id is held.

**Consequence.** Both lie in write.ts, which card GV11 holds now.
