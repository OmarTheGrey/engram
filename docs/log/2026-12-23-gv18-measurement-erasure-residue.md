---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV18
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-23-gv9-measurement-erasure-residue.md
---

**What.** The redaction row rerun at the merge step, on GV18 rebased over origin/post-dogfood 3d33180bf, its migration 18 included; the pin at 18.

**Why.** Migration 18 adds 20 migration rows per run (one per person scope searched). Its two tables, `rollups` and `segments`, stay empty: the check makes no cut.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 340 to 360. Nothing else moved: no live tier, no byte tier, no retained count, no floor. Only `outcomes_sha256` changes with it. sha256 dd6736f5....

**Consequence.** Erasure's residue is as before GV18; the receipt's slack check and `engram erase --reclaim` stand.
