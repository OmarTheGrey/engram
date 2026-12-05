---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW21
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/TW8.md
  - packages/server/src/erase.ts
supersedes: none
---

**What.** Card TW21 depends on card TW8's register of person-keyed stores, which had not merged when card TW21 was built.

**Why.** The card registers the source cache in that register for erasure.

**Result.** TW8 is wave 1 and not started; its register is of side tables inside the log, deleted in the offboarding's transaction, while the cache is files outside it. The cache's erasure is wired into the offboarding's sequence directly (`eraseIngestCache` after `offboard`, before the receipt), tested by CLI and route.

**Consequence.** Card TW8, or TW29's check of the list, names the cache in the register.
