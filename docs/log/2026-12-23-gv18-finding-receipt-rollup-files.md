---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0010 removes an erased item's explanation rows, and the receipt's log check fails if any remain. A rollup made before the erasure had moved those rows (ids, scores, validity) into a file, so the receipt said "none in the explanations" while the file still held them, and its list of what it cannot prove named no rollup file.

**Why.** The limit was stated only in ADR 0038's amendment, which narrowed ADR 0010 without a consistency row.

**Result.** The receipt and `verify-receipt` now list rollup files written before the offboarding began (boundaries chained before its begin event), recomputed identically after a later rollup. ADR 0051's list carries the line; consistency row E15 pairs 0010 with 0038.

**Consequence.** No receipt over a rolled-up log is silent about its files.
