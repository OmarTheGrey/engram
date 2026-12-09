---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW10
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - scripts/test/core-determinism-rule.test.ts
  - scripts/test/pi-import-rule.test.ts
supersedes: none
---

**What.** In one run of the four projects the review saw `scripts/test/core-determinism-rule.test.ts` fail with ENOENT on a `.lint-probe` file in `packages/core/src`.

**Why.** `scripts/test/pi-import-rule.test.ts` writes a temporary probe file into `packages/core/src` and removes it; the determinism rule, walking the same folder at the same time, lists the file and then finds it gone.

**Result.** Run alone it passes, 66 of 66. This card's own runs of the projects passed.

**Consequence.** Belongs to the card that owns the two rules: the probe should live outside the walked tree.
