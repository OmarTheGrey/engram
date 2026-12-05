---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/interview.ts
  - packages/core/src/policy/evaluate.ts
supersedes: none
---

**What.** The review established that two sessions re-answering one question both wrote version 2 of the same item, and the projection kept the last.

**Why.** The write gate refuses a lower version but allows an equal one, so a second rewrite at the same version replaces the first.

**Result.** Fixed for the interview by `seen` and by one person's answers being taken one at a time in a process. Two processes writing in the same instant can still both commit; only a version check in the plane's commit closes that.

**Consequence.** A backlog row.
