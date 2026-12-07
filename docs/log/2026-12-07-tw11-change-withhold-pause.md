---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/withhold.ts
  - packages/core/src/plane/withhold.ts
  - packages/core/src/plane/read.ts
  - packages/core/test/unit/plane/withhold.test.ts
  - packages/core/test/property/invariants.test.ts
  - "make test-one T=packages/core/test/unit/plane/withhold.test.ts"
  - packages/core/test/unit/plane/withhold-ask.test.ts
supersedes: none
---

**What.** Card TW11: a person withholds an item or a facet of their person scope from every reader but themself, or pauses their twin: side table `withholds` (migration 10), `Plane.withhold`, `release`, `pause`, `resume`, `withholds`, five routes, `engram withhold | pause | resume`, a terminal screen, MCP tools `twin_withhold` and `twin_withholds`, the skill's loop.

**Why.** MemCtrl's Withhold, missing (`02-litreview.md`, d1).

**Result.** A colleague, and card TW13's ask, is answered as for an item never shared. Pilot-run code edited: core `plane/read.ts`, `plane.ts`, `index.ts`, `db/migrate.ts`, `visible.ts`, `oracle.ts`, `dogfood.ts`, `side-tables.ts`, `supersede.ts`, `diff.ts`, `portable.ts`, `receipt.ts`, `log/sqlite-bytes.ts`, `policy/cases.ts`, and in `plane/` `who-can-read`, `lint`, `findings`, `scopes`, `explain-absent`, `attestations`, `export`, `promote`, `procedures`; server `routes.ts`, `contract.ts`. Registered bytes: main's golden reproduced; fixture runs identical, zero new calls; every MANIFEST row rerun, only `h1-leakage` and both residue rows moved.

**Consequence.** Cards TW10 and TW13 build on it.
