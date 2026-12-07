---
date: 2026-12-07
author: claude-orchestrator
type: finding
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts\n  - packages/core/src/plane/promote.ts\n  - packages/core/src/plane/approvals.ts\n  - packages/core/src/plane/procedures.ts\n  - packages/core/test/unit/plane/withhold-side-doors.test.ts\nsupersedes: none
---

**What.** The review (F1, blocking): a grantee asking to promote, refuse a request for, or admit a withheld item was told the person scope and that grants exist, where a missing id names neither. `canReach` and its callers ignored withholds.

**Why.** Decision 9 of the ADR listed the read paths and `visible.ts`, not the acts that take an id and check reach themselves.

**Result.** Each act now takes the item through `unlessHeld` before deciding. The new test compares Sam's answers and visible events on a withheld id with those on a missing id; with `unlessHeld` disabled it fails.

**Consequence.** Any later act that names an item by id passes it through `unlessHeld`.
