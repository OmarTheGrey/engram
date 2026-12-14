---
date: 2026-12-14
author: claude-orchestrator
type: change
card: GV3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
  - packages/core/src/events.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/retention.ts
  - packages/core/test/unit/plane/indexed-projection.test.ts
  - packages/core/test/bench/count.test.ts
supersedes: none
---

**What.** Migration 14: item columns (scope, owner, class, validity, own-ttl expiry, keyed content digest, last retiring rule), a grant index, `item_counts`, `read_counts` and a one-row `projection_head`, each kept by `project` in the append's transaction and recomputed by `rebuild()`. A read reaches by two indexed queries and rereads under the lock only items named since its snapshot; `out_of_reach` is the head's count less the reach; retired content is looked up by digest; retention reads counters.

**Why.** Card GV3: every call read whole tables (card X15's three backlog rows, now closed).

**Result.** The oracle test, both backends, both erasure modes: every decision, event and explanation byte for byte the scans'. Presets unchanged; no option, no `schema_version` move. Pilot-run code edited: read.ts, write.ts, retention.ts, events.ts, items.ts, migration 14. Registered bytes: the fixture replays and GateMem bench make zero new calls; test-repro moved only the two erasure-residue rows (measurement entry).

**Consequence.** GV4 to GV6 build on these indexes.
