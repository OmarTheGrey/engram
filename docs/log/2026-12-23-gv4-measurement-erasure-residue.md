---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV4
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-21-gv3-measurement-erasure-residue-rows.md
---

**What.** The redaction row rerun alone at merge, on GV4 rebased over PC14 (351738f67), its migration 15 included; the pin at 15.

**Why.** Migration 15 adds 20 migration rows per run, and the reach epoch row joins the projection tier.

**Result.** Every run: `searched.log-other` 280 to 300, `searched.projection` 2,000 to 2,020. No live tier moved. SQLite's byte tiers fall, since the epoch row's writes reuse free pages and move the checkpoint: the main file's residue of exposed canaries for files 140 to 114, Letta 151 to 125, MCP memory 151 to 125, Mem0 142 to 119; the WAL for Letta 125 to 124, MCP memory 125 to 124, Mem0 129 to 123; any tier for files 140 to 138, MCP memory 151 to 148. Postgres unchanged. sha256 07ecc070....

**Consequence.** The fall is page reuse, not erasure; the receipt's slack check and `engram erase --reclaim` stand as before.
