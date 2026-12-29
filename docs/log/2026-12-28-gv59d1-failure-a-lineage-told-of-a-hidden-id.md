---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - packages/core/test/property/hidden-work.test.ts
supersedes: none
---

**What.** A guard's cost told whether an item it returned descends from one its asker may not see (review finding B2).

**Why.** The guard asked about lineage ids in a statement of its own, and only when there were any.

**Result.** An item with an empty lineage took one statement fewer than one naming a hidden id. On Postgres that was a round trip, which an asker can time. The ids are now read in the statement that reads the returned items, so nothing, a hidden id and an id never held cost the same, and a guard stays at three round trips.

**Consequence.** A statement run only when something is there is a channel whenever the something can be hidden.
