---
date: 2026-12-01
author: claude-agent
type: measurement
card: E9.13
chapter: results
pillar: twin
hypothesis: none
evidence:
  - research/results/h3-erasure-residue-shred.json
  - research/configs/h3-erasure-residue-shred.json
  - research/results/MANIFEST.md
  - uv run python research/scripts/h3_erasure_residue.py --config research/configs/h3-erasure-residue-shred.json --out research/results/h3-erasure-residue-shred.json
supersedes: none
---

**What.** Card X19's residue check under erasure.mode shred, a proof of concept on synthetic canaries and scripted summaries, not a hypothesis result; MANIFEST sha256 `59c19288...abce`, commit 5f06008c.

**Why.** Step 4 of card E9.13: what residue remains readable after the key is destroyed.

**Result.** Canary text found in the log's bytes falls to 0 of 160 on both backends (redaction: SQLite file 135 to 139, WAL 84 to 110; Postgres heap 156 to 157, WAL 160). SQLite with files: 2 of 200 anywhere (147 under redaction), both provenance hashes. Postgres keeps every wrapped key, 20 of 20 in heap and WAL; SQLite none. Unsealed stores unchanged: Mem0's files 139, Letta's git 160.

**Consequence.** The guarantee is per store and per backend; finding entries follow.
