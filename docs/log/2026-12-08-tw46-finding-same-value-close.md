---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** `proposeFactContradictions` proposed closing an older fact when the newer one restated the same value with a later start.

**Why.** It passed every fact of the slot to card L6's `proposeSupersession`, which judges windows only; card TW7 treats an unchanged value as no write, so the close would end a fact that is still true.

**Result.** Candidates whose value equals the new one's under TW7's `sameValue` (strict normal form) are skipped. A test shows "Acme" against "  Acme " proposes nothing and "Globex" against "Acme" still proposes the close.

**Consequence.** None beyond the helper; TW7's own path already wrote nothing for a restatement.
