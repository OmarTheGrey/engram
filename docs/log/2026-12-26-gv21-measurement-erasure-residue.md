---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-25-gv10-measurement-erasure-residue.md
---

**What.** The redaction row rerun with card GV21's migration 22, on GV21 over card GV34 (09eab29c3); the pin at 22.

**Why.** Migration 22, the lease's table, adds 20 migration rows per run.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 420 to 440. Nothing else moved: no live or byte tier, retained count or floor. Only `outcomes_sha256` changes with it. sha256 d9a86e75....

**Consequence.** Redaction's residue is as before GV21. What the card changed after that commit keeps its state in memory and writes nothing new to a log or a store.
