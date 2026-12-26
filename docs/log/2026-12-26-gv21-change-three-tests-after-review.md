---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/db/reconnect.test.ts
  - packages/cli/test/log-lost.test.ts
supersedes: none
---

**What.** Three tests changed after the last review, with no product code. An owner's acceptance takes 24 statements, not 25. The test of a guard met by a silent cut makes its first write under the usual time limit. The test of doctor's lease check waits on the right words.

**Why.** `promote` looks up by key the items its answer names, where it read every item. On a full machine that first write took over the test's one second, before the cut. The lease test waited while the answer held "held by", which "last held by" also does: fifty connections every time, 80 seconds.

**Result.** All three pass, their limits unchanged. With reconnection removed, the cut's test fails.

**Consequence.** The lease test's failure was its own mistake, not the machine's load. The rest: gv21-failure-suites-under-load-round-2.
