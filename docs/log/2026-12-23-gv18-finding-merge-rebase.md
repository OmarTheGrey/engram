---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/receipt.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** The merge step rebased GV18 onto origin/post-dogfood 3d33180bf (GV9's schema change, GV49, PC15). The seven commits after the failing tests were folded into one first, so the conflicts were resolved once; the folded tree was byte for byte the branch head.

**Why.** Four files conflicted: the migration list, `receipt.ts` (GV9's label limit and GV49's facet commitment beside GV18's rollup count, all three kept as arguments of `receiptLimits`), ADR 0038 (GV9's amendment and GV18's, both kept in date order) and `consistency.md`.

**Result.** GV9 had taken row E15 without raising the count of pairs checked; GV18's row is now E16 and the count 265. The two earlier GV18 entries that name "row E15" mean this row E16.

**Consequence.** Only the segment's label needed new logic (its own decision entry).
