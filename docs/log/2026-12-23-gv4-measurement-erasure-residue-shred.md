---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV4
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-21-gv3-measurement-erasure-residue-rows.md
---

**What.** The shred row rerun alone at merge, after the redaction row, on GV4 rebased over PC14 (351738f67), its migration 15 included; the pin at 15.

**Why.** Migration 15 adds 20 migration rows per run, and the reach epoch row joins the projection tier.

**Result.** Every run: `searched.log-other` 680 to 700, `searched.projection` 2,000 to 2,020. No residue count moved in any tier, live or byte, on either backend or store: with secure delete nothing survives on SQLite beyond the record a store refuses to delete, and Postgres's unread pages stay as they were. sha256 3b9c9e4f....

**Consequence.** The two rows moved together, as the pin's test requires; the principal snapshot adds nothing a shred leaves behind on disk.
