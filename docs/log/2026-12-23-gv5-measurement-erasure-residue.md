---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV5
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-23-gv4-measurement-erasure-residue.md
---

**What.** The redaction row rerun alone at merge, on GV5 rebased over GV4 (f95960d08), its migration 16 included; the pin at 16.

**Why.** Migration 16 adds 20 migration rows per run, and the text index's tables join the projection tier.

**Result.** Every run: `searched.log-other` 300 to 320; `searched.projection` 2,020 to 4,540 on SQLite and to 10,020 on Postgres. No live tier moved. SQLite's byte tiers move with page reuse: the main file's residue of exposed canaries for files 114 to 120, Letta and MCP memory 125 to 128, Mem0 119 to 120; the WAL for files 126 to 110, Letta and MCP memory 124 to 111, Mem0 123 to 111; any tier for files 138 to 126, MCP memory 148 to 132, Mem0 157 to 156. Postgres unchanged. sha256 ed248275....

**Consequence.** Page reuse, not erasure; the receipt's slack check and `engram erase --reclaim` stand.
