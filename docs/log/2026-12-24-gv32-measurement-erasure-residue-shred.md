---
date: 2026-12-24
author: claude-orchestrator
type: measurement
card: GV32
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-23-gv18-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun at the merge step, after the redaction row, on GV32 rebased over origin/post-dogfood f7c7fe95f, its migration 19 included; the pin at 19.

**Why.** Migration 19 adds 20 migration rows per run; `governance_heads` stays empty.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 760 to 780. Nothing else moved: keys shredded, wrapped-key persons per byte tier, live and byte tiers and the floor are as before. Only `outcomes_sha256` changes with it. sha256 7749a2e5....

**Consequence.** Shred's residue is as before GV32; the two rows moved together, as the pin's test requires.
