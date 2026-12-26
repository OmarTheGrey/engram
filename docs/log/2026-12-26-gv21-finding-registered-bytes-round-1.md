---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV21
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - fixtures/mutants/I1H-store-delete-skipped.json
  - packages/core/src/plane/store-change.ts
supersedes: docs/log/2026-12-25-gv21-finding-registered-bytes.md
---

**What.** The registered bytes after the first review's fixes, rebased on card GV46. The nineteen runner fixtures and `make bench BENCH=gatemem`: zero new calls, each exit 0. The twenty-one MANIFEST rows that drive the plane, rerun by their scripts: every one byte for byte, h1-gate-mutation-audit (35 of 37 mutants killed), h1-quint-trace-replay, h1-leakage and h1-crosswalk among them.

**Why.** The plan's rule 7. Registered runs use SQLite, take no lease and so have no fence, and the store helpers return the store's own promise.

**Result.** No result moved. The mutant I1H-store-delete-skipped names the line it changes, now `storeDelete`, so its fixture's text was rewritten; its verdict and the row's bytes are the same. Not rerun: both erasure-residue rows (the merge step), h2-perf-budget and h2-cedar-properties, as before.

**Consequence.** Until the merge step `test_h3_erasure_residue.py`'s migration count fails: expected.
