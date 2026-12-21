---
date: 2026-12-21
author: claude-orchestrator
type: measurement
card: GV3
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/configs/h3-erasure-residue-shred.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json"
supersedes: docs/log/2026-12-14-gv3-measurement-erasure-residue-rows.md
---

**What.** Both rows rerun alone on GV3's committed fix pass over #333's, with a digest needle; the pin at 14.

**Why.** Migration 14 and the projection moved them.

**Result.** The pin's part: `log-other` 260 to 280, shred 660 to 680. GV3's part: the projection tier searched 800 to 2,000 rows per run, and the canaries' content digest searched as a needle. Under redaction SQLite's byte tiers rise: files 100 to 140 of 200 exposed canaries in any tier, MCP memory 107 to 151, Mem0 141 to 157 (Letta and Postgres unchanged at 160); no live tier moved. Under shred, with secure delete, nothing survives on SQLite beyond the record left in a store; Postgres, whose pages are unread, 159 to 160. sha256 4c99b23a... and f8095d87....

**Consequence.** The digest lies in a redacting SQLite log's slack, as content does; the receipt's slack check names it, and `engram erase --reclaim` clears both.