---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV5
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-23-gv4-measurement-erasure-residue-shred.md
---

**What.** The shred row rerun alone at merge, after the redaction row, on GV5 rebased over GV4 (f95960d08), its migration 16 included; the pin at 16.

**Why.** Migration 16 adds 20 migration rows per run, and the text index's tables join the projection tier.

**Result.** Every run: `searched.log-other` 700 to 720; `searched.projection` 2,020 to 4,540 on SQLite and to 10,020 on Postgres. No residue count moved in any tier, live or byte, on either backend or store: a sealed item holds no word in the index, and secure delete on FTS5 leaves none of an erased item's on SQLite. sha256 5fa236a5....

**Consequence.** The two rows moved together, as the pin's test requires; the text index adds nothing a shred leaves behind on disk.
