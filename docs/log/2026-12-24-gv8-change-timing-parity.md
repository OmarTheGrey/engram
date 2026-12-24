---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/property/timing-parity.test.ts
  - packages/server/test/timing-parity-route.test.ts
  - packages/core/src/plane/withhold-table.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/items.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/bench/guard.ts
  - research/scripts/perf_budget.py
supersedes: none
---

**What.** Timing parity for a guard without candidates. The property (both backends) and the route property (`POST /guard`, files store, background adoption) compare logs that differ only in hidden items: statements, rows, bodies parsed, hashes, answers, response bytes and store calls equal. A read now seeks the withhold rows of the persons in its reach; lineage ids are read only for items in reach; withheld counts on by-id paths look at withheld persons' scopes alone; other callers' lookups seek by owner. The harness gains `--parity`; the config a parity block; perf_budget.py its verdict.

**Why.** Card GV8, gate C: a colleague timing the guard must not learn what was not shared.

**Result.** Both properties failed first, then pass; guard plans pass with withholds guarded. Pilot-run code edited: `items.ts`, `plane/read.ts`, `plane/withheld.ts`, `policy/withhold.ts`. Registered bytes: unmoved (gv8-finding-registered-bytes). Registered presets: decisions byte for byte, no option added.

**Consequence.** The parity measurement is backlog.
