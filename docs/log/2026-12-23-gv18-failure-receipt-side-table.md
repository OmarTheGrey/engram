---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** The receipt's count of rollup files made before an offboarding read the side table `rollups`, which is not chained and which no verification reads. Anyone with write access to the database could delete its rows before an erasure and the receipt would drop the limit silently. The new test, which deletes those rows first, failed: no entry about rollup files.

**Why.** The first fix pass took the table as the record of rollups; the chain's rollup boundaries are the record the log vouches for.

**Result.** Fixed: `rollupsBefore` counts chain entries of kind `rollup` before the begin event's position. A deleted boundary breaks the chain, which the receipt and `verify-receipt` refuse.

**Consequence.** A statement a receipt signs rests on chained data only.
