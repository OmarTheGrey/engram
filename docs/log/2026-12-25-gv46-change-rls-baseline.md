---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV46
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/bench/src/rls/run.ts
  - packages/bench/test/rls-baseline.test.ts
  - research/tests/test_rls_baseline.py
  - Makefile
supersedes: none
---

**What.** `make rls-baseline`: the benchmark written through the plane into an embedded Postgres, two row-level-security roles and a pre-filter over the plane's own tables, every probe asked of each path in date order, judged by the benchmark's oracle.

**Why.** Card GV46, experiment E4.

**Result.** 12 vitest and 12 pytest cases pass; every finished run gave the same figures. One count was added after the first run was read: how the guard and the exploratory full policy compare once items the asker owns are left out. Pilot-run code edited: none. Registered bytes: none moved, since no core, server or preset file changed. The claims ledger's claim on guard models and row-level security is split in two.

**Consequence.** No migration, no schema change, no policy option.
