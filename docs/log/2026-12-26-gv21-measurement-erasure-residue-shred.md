---
date: 2026-12-26
author: claude-orchestrator
type: measurement
card: GV21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-25-gv10-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun after the redaction row, on the same tree (09eab29c3), card GV21's migration 22 included; the pin at 22.

**Why.** Migration 22, the lease's table, adds 20 migration rows per run.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 820 to 840. Nothing else moved: keys shredded, wrapped-key persons per byte tier, live and byte tiers and the floor are as before. Only `outcomes_sha256` changes with it. sha256 042de1eb....

**Consequence.** Shred's residue is as before GV21; the two rows moved together, as the pin's test requires.
