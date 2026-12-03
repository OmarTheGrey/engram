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
  - packages/core/test/db/backends.ts
  - "ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core"
supersedes: none
---

**What.** Timed the rebuild property on main (de4349ff) alone, in the core project, and in the core project beside the adapters project, with a probe timing each phase.

**Why.** To find the cause before fixing it.

**Result.** Postgres, 100 runs, 419 events: 15.8 s alone: migrating a fresh schema per run 9.4 s (94 ms a run), dropping it 4.4 s, opening 0.3 s, appending 1.25 s, comparing 0.46 s. DDL was 88%. SQLite: 1.1 s for 500 runs. In the core project alone the property took 25.9 s of its 30 s; beside the adapters project it timed out in both runs (46.3 s, 46.2 s reported), and items-at's "rebuilt-at-seq" property timed out once (30.2 s). The work per run is bounded (at most 30 events); the cost was committed schema DDL, slowing with load.

**Consequence.** Fix the per-run DDL, not the timeout.
