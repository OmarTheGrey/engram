---
date: 2026-12-24
author: claude-orchestrator
type: measurement
card: GV32
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-23-gv18-measurement-erasure-residue.md
---

**What.** The redaction row rerun at the merge step, on GV32 rebased over origin/post-dogfood f7c7fe95f, its migration 19 included; the pin at 19.

**Why.** Migration 19 adds 20 migration rows per run (one per person scope searched). Its table, `governance_heads`, stays empty: nothing writes it before card GV32b.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 360 to 380. Nothing else moved: no live tier, no byte tier, no retained count, no floor. Only `outcomes_sha256` changes with it. sha256 489655e3....

**Consequence.** Erasure's residue is as before GV32; the receipt's slack check and `engram erase --reclaim` stand.
