---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt-purge-limit.test.ts
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
supersedes: none
---

**What.** An erasure receipt states `conditional_delete` for a store whose purge is not one step, with a limit naming the window, and the two residue configs add one limit sentence.

**Why.** The card: a store that cannot do it atomically says so through a capability, and the residue and receipt limits name it.

**Result.** Mem0 gets "best-effort", a store with no method "none"; an atomic store gets neither field nor limit (4 tests). The receipt row uses the fake, so it does not move.

**Consequence.** The residue rows move by that sentence only (their measurement entries).
