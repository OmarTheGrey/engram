---
date: 2026-12-03
author: claude-agent
type: finding
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/replay/rebuild.test.ts
  - packages/core/test/replay/items-at.test.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core"
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/adapters"
supersedes: none
---

**What.** The card's acceptance: the core project three times in a row while the adapters project ran beside it, on the fix (a4bbb8fd), against two such runs on main.

**Why.** To show the fix holds under the load that broke it.

**Result.** Main: 4,287 and 4,288 passed, 2 and 1 failed, each a Postgres replay timeout. Fix: 4,291 passed, 1 skipped, 0 failed, three times (core walls 96 s, 67 s, 91 s); the rebuild property took 4.9, 5.4 and 5.8 s on Postgres, items-at's two 3.6 to 4.6 s. Core's other Postgres test files: per-file median time ratio, fix over main, 0.74 alone and 1.08 under load, none slower by more than 1.5 times under load; the machine is shared, and the sum of those tests moved from 326 s to 488 s between two runs of the same code.

**Consequence.** The roadmap's open finding is closed.
