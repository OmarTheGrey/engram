---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/doubles-delete-if.test.ts
  - packages/core/test/property/invariants.test.ts
  - packages/core/test/unit/plane/cross-handle.test.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/runner/test/request-identity.test.ts
supersedes: docs/log/2026-12-03-cdel-decision-test-doubles.md
---

**What.** Every store double that overrides `delete` now overrides `deleteIf` alike, in 14 files, and a source scan fails when a file of doubles has fewer `deleteIf` than `delete` overrides (review finding CDEL-1).

**Why.** The first pass fixed only the doubles whose tests failed; the invariants' two-handle walk then let the purge bypass its scheduling points and crashes, so the I1H property no longer interleaved the window this card is about.

**Result.** The walk's double (a lead-owned file; only the double changed) passes the points the purge's read and delete passed before the card, in that order, so the scheduler's draws are unchanged. The runner's two stores that change what they read compare that view. The scan fails on the old walk ("1 delete, 0 deleteIf") and passes now.

**Consequence.** ADR XXXX decision 7 corrected; PR.md asks for a second look at the walk.
