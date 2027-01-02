---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - scripts/test/core-determinism-rule.test.ts
  - scripts/test/tasks-and-decisions.test.ts
  - packages/core/src/plane/timeline-table.ts
  - packages/core/test/unit/plane/timeline-fill.test.ts
supersedes: none
---

**What.** Two tests of the scripts project failed on post-dogfood once the timeline's step was merged (#422): core read `performance.now` in its fill, and no decision entry accepted ADR 0080.

**Why.** The card never ran the scripts project. Its list of suites named each package and left that one out, and its report did not say so.

**Result.** The timer is injected, as the guard's is. Where none is given, a fill goes by numbers of events and batches, the same each time, and learns nothing from a timed one: a test walks it twice with a slow timed fill between. No exemption was added. The entry for ADR 0080 is written.

**Consequence.** A list of suites is made from the projects the repository has, the scripts among them.
