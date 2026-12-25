---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/src/plane/text-index.ts
  - packages/core/test/unit/log/snapshot.test.ts
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** Rebased on card GV19 (#365), which took migration 20: card GV10's migration is 21. GV19's projection snapshot keeps `item_counts` rows; it now keeps them with their stated level and category, as `SNAPSHOT_VERSION` 2. A version 1 snapshot is refused at its file check and the load falls back to a full replay; the next cut saves a version 2. GV19's sigma re-index and text row restore use the item's partition (scope, class and label).

**Why.** A version 1 snapshot restored into the rekeyed table would lack two columns. Refusing it reuses GV19's checked fallback.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). GV19's unit tests and snapshot property pass on both backends; its sigma test applies migration 21 before 20.

**Consequence.** None for a log never cut.
