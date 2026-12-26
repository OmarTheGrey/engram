---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/unavailable.ts
  - packages/server/src/app.ts
  - packages/server/src/contract.ts
  - packages/server/src/guard-stats.ts
  - packages/server/test/log-lost.test.ts
supersedes: docs/log/2026-12-25-gv21-decision-log-unavailable.md
---

**What.** A served call whose log cannot answer, its database connection lost or its writer lease taken by another server, answers 503 `log_unavailable`. Its message speaks of the step in progress alone (not committed, or not known when its `COMMIT` was on its way) and says earlier steps of the call may have been committed. The driver's words go to the operator's log only. A guard still answers an empty context, counted as `unavailable`.

**Why.** The first entry had the message say whether anything of the call was committed, which one transaction's error cannot know. Counting commits per request would allow stronger words for calls of one step; the plain sentence is true for all of them.

**Result.** OpenAPI, the run book and the ADR say the same.

**Consequence.** Card GV25's fault of a lost connection asserts this code.
