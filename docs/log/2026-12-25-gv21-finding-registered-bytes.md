---
date: 2026-12-25
author: claude-orchestrator
type: finding
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - packages/core/test/bench/guard-round-trips.test.ts
supersedes: none
---

**What.** The registered bytes after card GV21. The nineteen runner fixtures and `make bench BENCH=gatemem`: zero new calls, each exit 0. Twenty-one MANIFEST rows that drive the plane, rerun by their scripts: twenty byte for byte (h1-gate-mutation-audit, 35 of 37 mutants killed as before, h1-gatemem-reach, h1-leakage, h1-redteam, h1-quint-trace-replay, h3-fault-injection, h3-lint-floor and h2-longmemeval-ttl among them); h1-crosswalk moved, for a test's title (its own measurement entry).

**Why.** The plan's rule 7: registered runs use SQLite, which has no `Db.prefetch`, take no lease, and keep their statements and order.

**Result.** No hypothesis result moved. Not rerun: both erasure-residue rows (migration 22 moves them, the merge step regenerates them), h2-perf-budget (a measurement, Backlog) and h2-cedar-properties (needs the cvc5 executable; no policy code changed).

**Consequence.** Until the merge step, `test_h3_erasure_residue.py`'s migration count fails: expected.
