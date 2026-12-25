---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV10
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-24-gv19-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun at the merge step, after the redaction row, on GV10 over origin/post-dogfood a58ff370f (703ebc13d), its migration 21 included; the pin at 21.

**Why.** Migration 21 adds 20 migration rows per run.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 800 to 820. Nothing else moved: keys shredded, wrapped-key persons per byte tier, live and byte tiers and the floor are as before. Only `outcomes_sha256` changes with it. sha256 ae52a8bc....

**Consequence.** Shred's residue is as before GV10; the two rows moved together, as the pin's test requires.
