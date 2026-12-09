---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW24
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/test/unit/plane/approvals-batch.test.ts
supersedes: none
---

**What.** The review's probes P1 and P2: a row accepted one by one after the plan (P1), or the same plan acted on twice (P2), made `checkAct` throw for the whole act, since a planned request no longer open looked like one the plan could not have named (finding F2). Nothing was written, and the rest of the batch waited.

**Why.** `checkAct` built its set of admissible requests from pending ones only.

**Result.** A request of the actor's own, matching the filter, that closed after the plan is now refused under `engram/approval/closed`, one `promote` deny event naming how it closed, and the act goes on. An id no plan could have named is still refused whole. The inspector now also plans again before acting and decides nothing when the digest moved, as the CLI's `--confirm` does.

**Consequence.** A batch act is idempotent in effect: a second run records closures, decides nothing twice.
