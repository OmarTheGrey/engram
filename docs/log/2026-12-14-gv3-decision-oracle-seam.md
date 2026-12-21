---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV3
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/test/helpers/projection.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
supersedes: none
---

**What.** The unindexed path lives in the test (`test/helpers/projection.ts`, `UNINDEXED`), not in core. Core gains one seam, `useProjectionReads` in `items.ts`: a handle may register replacements for the nine projection reads (reach, its count, the second look, the total, retention's items and usage, the active count, retired content, the head). The oracle test runs two logs in lockstep, one indexed and one over the scans, and compares results, events and explanation rows after every step.

**Why.** The card keeps the unindexed path in the test as the oracle. Comparing whole logs between the two paths shows byte for byte equality of decisions, reasons and explanations, which comparing the reads alone would not. Nothing outside the test registers the seam.

**Result.** Breaking the pattern holders, or the second look under the lock, fails the test (both tried and reverted).

**Consequence.** GV4 and GV5 can reuse the oracle.
