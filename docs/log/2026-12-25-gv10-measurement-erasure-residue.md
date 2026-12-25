---
date: 2026-12-25
author: claude-orchestrator
type: measurement
card: GV10
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-24-gv19-measurement-erasure-residue.md
---

**What.** The redaction row rerun at the merge step, on GV10 over origin/post-dogfood a58ff370f (703ebc13d), its migration 21 included; the pin at 21.

**Why.** Migration 21 adds 20 migration rows per run. It also drops and remakes `item_counts` keyed by label and adds an index of items by owner, so each write touches other pages.

**Result.** On SQLite and Postgres, every store: `searched.log-other` 400 to 420. Postgres is otherwise unchanged; no live tier, retained count or floor moved. SQLite's byte residue moved from the database file to its WAL: files' db-file 133 to 123 and WAL 117 to 145 (any tier 134 to 146); Letta's and the MCP file's db-file 141 to 128 and WAL 112 to 144; Mem0's db-file 134 to 117 and WAL 118 to 145 (any tier 156 to 158). sha256 fbce19db....

**Consequence.** Page reuse, not erasure: the receipt's slack check and `engram erase --reclaim` stand.
