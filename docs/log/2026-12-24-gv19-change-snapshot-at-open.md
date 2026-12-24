---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/snapshot.ts
  - packages/core/src/events.ts
  - packages/core/test/property/snapshot.test.ts
  - packages/core/test/unit/log/snapshot.test.ts
  - packages/cli/test/log-rebuild.test.ts
supersedes: none
---

**What.** Each rollup and seal saves the projection (items with every column, grants, counts, read counts, head, reach epoch, text index rows) compressed in `projection_snapshots`; the boundary carries its digest. `rebuild()` loads the latest snapshot the chain vouches for and replays only the tail; the shared opener does so when a cut log's projection is lost or behind. `engram log rebuild` and `engram_log_rebuild` rebuild in place.

**Why.** F11: a cold rebuild grew with the whole history.

**Result.** Snapshot plus tail equals a full replay byte for byte on both backends under redaction and shred, replaying exactly the tail; six tampers refused and named, each falling back. Red checks recorded. Pilot-run code edited: `packages/core/src/events.ts`, `plane/principal.ts`, `plane/text-index.ts`, `plane/offboard.ts`, `residue.ts`, `log/rollup.ts`, `log/segment.ts`, a migration. Registered bytes: see the gates entry.

**Consequence.** Rebuilding a cut log's projection replays only its tail; an open that finds it current replays nothing.
