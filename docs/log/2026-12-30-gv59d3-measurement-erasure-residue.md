---
date: 2026-12-30
author: claude-orchestrator
type: measurement
card: GV59
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h3-erasure-residue.json
  - research/results/MANIFEST.md
  - research/configs/h3-erasure-residue.json
  - research/tests/test_h3_erasure_residue.py
  - "uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue.json --out research/results/h3-erasure-residue.json"
supersedes: docs/log/2026-12-26-gv21-measurement-erasure-residue.md
---

**What.** The redaction row after migrations 23 and 24, on 030fd793b; the pin at 24.

**Why.** Searched per person: two migration rows and the erasure count, 40 rows of `approval_events`, none of `former_contents` or `approval_fill`. No erased text or hash was in them.

**Result.** `searched.log-other` 440 to 500 and `searched.projection` up 800 in every run. What tables, events and stores hold is as before, as is Postgres. SQLite's raw bytes moved, of 200 canaries: write-ahead log, files and Mem0 145 to 109, Letta and MCP memory 144 to 111; main file, Mem0 117 to 120, a rise; anywhere, files 146 to 127, MCP memory 148 to 132, Mem0 158 to 155. sha256 364b5de3....

**Consequence.** As before, erased text stays in a SQLite log's files under redaction until it is overwritten. `engram erase --reclaim` removes it. Why the bytes moved is a finding of its own.
