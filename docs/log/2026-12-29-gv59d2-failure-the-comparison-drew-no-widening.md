---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59d2
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/approval-reads.test.ts
  - packages/core/src/plane/item-events.ts
  - packages/core/src/plane/request-events.ts
supersedes: none
---

**What.** The comparison with the frozen code passed 150 random logs and then failed its own count: none held a promotion into another scope.

**Why.** It drew item numbers at random, so most acts named an item that was not there.

**Result.** With acts on items the log holds, three defects of the new code showed. The timeline of one item answered to the id of a new version its reader may not see. A request that another item closed, by naming it as its source, stayed open. A request on a version moved into a scope that asks no review was missing from a batch. Each is mended and drawn since.

**Consequence.** The property now fails when any kind of act it claims to cover was never drawn, on both databases.
