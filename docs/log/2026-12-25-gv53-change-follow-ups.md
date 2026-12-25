---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV53
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV53.md
  - Makefile
  - scripts/test/invariants-target.test.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/batch.ts
  - packages/core/src/log/snapshot.ts
  - packages/core/src/log/cut.ts
  - packages/server/src/routes.ts
  - packages/cli/src/tools/local.ts
  - packages/core/test/property/deadline.test.ts
  - packages/core/bench/guard.ts
supersedes: none
---

**What.** Timing parity (card GV8's property and route test) joins `make test-invariants`. Of 48 review points, 23 fixed: durability on GET /viewer, judged by doctor in its own words, its verdict recomputed; RecordFailed's cause kept and counted; rank-cut named on every why-not surface; a read limit in the thirteenth property; the oracle reach filtered whole; `snapshotChars` an upper bound; a pairwise merge for a build's scopes; the GV18-layout label named; `h2-table/2`; deadline cells in GV2's harness; documents reworded. Seven were done, eighteen left, eight of them to card GV54 (GV53.md's triage).

**Why.** Gate C; the round's final reviews.

**Result.** Pilot-run code edited: packages/core/src/items.ts, packages/core/src/plane/principal.ts, packages/core/src/plane/batch.ts. Registered bytes: the 19 runner fixtures and `make bench BENCH=gatemem` replayed with zero new calls; the MANIFEST rows reproduced (gv53-measurement-data-gated-rows, gv53-finding-registered-bytes). Every option is absent from the presets.

**Consequence.** Status lines and the roadmap name every merge.
