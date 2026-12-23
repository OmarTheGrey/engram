---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV18
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-23-gv9-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun at the merge step, on GV18 rebased over origin/post-dogfood 3d33180bf, its migration 18 included; the pin at 18.

**Why.** Migration 18 adds 20 migration rows per run. No segment is sealed in the check, so the cuts tables stay empty.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 740 to 760. Nothing else moved: keys shredded, wrapped-key persons per byte tier, live and byte tiers and the floor are as before. Only `outcomes_sha256` changes with it. sha256 861eaab1....

**Consequence.** Shred's residue is as before GV18.
