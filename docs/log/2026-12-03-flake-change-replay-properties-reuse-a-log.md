---
date: 2026-12-03
author: claude-agent
type: change
card: FLAKE
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/db/backends.ts
  - packages/core/test/db/backends.test.ts
  - packages/core/test/replay/rebuild.test.ts
  - packages/core/test/replay/items-at.test.ts
supersedes: none
---

**What.** `logEmptier(db)` in the test backends deletes every row of every table but `schema_migrations`, children before parents, in one transaction; the rebuild property and items-at's two properties migrate one log per backend and empty it before each run.

**Why.** Per-run schema creation, migration and drop was 88% of the rebuild property's Postgres time and timed it out under load.

**Result.** Postgres, the rebuild property: 15.8 s to 1.8 s alone (probe), 25.9 s to 4.4 s in the core project alone; items-at's properties 24.9 s and 11.9 s to 2.9 s and 3.1 s. No file under `packages/core/src` changed; the shared 30 s timeout is unchanged.

**Consequence.** Another property that opens a bare database per run (no chain keeper, no sealing, no Plane) can reuse `logEmptier`.
