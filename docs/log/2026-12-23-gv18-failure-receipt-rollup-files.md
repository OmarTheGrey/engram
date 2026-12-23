---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/receipt.test.ts
supersedes: none
---

**What.** The card asked for the rollup's limit to be stated beside ADR 0051's list; the build stated it only in ADR 0038 and left the receipt silent. The new receipt test failed first: no entry about rollup files in `cannot_prove`.

**Why.** The build read "beside ADR 0051's list" as a sentence in the amendment, and did not follow the rows a rollup moves into the erasure path that removes them.

**Result.** Fixed: the receipt's entry, its test (named when a rollup came before the erasure, absent on a log never rolled up, unchanged by a rollup after), ADR 0051's bullet and row E15.

**Consequence.** A change that moves rows out of the log is checked against ADR 0010's offboarding and the receipt.
