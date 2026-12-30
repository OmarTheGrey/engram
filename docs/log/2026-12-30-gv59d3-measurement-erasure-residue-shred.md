---
date: 2026-12-30
author: claude-orchestrator
type: measurement
card: GV59
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-26-gv21-measurement-erasure-residue-shred.md
---

**What.** The shred row after migrations 23 and 24, on 030fd793b; the pin at 24.

**Why.** Searched per person: two migration rows and the erasure count, 40 rows of `approval_events`, none of `former_contents` or `approval_fill` once the persons had gone. No erased text or hash was in them.

**Result.** Every run, on SQLite and embedded Postgres and for each of the four stores: `searched.log-other` 840 to 900 and `searched.projection` up 800. Nothing else moved: keys shredded, wrapped keys in the bytes, live and byte tiers and the floor. Only `outcomes_sha256` changes with it. sha256 67e7e454....

**Consequence.** Shred's residue, in the tables and in the raw bytes, is as it was before the two migrations.
