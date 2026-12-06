---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/withhold-workload.ts
supersedes: none
---

**What.** The byte-for-byte workload's first run on main failed: `scopeDiff` refused its query, and later `tsc` refused the workload's item helper's type.

**Why.** A diff's points are objects (`{ at }` or `{ seq }`), not bare times; and the item helper's partial type does not accept a record content through a spread.

**Result.** The points were wrapped and the helper's argument cast; the golden was written again by main's code at 21f37396, before any card change, and the acceptance test reproduces it byte for byte.

**Consequence.** None.
