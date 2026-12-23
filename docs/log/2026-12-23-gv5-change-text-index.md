---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/db/migrate.ts
  - packages/core/src/events.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/text-index.test.ts
  - packages/cli/test/text-index.test.ts
  - packages/mcp/test/text-index.test.ts
supersedes: none
---

**What.** Migration 16: the plane's text index, kept by `project` in the append's transaction and rebuilt by `rebuild()`. Under `retrieval: { pipeline: "index" }` a guard's fetch asks it over the partitions of the asker's readable scopes, ranked by matched words and cut at 1,000, each item's words its `term:<word>` components. Surfaces: `--retrieval index` on guard, serve, mcp and mcp install; doctor's check; memory_guard's `matched`.

**Why.** Card GV5: the fetch stage may not scan the store at 100,000 items.

**Result.** The card's test passes on both backends (22 tests). Presets keep their decisions: the option is absent from every preset and registered config, and Plane.read is unchanged. Pilot-run code edited: read.ts, events.ts, migration 16. Registered bytes: runner replays and the GateMem bench rerun; the erasure-residue rows move with the migration, for the merge step.

**Consequence.** Cards GV7 and GV10 act on the fetch's limit and partitions.
