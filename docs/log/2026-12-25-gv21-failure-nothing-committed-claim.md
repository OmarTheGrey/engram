---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/unavailable.ts
  - packages/server/src/app.ts
  - packages/server/test/errors.test.ts
  - packages/server/test/log-lost.test.ts
supersedes: none
---

**What.** The 503 said "nothing of this call was committed; make the call again", though the error knows of one transaction and many calls run several: a keyed fact and its closes, an import, the sweep and adoption before a read. The lease's message claimed the same.

**Why.** The words were written for a call of one step.

**Result.** The words are core's, in one place: the step in progress was not committed, or it is not known, and earlier steps may have been. `POST /twin/grants` and the approval batches already stop and report each step, so they answer 200; their report carried the driver's words, which it no longer does. A keyed fact lost at its second step is tested, its first committed.

**Consequence.** An error says what it knows and no more.
