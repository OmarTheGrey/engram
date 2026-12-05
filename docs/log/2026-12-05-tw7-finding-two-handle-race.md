---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW7
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/slots.ts
  - packages/core/test/unit/twin/slots-review.test.ts
  - packages/core/src/plane/commit.ts
  - packages/core/test/property/slots.test.ts
supersedes: none
---

**What.** The independent review of card TW7 found that two keyed writes on two handles of one log could leave two open facts in a single-valued slot.

**Why.** `plannedWrite`'s basis covered only the new item's id (`basisNow`, `plane/commit.ts`), so a fact landing in the same slot through the other handle was not seen at commit.

**Result.** The reviewer's probe (concurrent `writeFact` calls on `backend.pair()`) failed 112 of 150 runs on SQLite and 18 of 25 on embedded Postgres, with only the person writing. The fix pass's own test reproduced it on both backends before the fix (`slots-review.test.ts`, section 1, and the property's two-handle case). After it, 150 runs pass on each backend and the property passes 600 runs.

**Consequence.** The slot is checked again under the log's lock (`PlannedWrite.recheck`).
