---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/snapshot.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/db/backends.test.ts
  - Makefile
supersedes: none
---

**What.** The gates of the card, and what the snapshot moved in other tests: the offboarding's statement count rises by one (the DELETE of the snapshots, 70 to 71), `logEmptier`'s test fills the new table, the reach key's statement in `guard-plans.test.ts` reads the generation, and `make test-invariants` runs the snapshot property.

**Why.** The registered bytes (the plan's rule 7): no registered run cuts, so no snapshot exists in one.

**Result.** Registered bytes: the 19 configs of `RUNNER_FIXTURES` replayed with zero new calls, and `make bench BENCH=gatemem`, each exit 0; no MANIFEST row moved; no preset decision changed. `make test-invariants` exit 0; the core project's other failures were timeouts under load and passed alone (the load entry). The erasure-residue rows' migration pin fails until the merge step regenerates them.

**Consequence.** The merge step renumbers migration 19 and regenerates both residue rows.