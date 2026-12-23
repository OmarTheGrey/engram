---
date: 2026-12-23
author: claude-orchestrator
type: measurement
card: GV9
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-23-gv5-measurement-erasure-residue.md
---

**What.** The redaction row rerun alone at merge, on GV9 rebased over GV5 (df6a5bed0), its migration 17 included; the pin at 17.

**Why.** Migration 17 adds 20 migration rows per run; the label's two columns sit in the items rows already scanned.

**Result.** Every run: `searched.log-other` 320 to 340; no other searched count moved. No live tier moved, and Postgres is unchanged. SQLite's byte tiers move with page reuse: the main file's residue of exposed canaries for files 120 to 133, Letta and MCP memory 128 to 141, Mem0 120 to 134; the WAL for files 110 to 117, Letta and MCP memory 111 to 112, Mem0 111 to 117; any tier for files 126 to 134, MCP memory 132 to 142, Letta and Mem0 unchanged. sha256 7cb42b54....

**Consequence.** Page reuse, not erasure: the two wider columns change how pages fill. The receipt's slack check and `engram erase --reclaim` stand.