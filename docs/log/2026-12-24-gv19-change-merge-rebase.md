---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/test/db/schema-v3.test.ts
  - packages/core/test/unit/log/snapshot.test.ts
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** The merge step rebased GV19 onto origin/post-dogfood 89de15c2a (GV32, GV6, GV8 merged since). Card GV32 took migration 19, so the snapshot's migration is 20, every reference renamed. Conflicts kept both sides: `governance_heads` beside `projection_snapshots` in the migration list, side-table register and `logEmptier` test; GV6's `durability` and `guardBatch` beside `projectionAtOpen`; `make tui-video` regenerated.

**Why.** `schema-v3.test.ts` asserted GV32's migration was the last; it now checks it follows GV18's, its intent.

**Result.** No logic changed beyond the renumbering. Pilot-run code edited: none at the merge step. Registered bytes: the 19 runner fixtures replayed with zero new calls and `make bench BENCH=gatemem` (predictions sha256 9f24b09c...), each exit 0; both erasure-residue rows regenerated (their measurement entries).

**Consequence.** The next free migration id is 21.
