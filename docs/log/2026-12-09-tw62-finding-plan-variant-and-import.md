---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW62
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/core/src/plane/person-acts.ts
  - packages/core/test/unit/plane/person-acts.test.ts
supersedes: none
---

**What.** Two gaps generator 8 found. `planVariant` used `Math.floor(pick / 7) % 4` over picks 0 to 7, so every generator sent the right plan and none met `engram/delegated/plan` or `engram/delegated/stale`. And `Plane.importAsPerson` did not check its caller is a person in their own person context, so the import actor's model key could import as `import:import:person:dana`.

**Why.** Both left refusals unexercised or open.

**Result.** `planVariant` uses `pick / 2`: half right, a quarter none, a quarter stale. Accountable agent acts per default run fell to 65, 156, 24 and 65 for generators 3, 5, 6 and 7, from the 126, 279, 51 and 106 the invariants entry quoted. The import is refused under `engram/import/person`, unit tested.

**Consequence.** The invariants entry's counts are superseded by these.
