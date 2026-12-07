---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/grants.ts\n  - packages/core/src/plane/confirm.ts\n  - packages/core/src/plane/write.ts\n  - packages/core/src/plane/approvals.ts\n  - packages/core/test/unit/plane/withhold-side-doors.test.ts\nsupersedes: none
---

**What.** The review (F3): a member of the person scope (Hana) could tell a withheld item from a missing one through a grant change, a promotion, a confirmation and its check (`engram/confirm/owner` against `/unknown`), a write under the same id, and the approval queue.

**Why.** These acts gate on `readableScope`, which membership satisfies.

**Result.** Grants, confirm, its check, promote and approvals go through `unlessHeld`, and the queue lists a withheld candidate to its owner only. A write under a withheld id is judged with the person scope removed from the writer's memberships, so it answers as one by a writer the item is out of reach of. Answering as for a free id would let it land over the item. Each case is tested.

**Consequence.** The ADR's "whatever membership" claim holds for acts by id.
