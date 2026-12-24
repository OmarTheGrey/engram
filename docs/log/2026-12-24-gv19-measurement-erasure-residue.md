---
date: 2026-12-24
author: claude-orchestrator
type: measurement
card: GV19
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-24-gv32-measurement-erasure-residue.md
---

**What.** The redaction row rerun at the merge step, on GV19 rebased over origin/post-dogfood 89de15c2a (dad014ccf), its migration 20 included; the pin at 20.

**Why.** Migration 20 adds 20 migration rows per run (one per person scope searched). `projection_snapshots` stays empty: the check makes no cut.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 380 to 400. No live tier, retained count or floor moved, and Postgres is otherwise unchanged. SQLite's WAL moves with page reuse: files' text residue 54 to 55; Mem0's residue of exposed canaries 117 to 118, and at offboarding 132 to 131. sha256 608ba4d0....

**Consequence.** Page reuse, not erasure: the offboarding's added DELETE and the new column change the pages written. The receipt's slack check and `engram erase --reclaim` stand.
