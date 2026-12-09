---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW24
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/core/src/ingest.ts
  - packages/core/test/unit/plane/approvals-batch.test.ts
supersedes: none
---

**What.** A batch is a filter on the approval queue, never a record of its own: its batch id and reader are read back from each staged row's provenance ref (card TW21's `ingestRef`), its facet from a profile fact's content (card TW6), and, since the review's fix pass, its provenance kind from the item. No table, no event field, no schema change.

**Why.** Card TW24 made this choice on 2026-12-08 and `approvals.ts` cited an entry that was never written (review finding F4). A side table would duplicate what every row already carries, and could disagree with it after a rewrite; the projection reads the item as it stands.

**Result.** The citation in `approvals.ts` names this entry. The plan, the queue's filter and the acts derive the batch the same way.

**Consequence.** A row whose ref is rewritten leaves its batch; a stale plan is refused as stale or closed.
